"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const apiRoot = path.join(root, "docs", "api");
const pkg = require(path.join(root, "package.json"));
const requiredPages = [
  "index.html",
  "classes/FetchMerchantValidator.html",
  "classes/VqWalletError.html",
  "functions/createVqApplePay.html",
  "functions/isVqWalletError.html",
  "functions/mountApplePayButton.html",
  "interfaces/ApplePayPaymentRequest.html",
  "interfaces/ApplePayPaymentResult.html",
  "interfaces/BrowserApplePaySdkOptions.html",
  "interfaces/VqApplePayClient.html",
  "types/BrowserVqApplePayConfig.html",
  "variables/SDK_VERSION.html",
];

for (const page of requiredPages) {
  assert.ok(fs.existsSync(path.join(apiRoot, page)), `API documentation is missing ${page}`);
}

const index = fs.readFileSync(path.join(apiRoot, "index.html"), "utf8");
const version = fs.readFileSync(
  path.join(apiRoot, "variables", "SDK_VERSION.html"),
  "utf8",
);
assert.match(index, /VQ Apple Pay Web SDK API/, "API documentation title drifted");
assert.match(index, /functions\/createVqApplePay\.html/, "browser factory is not indexed");
assert.match(index, /functions\/mountApplePayButton\.html/, "button helper is not indexed");
assert.match(index, /interfaces\/VqApplePayClient\.html/, "client contract is not indexed");
assert.match(version, new RegExp(pkg.version.replaceAll(".", "\\.")), "documented SDK version drifted");
assert.doesNotMatch(index, /\bV2\b|migration phase/i, "API documentation contains migration terminology");

process.stdout.write(`Generated browser API documentation is complete for ${pkg.version}.\n`);
