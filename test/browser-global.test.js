const { createVqApplePay } = require("../src/browser-global.ts");

describe("merchant browser-global factory", () => {
  test("preserves a merchant-supplied loader and Payment Request adapter", async () => {
    const loader = { load: jest.fn(() => Promise.resolve()) };
    const request = { canMakePayment: jest.fn(() => Promise.resolve(true)) };
    const paymentRequestFactory = jest.fn(() => request);
    const client = createVqApplePay({
      merchant: {
        identifier: "merchant.com.example",
        displayName: "Example Store",
      },
      merchantValidation: {
        endpoint: "https://merchant.example/apple-pay/validate",
      },
      platform: { loader, paymentRequestFactory },
    });

    await expect(client.checkAvailability()).resolves.toEqual({ status: "available" });
    expect(loader.load).toHaveBeenCalledTimes(1);
    expect(paymentRequestFactory).toHaveBeenCalledTimes(1);
  });
});
