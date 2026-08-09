"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { parse } = require("parse5");

const root = path.resolve(__dirname, "..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const pkg = require(path.join(root, "package.json"));
const lock = require(path.join(root, "package-lock.json"));
const matrix = require(path.join(root, "release", "browser-matrix.json"));
const versionSource = read("src/version.ts");
const loaderSource = read("src/browser/apple-pay-sdk-loader.ts");
const changelog = read("CHANGELOG.md");
const index = read("docs/index.html");
const demo = read("docs/demo.html");
const readme = read("README.md");
const security = read("SECURITY.md");
const escapedVersion = pkg.version.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

assert.match(pkg.version, /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z.-]+)?$/, "version is not SemVer");
assert.equal(pkg.private, true, "tooling package must remain private");
assert.equal(pkg.publishConfig, undefined, "npm publish configuration is not allowed");
assert.equal(lock.version, pkg.version, "lockfile version drifted");
assert.equal(lock.packages[""].version, pkg.version, "lockfile root version drifted");
assert.match(versionSource, new RegExp(`SDK_VERSION = "${escapedVersion}"`), "SDK_VERSION drifted");
assert.equal(matrix.sdkVersion, pkg.version, "browser matrix version drifted");
assert.match(changelog, new RegExp(`^## \\[${escapedVersion}\\]`, "m"), "changelog version is missing");

assert.equal(matrix.schemaVersion, 1, "unsupported browser matrix schema");
const browserEvidence = [...matrix.tier1, ...matrix.tier2];
assert.ok(matrix.tier1.length > 0, "browser matrix requires Tier 1 entries");
assert.equal(
  new Set(browserEvidence.map(({ id }) => id)).size,
  browserEvidence.length,
  "browser matrix entry IDs must be unique",
);
const evidenceStatuses = new Set(["pending", "passed", "failed", "blocked"]);
const isoDate = /^\d{4}-\d{2}-\d{2}$/;
for (const entry of browserEvidence) {
  assert.ok(evidenceStatuses.has(entry.status), `invalid browser matrix status for ${entry.id}`);
  if (entry.status === "pending") {
    assert.equal(entry.verifiedOn, null, `pending browser evidence ${entry.id} has a verification date`);
    assert.equal(entry.evidence, null, `pending browser evidence ${entry.id} has an evidence reference`);
    continue;
  }
  assert.match(entry.verifiedOn || "", isoDate, `browser evidence ${entry.id} requires a verification date`);
  assert.ok(entry.browserVersion, `browser evidence ${entry.id} requires a browser version`);
  assert.ok(entry.osVersion, `browser evidence ${entry.id} requires an OS version`);
  assert.ok(entry.device, `browser evidence ${entry.id} requires a device or test service`);
  assert.ok(entry.evidence, `browser evidence ${entry.id} requires a non-sensitive evidence reference`);
}
const verifiedDates = browserEvidence
  .filter(({ status }) => status !== "pending")
  .map(({ verifiedOn }) => verifiedOn)
  .sort();
assert.equal(
  matrix.lastVerified,
  verifiedDates.at(-1) ?? null,
  "browser matrix lastVerified does not match its latest evidence",
);
assert.match(matrix.applePayJs.verifiedOn, isoDate, "Apple Pay JS verification date is invalid");

const sdkUrl = loaderSource.match(/APPLE_PAY_SDK_URL\s*=\s*\n?\s*"([^"]+)"/)?.[1];
const sdkSri = loaderSource.match(/APPLE_PAY_SDK_SRI\s*=\s*\n?\s*"([^"]+)"/)?.[1];
assert.equal(sdkUrl, matrix.applePayJs.url, "Apple Pay JS URL drifted");
assert.equal(sdkSri, matrix.applePayJs.sri, "Apple Pay JS integrity drifted");

