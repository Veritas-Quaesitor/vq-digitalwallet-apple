"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const file = path.join(root, "docs", "vq-apple-pay.js");
const pkg = require(path.join(root, "package.json"));
const source = fs.readFileSync(file, "utf8");
const maximumBytes = 35 * 1024;
const actualBytes = fs.statSync(file).size;
const context = {
  AbortController,
  URL,
  btoa: (value) => Buffer.from(value, "binary").toString("base64"),
  clearTimeout,
  console,
  setTimeout,
};
vm.runInNewContext(source, context, { filename: "vq-apple-pay.js" });

async function main() {
  assert.deepEqual(
    Object.keys(context.VqApplePay || {}).sort(),
    ["FetchMerchantValidator", "SDK_VERSION", "VqWalletError", "createVqApplePay", "isVqWalletError", "mountApplePayButton"],
    "browser global does not match the documented API",
  );
  assert.equal(context.VqApplePay.SDK_VERSION, pkg.version, "browser SDK version drifted");
  assert.ok(actualBytes <= maximumBytes, `browser SDK is ${(actualBytes / 1024).toFixed(1)} KiB; budget is 35 KiB`);

  const client = context.VqApplePay.createVqApplePay({
    merchant: {
      identifier: "merchant.com.artifact-check",
      displayName: "Artifact Check",
    },
    merchantValidation: {
      validator: { validate: async () => ({}) },
    },
    platform: {
      loader: { load: async () => undefined },
      paymentRequestFactory: () => ({
        canMakePayment: async () => true,
      }),
    },
  });
  const availability = await client.checkAvailability();
  assert.equal(availability.status, "available", "browser SDK client is not functional");

  process.stdout.write(`Browser SDK ${pkg.version} exposes the documented API and functions at ${(actualBytes / 1024).toFixed(1)} KiB / 35 KiB.\n`);
}

main().catch((error) => {
  process.stderr.write(`${error.stack || error}\n`);
  process.exitCode = 1;
});
