"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const file = path.join(__dirname, "..", "docs", "vq-apple-pay.js");
const source = fs.readFileSync(file, "utf8");
const maximumBytes = 35 * 1024;
const actualBytes = fs.statSync(file).size;
const context = { console, setTimeout, clearTimeout };
vm.runInNewContext(source, context, { filename: "vq-apple-pay.js" });

assert.deepEqual(
  Object.keys(context.VqApplePay || {}).sort(),
  ["FetchMerchantValidator", "SDK_VERSION", "VqWalletError", "createVqApplePay", "isVqWalletError", "mountApplePayButton"],
  "browser global does not match the documented API",
);
assert.ok(actualBytes <= maximumBytes, `browser SDK is ${(actualBytes / 1024).toFixed(1)} KiB; budget is 35 KiB`);

process.stdout.write(`Browser SDK exposes the documented API at ${(actualBytes / 1024).toFixed(1)} KiB / 35 KiB.\n`);