assert.match(index, new RegExp(escapedVersion), "docs landing version drifted");
assert.match(index, /vq-apple-pay\.js/, "docs landing does not name the SDK");
assert.match(index, /href="api\/"/, "docs landing does not link to the API reference");
assert.match(demo, /<script src="vq-apple-pay\.js"><\/script>/, "demo does not load the SDK");
assert.match(demo, /id="config-form"/, "demo lacks interactive merchant configuration");
assert.match(demo, /client\.checkAvailability\(\)/, "demo does not check real Apple Pay capability");
assert.match(demo, /client\.pay\(/, "demo does not invoke the real Apple Pay flow");
assert.match(demo, /id="btn-mount"/, "demo does not expose a separate button-mount step");
assert.match(demo, /mountApplePayButton\(/, "demo does not mount the SDK Apple Pay button");
assert.match(demo, /Apple Pay SDK Evaluator/, "demo is not aligned with the wallet evaluator layout");
assert.doesNotMatch(demo, /http-equiv="Content-Security-Policy"/i, "demo must not impose a CSP that diverges from the working Apple mocker");
assert.match(demo, /allowedCountries: \[country\]/, "demo country policy diverges from the working Apple mocker");
assert.match(demo, /allowedCurrencies: \[currency\]/, "demo currency policy diverges from the working Apple mocker");
assert.match(demo, /\/apple-mocker\/api\/applepay\/validate-merchant/, "demo does not use the mocker's validation bridge");
for (const controlId of [
  "cfg-payer-name",
  "cfg-payer-email",
  "cfg-payer-phone",
  "cfg-shipping",
  "cfg-shipping-type",
  "cfg-button-style",
  "cfg-button-type",
  "cfg-button-locale",
  "btn-abort",
]) {
  assert.match(demo, new RegExp(`id="${controlId}"`), `demo lacks mocker control ${controlId}`);
}
for (const buttonType of [
  "plain", "buy", "pay", "order", "checkout", "book", "donate",
  "subscribe", "reload", "rent", "support", "tip", "top-up",
]) {
  assert.match(demo, new RegExp(`<option value="${buttonType}"`), `demo lacks Apple Pay button type ${buttonType}`);
}
assert.match(demo, /token intentionally hidden/, "demo does not protect returned payment tokens");
const inlineScripts = [];
const collectInlineScripts = (node) => {
  if (node.nodeName === "script" && !node.attrs?.some(({ name }) => name === "src")) {
    inlineScripts.push((node.childNodes ?? []).map(({ value }) => value ?? "").join(""));
  }
  for (const child of node.childNodes ?? []) collectInlineScripts(child);
};
collectInlineScripts(parse(demo));
assert.ok(inlineScripts.length > 0, "demo must contain at least one inline script to validate");
for (const inlineScript of inlineScripts) {
  if (inlineScript.trim()) new vm.Script(inlineScript, { filename: "docs/demo.html" });
}
assert.match(readme, /Base64\(JSON\.stringify\(paymentResponse\.details\)\)/, "README does not document the payment wire contract");
assert.match(readme, /veritas-quaesitor\.github\.io\/vq-digitalwallet-apple\/vq-apple-pay\.js/, "README lacks the hosted URL");
assert.match(readme, /<script src="\/assets\/vq-apple-pay\.js"><\/script>/, "README lacks self-hosted installation guidance");
assert.match(readme, /release\/browser-matrix\.json/, "README does not identify browser release evidence");
for (const framework of ["React", "Vue 3", "Angular"]) {
  assert.match(readme, new RegExp(`^### ${framework}$`, "m"), `README lacks the ${framework} integration example`);
}
assert.match(security, /Base64\(JSON\.stringify\(paymentResponse\.details\)\)/, "security policy does not preserve the payment wire boundary");
assert.match(security, /private vulnerability reporting/, "security policy lacks private reporting guidance");
assert.match(security, /not published to npm/, "security policy misstates SDK distribution");
assert.match(security, /host the same file unchanged/, "security policy lacks the self-hosted distribution boundary");
assert.match(security, /makes no runtime request to GitHub/, "security policy implies a runtime GitHub dependency");
assert.doesNotMatch([index, demo, readme].join("\n"), /npm install vq-digitalwallet|unpkg\.com|\/legacy|VqDigitalWalletApple|onTokenGenerated/, "active docs contain retired guidance");

const sourceRoot = path.join(root, "src");
const allowedGlobals = new Set([
  "browser-global.ts",
  "browser/apple-pay-sdk-loader.ts",
  "browser/environment.ts",
  "ui/button.ts",
]);
const sourceFiles = (directory) => fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
  const file = path.join(directory, entry.name);
  return entry.isDirectory() ? sourceFiles(file) : entry.name.endsWith(".ts") ? [file] : [];
});
const violations = sourceFiles(sourceRoot).flatMap((file) => {
  const modulePath = path.relative(sourceRoot, file).replaceAll("\\", "/");
  if (allowedGlobals.has(modulePath)) return [];
  return read(file.slice(root.length + 1)).split(/\r?\n/).flatMap((line, indexValue) =>
    /\b(?:window|document|globalThis)\b/.test(line) ? [`${modulePath}:${indexValue + 1}`] : []
  );
});
assert.deepEqual(violations, [], `browser globals escaped their boundary: ${violations.join(", ")}`);

process.stdout.write(`Source, metadata, documentation, and browser boundaries are coherent for ${pkg.version}.\n`);
