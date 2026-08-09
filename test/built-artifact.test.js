const fs = require("node:fs");
const path = require("node:path");
const pkg = require("../package.json");

describe("committed hosted browser artifact", () => {
  test("exposes the documented API and creates a functioning client", async () => {
    const source = fs.readFileSync(
      path.join(__dirname, "..", "docs", "vq-apple-pay.js"),
      "utf8",
    );
    window.eval(source);
    const sdk = window.VqApplePay;

    expect(Object.keys(sdk).sort()).toEqual([
      "FetchMerchantValidator",
      "SDK_VERSION",
      "VqWalletError",
      "createVqApplePay",
      "isVqWalletError",
      "mountApplePayButton",
    ]);
    expect(sdk.SDK_VERSION).toBe(pkg.version);

    const client = sdk.createVqApplePay({
      merchant: {
        identifier: "merchant.com.artifact-test",
        displayName: "Artifact Test",
      },
      merchantValidation: {
        validator: { validate: jest.fn() },
      },
      platform: {
        loader: { load: jest.fn(() => Promise.resolve()) },
        paymentRequestFactory: jest.fn(() => ({
          canMakePayment: jest.fn(() => Promise.resolve(true)),
        })),
      },
    });

    await expect(client.checkAvailability()).resolves.toMatchObject({
      status: "available",
    });
  });

  test("uses Apple Pay JS PaymentRequest after the hosted loader completes", async () => {
    const source = fs.readFileSync(
      path.join(__dirname, "..", "docs", "vq-apple-pay.js"),
      "utf8",
    );
    window.eval(source);

    const nativePaymentRequest = jest.fn(() => ({
      canMakePayment: () => Promise.resolve(false),
    }));
    const applePaymentRequest = jest.fn(() => ({
      canMakePayment: () => Promise.resolve(true),
    }));
    global.PaymentRequest = nativePaymentRequest;
    const loader = {
      load: jest.fn(async () => {
        global.PaymentRequest = applePaymentRequest;
      }),
    };
    const client = window.VqApplePay.createVqApplePay({
      merchant: {
        identifier: "merchant.com.artifact-test",
        displayName: "Artifact Test",
      },
      merchantValidation: {
        validator: { validate: jest.fn() },
      },
      platform: { loader },
    });

    await expect(client.checkAvailability()).resolves.toEqual({ status: "available" });
    expect(nativePaymentRequest).not.toHaveBeenCalled();
    expect(applePaymentRequest).toHaveBeenCalledTimes(1);
  });
});
