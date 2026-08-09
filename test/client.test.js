const {
  createVqApplePay,
  VqWalletError,
} = require("../src/index.ts");
const {
  resolveConfig,
  normalizePaymentRequest,
} = require("../src/core/config.ts");
const { createSdkRequestId } = require("../src/core/ids.ts");

function config(overrides = {}) {
  return {
    merchant: {
      identifier: "merchant.com.example",
      displayName: "Example Store",
    },
    defaults: { countryCode: "ZA", currency: "ZAR" },
    merchantValidation: {
      endpoint: "https://merchant.example/apple-pay/validate",
    },
    timeouts: { payment: 30000, merchantValidation: 10000 },
    ...overrides,
  };
}

function payment(overrides = {}) {
  return {
    merchantTransactionId: "ORDER-123",
    amount: { value: "199.99", currency: "zar" },
    countryCode: "za",
    description: 'Order "123"',
    ...overrides,
  };
}

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

describe("secure Apple Pay client contract", () => {
  beforeEach(() => {
    global.setTimeout.mockImplementation(() => 1);
    global.clearTimeout.mockImplementation(() => undefined);
  });

  test("deep-freezes a copied configuration and never mutates inputs", () => {
    const callerConfig = config();
    const callerPayment = payment({ amount: { value: "1.2", currency: "zar" } });
    const configSnapshot = JSON.parse(JSON.stringify(callerConfig));
    const paymentSnapshot = JSON.parse(JSON.stringify(callerPayment));

    const resolved = resolveConfig(callerConfig);
    const normalized = normalizePaymentRequest(callerPayment, resolved);

    expect(callerConfig).toEqual(configSnapshot);
    expect(callerPayment).toEqual(paymentSnapshot);
    expect(Object.isFrozen(resolved)).toBe(true);
    expect(Object.isFrozen(resolved.merchant)).toBe(true);
    expect(Object.isFrozen(normalized)).toBe(true);
    expect(normalized.amount).toEqual({ value: "1.20", currency: "ZAR" });
    expect(normalized.countryCode).toBe("ZA");
    expect(normalized.description).toBe('Order "123"');
  });

  test.each([
    ["1e2", "decimal string"],
    ["01.00", "decimal string"],
    ["1.234", "decimal string"],
    ["0", "greater than zero"],
  ])("rejects non-canonical amount %s", async (value, message) => {
    const client = createVqApplePay(config());
    const promise = client.pay(payment({ amount: { value, currency: "ZAR" } }));

    await expect(promise).rejects.toMatchObject({
      name: "VqWalletError",
      code: "INVALID_PAYMENT_REQUEST",
      message: expect.stringContaining(message),
    });
  });

  test("returns descriptive availability and shares the in-flight check", async () => {
    const capability = deferred();
    const canMakePayment = jest.fn(() => capability.promise);
    const constructor = jest.fn().mockImplementation(() => ({ canMakePayment }));
    global.PaymentRequest = constructor;
    const client = createVqApplePay(config());

    const first = client.checkAvailability();
    const second = client.checkAvailability();
    expect(first).toBe(second);
    expect(constructor).toHaveBeenCalledTimes(1);

    capability.resolve({ supportsVersion: 3 });
    await expect(first).resolves.toEqual({
      status: "available",
      capabilities: { supportsVersion: 3 },
    });
    await expect(client.checkAvailability()).resolves.toEqual({
      status: "available",
      capabilities: { supportsVersion: 3 },
    });
    expect(constructor).toHaveBeenCalledTimes(1);
  });

  test("uses the PaymentRequest implementation installed by the Apple SDK loader", async () => {
    const nativeCanMakePayment = jest.fn(() => Promise.resolve(false));
    const nativePaymentRequest = jest.fn(() => ({
      canMakePayment: nativeCanMakePayment,
    }));
    const appleCanMakePayment = jest.fn(() => Promise.resolve(true));
    const applePaymentRequest = jest.fn(() => ({
      canMakePayment: appleCanMakePayment,
    }));
    global.PaymentRequest = nativePaymentRequest;
    const loader = {
      load: jest.fn(async () => {
        global.PaymentRequest = applePaymentRequest;
      }),
    };
    const client = createVqApplePay(config({ platform: { loader } }));

    await expect(client.checkAvailability()).resolves.toEqual({ status: "available" });
    expect(loader.load).toHaveBeenCalledTimes(1);
    expect(nativePaymentRequest).not.toHaveBeenCalled();
    expect(nativeCanMakePayment).not.toHaveBeenCalled();
    expect(applePaymentRequest).toHaveBeenCalledTimes(1);
    expect(appleCanMakePayment).toHaveBeenCalledTimes(1);
  });

  test("reports unsupported environments without throwing", async () => {
    global.PaymentRequest = undefined;
    const client = createVqApplePay(config());

    await expect(client.checkAvailability()).resolves.toEqual({
      status: "unsupported",
      missing: expect.arrayContaining(["PaymentRequest API"]),
    });
  });

  test.each([
    [false, "cannotMakePayments"],
    [new Error("capability failure"), "capabilityCheckFailed"],
  ])("reports unavailable capability outcomes", async (outcome, reason) => {
    global.PaymentRequest = jest.fn().mockImplementation(() => ({
      canMakePayment: () =>
        outcome instanceof Error ? Promise.reject(outcome) : Promise.resolve(outcome),
    }));
    const client = createVqApplePay(config());

    await expect(client.checkAvailability()).resolves.toEqual({
      status: "unavailable",
      reason,
    });
  });

  test("pay always rejects asynchronously in an unsupported environment", async () => {
    global.PaymentRequest = undefined;
    const client = createVqApplePay(config());
    let result;

    expect(() => {
      result = client.pay(payment());
    }).not.toThrow();
    await expect(result).rejects.toMatchObject({
      code: "UNSUPPORTED_ENVIRONMENT",
      category: "environment",
    });
  });

  test("generates a standards-compliant request ID from fallback randomness", () => {
    const id = createSdkRequestId({
      getRandomValues: (bytes) => {
        bytes.fill(1);
        return bytes;
      },
    });

    expect(id).toBe("01010101-0101-4101-8101-010101010101");
  });

  test("preserves the original full-details Base64 wire contract without retention", async () => {
    const paymentData = { version: "EC_v1", data: "sensitive-value" };
    const details = { paymentData, paymentMethod: { network: "Visa" } };
    const complete = jest.fn(() => Promise.resolve());
    const show = jest.fn(() =>
      Promise.resolve({ details, complete }),
    );
    global.PaymentRequest = jest.fn().mockImplementation(() => ({
      show,
      canMakePayment: () => Promise.resolve(true),
      addEventListener: jest.fn(),
      removeEventListener: jest.fn(),
      abort: jest.fn(),
    }));
    const client = createVqApplePay(config());

    await expect(client.pay(payment())).resolves.toEqual({
      walletType: "applePay",
      success: true,
      token: Buffer.from(JSON.stringify(details), "binary").toString("base64"),
      transactionId: "12345678-1234-4567-8901-123456789012",
      message: "Apple Pay token generated successfully",
      paymentDataEncoding: "base64-json",
      merchantTransactionId: "ORDER-123",
      sdkRequestId: "12345678-1234-4567-8901-123456789012",
    });
    expect(complete).toHaveBeenCalledTimes(1);
    expect(complete).toHaveBeenCalledWith("success");
    expect(JSON.stringify(client)).not.toContain("sensitive-value");
  });

  test("fails closed when the original Base64 wire encoding fails", async () => {
    const complete = jest.fn(() => Promise.resolve());
    global.btoa.mockImplementationOnce(() => {
      throw new Error("encoding unavailable");
    });
    global.PaymentRequest = jest.fn().mockImplementation(() => ({
      show: () => Promise.resolve({ details: { paymentData: { data: "value" } }, complete }),
      canMakePayment: () => Promise.resolve(true),
      addEventListener: jest.fn(),
      removeEventListener: jest.fn(),
      abort: jest.fn(),
    }));

    await expect(createVqApplePay(config()).pay(payment())).rejects.toMatchObject({
      code: "PAYMENT_FAILED",
      message: "Failed to encode Apple Pay payment details",
    });
    expect(complete).toHaveBeenCalledWith("fail");
  });

  test("maps browser failures to a redacted semantic payment error", async () => {
    global.PaymentRequest = jest.fn().mockImplementation(() => ({
      show: () => Promise.reject(new Error("raw-sensitive-browser-detail")),
      canMakePayment: () => Promise.resolve(true),
      addEventListener: jest.fn(),
      removeEventListener: jest.fn(),
      abort: jest.fn(),
    }));
    const client = createVqApplePay(config());

    const error = await client.pay(payment()).catch((cause) => cause);
    expect(error).toMatchObject({
      code: "PAYMENT_FAILED",
      message: "Apple Pay payment failed",
      sdkRequestId: "12345678-1234-4567-8901-123456789012",
    });
    expect(JSON.stringify(error)).not.toContain("raw-sensitive-browser-detail");
  });

  test("fails an empty response and attempts sheet completion once", async () => {
    const complete = jest.fn(() => Promise.resolve());
    global.PaymentRequest = jest.fn().mockImplementation(() => ({
      show: () => Promise.resolve({ details: null, complete }),
      canMakePayment: () => Promise.resolve(true),
      addEventListener: jest.fn(),
      removeEventListener: jest.fn(),
      abort: jest.fn(),
    }));
    const client = createVqApplePay(config());

    await expect(client.pay(payment())).rejects.toMatchObject({
      code: "PAYMENT_FAILED",
    });
    expect(complete).toHaveBeenCalledTimes(1);
    expect(complete).toHaveBeenCalledWith("fail");
  });

  test("does not attempt a second completion when success completion fails", async () => {
    const complete = jest.fn(() => Promise.reject(new Error("complete failed")));
    global.PaymentRequest = jest.fn().mockImplementation(() => ({
      show: () => Promise.resolve({
        details: { paymentData: { data: "value" } },
        complete,
      }),
      canMakePayment: () => Promise.resolve(true),
      addEventListener: jest.fn(),
      removeEventListener: jest.fn(),
      abort: jest.fn(),
    }));
    const client = createVqApplePay(config());

    await expect(client.pay(payment())).rejects.toMatchObject({
      code: "PAYMENT_FAILED",
    });
    expect(complete).toHaveBeenCalledTimes(1);
    expect(complete).toHaveBeenCalledWith("success");
  });

  test("rejects a second payment without replacing the active request", async () => {
    const shown = deferred();
    const abort = jest.fn(() => Promise.resolve());
    global.PaymentRequest = jest.fn().mockImplementation(() => ({
      show: () => shown.promise,
      canMakePayment: () => Promise.resolve(true),
      addEventListener: jest.fn(),
      removeEventListener: jest.fn(),
      abort,
    }));
    const client = createVqApplePay(config());

    const first = client.pay(payment());
    await expect(client.pay(payment({ merchantTransactionId: "ORDER-2" })))
      .rejects.toMatchObject({ code: "PAYMENT_IN_PROGRESS" });
    await client.abort();

    await expect(first).rejects.toMatchObject({ code: "PAYMENT_CANCELLED" });
    expect(global.PaymentRequest).toHaveBeenCalledTimes(1);
    expect(abort).toHaveBeenCalledTimes(1);
  });

  test("caller cancellation converges on typed cleanup", async () => {
    const shown = deferred();
    const controller = new AbortController();
    const removeEventListener = jest.fn();
    global.PaymentRequest = jest.fn().mockImplementation(() => ({
      show: () => shown.promise,
      canMakePayment: () => Promise.resolve(true),
      addEventListener: jest.fn(),
      removeEventListener,
      abort: jest.fn(),
    }));
    const client = createVqApplePay(config());

    const result = client.pay(payment(), { signal: controller.signal });
    controller.abort();

    await expect(result).rejects.toMatchObject({ code: "PAYMENT_CANCELLED" });
    expect(removeEventListener).toHaveBeenCalledTimes(1);
    expect(global.clearTimeout).toHaveBeenCalledTimes(1);
  });

  test("an already-aborted signal never opens a payment request", async () => {
    const controller = new AbortController();
    controller.abort();
    global.PaymentRequest = jest.fn();
    const client = createVqApplePay(config());

    await expect(client.pay(payment(), { signal: controller.signal }))
      .rejects.toMatchObject({ code: "PAYMENT_CANCELLED" });
    expect(global.PaymentRequest).not.toHaveBeenCalled();
  });

  test("payment timeout produces a semantic error and cleanup", async () => {
    let timeoutCallback;
    global.setTimeout.mockImplementation((callback) => {
      timeoutCallback = callback;
      return 42;
    });
    global.PaymentRequest = jest.fn().mockImplementation(() => ({
      show: () => new Promise(() => undefined),
      canMakePayment: () => Promise.resolve(true),
      addEventListener: jest.fn(),
      removeEventListener: jest.fn(),
      abort: jest.fn(),
    }));
    const client = createVqApplePay(config());

    const result = client.pay(payment());
    timeoutCallback();

    await expect(result).rejects.toMatchObject({ code: "PAYMENT_TIMED_OUT" });
    expect(global.clearTimeout).toHaveBeenCalledWith(42);
  });

  test("destroy is idempotent and rejects an active payment", async () => {
    global.PaymentRequest = jest.fn().mockImplementation(() => ({
      show: () => new Promise(() => undefined),
      canMakePayment: () => Promise.resolve(true),
      addEventListener: jest.fn(),
      removeEventListener: jest.fn(),
      abort: jest.fn(),
    }));
    const client = createVqApplePay(config());
    const result = client.pay(payment());

    await client.destroy();
    await client.destroy();

    await expect(result).rejects.toMatchObject({ code: "CLIENT_DESTROYED" });
    await expect(client.pay(payment())).rejects.toMatchObject({
      code: "CLIENT_DESTROYED",
    });
  });

  test("validates and completes merchant validation exactly once", async () => {
    const shown = deferred();
    let merchantListener;
    const completeValidation = jest.fn((promise) => promise);
    global.PaymentRequest = jest.fn().mockImplementation(() => ({
      show: () => shown.promise,
      canMakePayment: () => Promise.resolve(true),
      addEventListener: (type, listener) => {
        if (type === "merchantvalidation") merchantListener = listener;
      },
      removeEventListener: jest.fn(),
      abort: jest.fn(),
    }));
    const client = createVqApplePay(config());
    const result = client.pay(payment());

    merchantListener({
      isTrusted: true,
      validationURL: "https://apple-pay-gateway.apple.com/paymentservices/startSession",
      complete: completeValidation,
    });
    await expect(completeValidation.mock.results[0].value).resolves.toEqual({
      merchantSession: "mock-session-data",
    });
    expect(completeValidation).toHaveBeenCalledTimes(1);
    expect(global.fetch).toHaveBeenCalledWith(
      "https://merchant.example/apple-pay/validate",
      expect.objectContaining({
        method: "POST",
        signal: expect.objectContaining({ aborted: false }),
      }),
    );
    const body = JSON.parse(global.fetch.mock.calls[0][1].body);
    expect(body).toMatchObject({
      merchantIdentifier: "merchant.com.example",
      sdkRequestId: "12345678-1234-4567-8901-123456789012",
      initiative: "web",
    });

    shown.resolve({
      details: { paymentData: { data: "value" } },
      complete: jest.fn(() => Promise.resolve()),
    });
    await expect(result).resolves.toMatchObject({ walletType: "applePay" });
  });

  test.each([
    [{ ok: false, status: 500, json: jest.fn() }, "rejected"],
    [{ ok: true, status: 200, json: () => Promise.resolve(null) }, "invalid"],
  ])("maps merchant endpoint %s responses", async (fetchResponse) => {
    let merchantListener;
    let completion;
    global.fetch.mockResolvedValue(fetchResponse);
    global.PaymentRequest = jest.fn().mockImplementation(() => ({
      show: () => new Promise(() => undefined),
      canMakePayment: () => Promise.resolve(true),
      addEventListener: (type, listener) => {
        if (type === "merchantvalidation") merchantListener = listener;
      },
      removeEventListener: jest.fn(),
      abort: jest.fn(),
    }));
    const client = createVqApplePay(config());
    const result = client.pay(payment());

    merchantListener({
      isTrusted: true,
      validationURL: "https://apple-pay-gateway.apple.com/session",
      complete: (promise) => {
        completion = promise;
        promise.catch(() => undefined);
      },
    });

    await expect(result).rejects.toMatchObject({
      code: "MERCHANT_VALIDATION_FAILED",
    });
    await expect(completion).rejects.toMatchObject({
      code: "MERCHANT_VALIDATION_FAILED",
    });
    expect(global.clearTimeout).toHaveBeenCalled();
  });

  test("fails payment when a validation event cannot be completed", async () => {
    let merchantListener;
    global.PaymentRequest = jest.fn().mockImplementation(() => ({
      show: () => new Promise(() => undefined),
      canMakePayment: () => Promise.resolve(true),
      addEventListener: (type, listener) => {
        if (type === "merchantvalidation") merchantListener = listener;
      },
      removeEventListener: jest.fn(),
      abort: jest.fn(),
    }));
    const client = createVqApplePay(config());
    const result = client.pay(payment());

    merchantListener({
      isTrusted: true,
      validationURL: "https://apple-pay-gateway.apple.com/session",
    });

    await expect(result).rejects.toMatchObject({
      code: "MERCHANT_VALIDATION_FAILED",
    });
    expect(global.fetch).not.toHaveBeenCalled();
  });

  test.each([
    [false, "https://apple-pay-gateway.apple.com/session"],
    [true, "https://apple-pay-gateway.evil.example/session"],
    [true, "http://apple-pay-gateway.apple.com/session"],
  ])("rejects untrusted or disallowed validation events", async (isTrusted, url) => {
    let merchantListener;
    const completed = [];
    global.PaymentRequest = jest.fn().mockImplementation(() => ({
      show: () => new Promise(() => undefined),
      canMakePayment: () => Promise.resolve(true),
      addEventListener: (type, listener) => {
        if (type === "merchantvalidation") merchantListener = listener;
      },
      removeEventListener: jest.fn(),
      abort: jest.fn(),
    }));
    const client = createVqApplePay(config());
    const result = client.pay(payment());

    merchantListener({
      isTrusted,
      validationURL: url,
      complete: (promise) => {
        completed.push(promise);
        promise.catch(() => undefined);
      },
    });

    await expect(result).rejects.toMatchObject({
      code: "MERCHANT_VALIDATION_FAILED",
    });
    expect(completed).toHaveLength(1);
    await expect(completed[0]).rejects.toMatchObject({
      code: "MERCHANT_VALIDATION_FAILED",
    });
    expect(global.fetch).not.toHaveBeenCalled();
  });

  test("error serialization excludes causes and sensitive data", () => {
    const error = new VqWalletError("PAYMENT_FAILED", "Apple Pay failed", {
      category: "payment",
      retryable: true,
      sdkRequestId: "request-1",
      cause: { paymentData: "secret" },
    });

    expect(error.toJSON()).toEqual({
      name: "VqWalletError",
      sdkVersion: "2.0.1",
      code: "PAYMENT_FAILED",
      category: "payment",
      message: "Apple Pay failed",
      retryable: true,
      sdkRequestId: "request-1",
    });
    expect(JSON.stringify(error)).not.toContain("secret");
  });
});
