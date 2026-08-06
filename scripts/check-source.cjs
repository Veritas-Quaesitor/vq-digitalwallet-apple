"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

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
const escapedVersion = pkg.version.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

assert.match(pkg.version, /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z.-]+)?$/, "version is not SemVer");
assert.equal(pkg.private, true, "tooling package must remain private");
assert.equal(pkg.publishConfig, undefined, "npm publish configuration is not allowed");
assert.equal(lock.version, pkg.version, "lockfile version drifted");
assert.equal(lock.packages[""].version, pkg.version, "lockfile root version drifted");
assert.match(versionSource, new RegExp(`SDK_VERSION = "${escapedVersion}"`), "SDK_VERSION drifted");
assert.equal(matrix.sdkVersion, pkg.version, "browser matrix version drifted");
assert.match(changelog, new RegExp(`^## \\[${escapedVersion}\\]`, "m"), "changelog version is missing");

const sdkUrl = loaderSource.match(/APPLE_PAY_SDK_URL\s*=\s*\n?\s*"([^"]+)"/)?.[1];
const sdkSri = loaderSource.match(/APPLE_PAY_SDK_SRI\s*=\s*\n?\s*"([^"]+)"/)?.[1];
assert.equal(sdkUrl, matrix.applePayJs.url, "Apple Pay JS URL drifted");
assert.equal(sdkSri, matrix.applePayJs.sri, "Apple Pay JS integrity drifted");

assert.match(index, new RegExp(escapedVersion), "docs landing version drifted");
assert.match(index, /vq-apple-pay\.js/, "docs landing does not name the SDK");
assert.match(demo, /<script src="vq-apple-pay\.js"><\/script>/, "demo does not load the SDK");
assert.match(readme, /Base64\(JSON\.stringify\(paymentResponse\.details\)\)/, "README does not document the payment wire contract");
assert.match(readme, /veritas-quaesitor\.github\.io\/vq-digitalwallet-apple\/vq-apple-pay\.js/, "README lacks the hosted URL");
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
    /\b(?:window|globalThis)\b/.test(line) ? [`${modulePath}:${indexValue + 1}`] : []
  );
});
assert.deepEqual(violations, [], `browser globals escaped their boundary: ${violations.join(", ")}`);

process.stdout.write(`Source, metadata, documentation, and browser boundaries are coherent for ${pkg.version}.\n`);
