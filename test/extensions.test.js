const {
  createVqApplePay,
  FetchMerchantValidator,
} = require("../src/index.ts");
const {
  normalizePaymentRequest,
  resolveConfig,
} = require("../src/core/config.ts");
const {
  buildPaymentRequestConfiguration,
} = require("../src/apple-pay/request-builder.ts");

function endpointConfig(overrides = {}) {
  return {
    merchant: {
      identifier: "merchant.com.example",
      displayName: "Example Store",
    },
    defaults: { countryCode: "ZA", currency: "ZAR" },
    merchantValidation: {
      endpoint: "https://merchant.example/apple-pay/validate",
    },
    ...overrides,
  };
}

function payment(overrides = {}) {
  return {
    merchantTransactionId: "ORDER-123",
    amount: { value: "10.00", currency: "ZAR" },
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

function deterministicClock() {
  return {
    now: jest.fn(() => ({
      toISOString: () => "2026-08-06T10:00:00.000Z",
    })),
    setTimeout: jest.fn(() => 101),
    clearTimeout: jest.fn(),
  };
}

describe("controlled Apple Pay extension points", () => {
  beforeEach(() => {
    global.setTimeout.mockImplementation(() => 1);
    global.clearTimeout.mockImplementation(() => undefined);
  });

  test("maps configurable policies, Apple fields, contacts, shipping, and display items", () => {
    const resolved = resolveConfig(endpointConfig({
      defaults: {
        countryCode: "US",
        currency: "USD",
        supportedNetworks: ["amex", "visa"],
        merchantCapabilities: ["supports3DS", "supportsDebit"],
      },
      policies: {
        allowedCountries: ["US", "CA"],
        allowedCurrencies: ["USD", "CAD"],
      },
      paymentRequest: {
        requestPayerName: true,
        requestShipping: true,
        shippingType: "delivery",
      },
    }));
    const normalized = normalizePaymentRequest(payment({
      countryCode: "ca",
      amount: { value: "20", currency: "cad" },
      displayItems: [
        { label: "Goods", amount: { value: "25", currency: "CAD" } },
        { label: "Discount", amount: { value: "-5", currency: "CAD" } },
      ],
      shippingOptions: [
        {
          id: "express",
          label: "Express",
          amount: { value: "0", currency: "CAD" },
          selected: true,
        },
      ],
      preferences: { requestPayerEmail: true },
    }), resolved);
    const built = buildPaymentRequestConfiguration(resolved, normalized, "sdk-1");
    const appleData = built.methodData[0].data;

    expect(appleData).toMatchObject({
      countryCode: "CA",
      supportedNetworks: ["amex", "visa"],
      merchantCapabilities: ["supports3DS", "supportsDebit"],
    });
    expect(built.options).toEqual({
      requestPayerName: true,
      requestPayerEmail: true,
      requestPayerPhone: false,
      requestShipping: true,
      shippingType: "delivery",
    });
    expect(built.details.displayItems[0].amount).toEqual({
      value: "25.00",
      currency: "CAD",
    });
    expect(built.details.displayItems[1].amount.value).toBe("-5.00");
    expect(built.details.shippingOptions[0].amount.value).toBe("0.00");
    expect(built.details.shippingOptions[0]).toMatchObject({
      id: "express",
      selected: true,
    });
  });

  test("enforces configured country/currency policy without mutating the request", () => {
    const resolved = resolveConfig(endpointConfig());
    const request = payment({ countryCode: "US" });
    const snapshot = JSON.parse(JSON.stringify(request));

    expect(() => normalizePaymentRequest(request, resolved)).toThrow(
      expect.objectContaining({ code: "INVALID_PAYMENT_REQUEST" }),
    );
    expect(request).toEqual(snapshot);
  });

  test("allows copied JSON request extensions but protects protocol fields", () => {
    const extensionValue = { recurringPaymentRequest: { managementURL: "https://example.com" } };
    const extension = jest.fn(() => ({ methodData: extensionValue }));
    const resolved = resolveConfig(endpointConfig({
      paymentRequest: { extension },
    }));
    const normalized = normalizePaymentRequest(payment(), resolved);
    const built = buildPaymentRequestConfiguration(resolved, normalized, "sdk-custom");

    expect(extension).toHaveBeenCalledWith(Object.freeze({
      merchantTransactionId: "ORDER-123",
      sdkRequestId: "sdk-custom",
      countryCode: "ZA",
      amount: { value: "10.00", currency: "ZAR" },
    }));
    expect(built.methodData[0].data.recurringPaymentRequest).toEqual({
      managementURL: "https://example.com",
    });
    extensionValue.recurringPaymentRequest.managementURL = "https://changed.example";
    expect(built.methodData[0].data.recurringPaymentRequest.managementURL)
      .toBe("https://example.com");

    const protectedConfig = resolveConfig(endpointConfig({
      paymentRequest: {
        extension: () => ({ methodData: { merchantIdentifier: "attacker" } }),
      },
    }));
    expect(() => buildPaymentRequestConfiguration(
      protectedConfig,
      normalizePaymentRequest(payment(), protectedConfig),
      "sdk-2",
    )).toThrow(expect.objectContaining({ code: "INVALID_CONFIGURATION" }));
  });

  test("rejects unknown configuration and request fields", () => {
    expect(() => resolveConfig(endpointConfig({ merhcant: {} }))).toThrow(
      /unknown field.*merhcant/i,
    );
    const resolved = resolveConfig(endpointConfig());
    expect(() => normalizePaymentRequest({ ...payment(), amuont: "typo" }, resolved))
      .toThrow(/unknown field.*amuont/i);
  });

  test("uses a custom merchant validator with frozen protected context", async () => {
    const shown = deferred();
    let merchantListener;
    let completion;
    const validator = {
      validate: jest.fn(() => Promise.resolve({ merchantSession: "custom" })),
    };
    const paymentRequestFactory = jest.fn(() => ({
      show: () => shown.promise,
      canMakePayment: () => Promise.resolve(true),
      addEventListener: (type, listener) => {
        if (type === "merchantvalidation") merchantListener = listener;
      },
      removeEventListener: jest.fn(),
      abort: jest.fn(),
    }));
    const client = createVqApplePay(endpointConfig({
      merchantValidation: { validator },
      platform: {
        paymentRequestFactory,
        requestIdFactory: () => "custom-sdk-id",
        clock: deterministicClock(),
      },
    }));

    const result = client.pay(payment());
    merchantListener({
      isTrusted: true,
      validationURL: "https://apple-pay-gateway.apple.com/session",
      complete: (promise) => {
        completion = promise;
      },
    });
    await expect(completion).resolves.toEqual({ merchantSession: "custom" });
    expect(validator.validate).toHaveBeenCalledTimes(1);
    const [context, options] = validator.validate.mock.calls[0];
    expect(Object.isFrozen(context)).toBe(true);
    expect(context).toMatchObject({
      merchantIdentifier: "merchant.com.example",
      sdkRequestId: "custom-sdk-id",
    });
    expect(options.signal).toBeDefined();
    expect(Object.isFrozen(validator)).toBe(false);

    shown.resolve({
      details: { paymentData: { data: "value" } },
      complete: jest.fn(() => Promise.resolve()),
    });
    await expect(result).resolves.toMatchObject({ sdkRequestId: "custom-sdk-id" });
  });

  test("default fetch validator supports async auth headers and protects Content-Type", async () => {
    const context = Object.freeze({
      validationURL: "https://apple-pay-gateway.apple.com/session",
      merchantIdentifier: "merchant.com.example",
      displayName: "Example Store",
      domainName: "shop.example",
      initiative: "web",
      initiativeContext: "shop.example",
      sdkRequestId: "sdk-1",
    });
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ session: true }),
    });
    const validator = new FetchMerchantValidator({
      endpoint: "https://merchant.example/validate",
      fetch: fetchMock,
      headers: async () => ({ Authorization: "Bearer short-lived" }),
      credentials: "include",
    });

    await expect(validator.validate(context, {
      signal: new AbortController().signal,
    })).resolves.toEqual({ session: true });
    expect(fetchMock).toHaveBeenCalledWith(
      "https://merchant.example/validate",
      expect.objectContaining({
        credentials: "include",
        headers: {
          Authorization: "Bearer short-lived",
          "Content-Type": "application/json",
        },
      }),
    );

    const invalid = new FetchMerchantValidator({
      endpoint: "https://merchant.example/validate",
      fetch: fetchMock,
      headers: () => ({ "Content-Type": "text/plain" }),
    });
    await expect(invalid.validate(context, {
      signal: new AbortController().signal,
    })).rejects.toThrow(/protected/i);
  });

  test("accepts same-origin and cross-origin endpoint topologies", () => {
    const local = resolveConfig(endpointConfig({
      merchantValidation: { endpoint: "/api/apple-pay/validate" },
    }));
    const crossOrigin = resolveConfig(endpointConfig({
      merchantValidation: {
        endpoint: "https://payments.example/validate",
        credentials: "include",
      },
    }));

    expect(local.merchantValidation.endpoint).toBe("/api/apple-pay/validate");
    expect(crossOrigin.merchantValidation).toMatchObject({
      endpoint: "https://payments.example/validate",
      credentials: "include",
    });
    expect(() => resolveConfig(endpointConfig({
      merchantValidation: { endpoint: "//evil.example/validate" },
    }))).toThrow(/root-relative path or HTTPS URL/i);
  });

  test("enforces timeout and abort on custom validators that ignore cancellation", async () => {
    const callbacks = [];
    const clock = {
      ...deterministicClock(),
      setTimeout: jest.fn((callback) => {
        callbacks.push(callback);
        return callbacks.length;
      }),
    };
    let merchantListener;
    let validationCompletion;
    let validationSignal;
    const validator = {
      validate: jest.fn((context, options) => {
        validationSignal = options.signal;
        return new Promise(() => undefined);
      }),
    };
    const client = createVqApplePay(endpointConfig({
      merchantValidation: { validator },
      platform: {
        clock,
        requestIdFactory: () => "timeout-id",
        paymentRequestFactory: () => ({
          canMakePayment: () => Promise.resolve(true),
          show: () => new Promise(() => undefined),
          addEventListener: (type, listener) => {
            if (type === "merchantvalidation") merchantListener = listener;
          },
          removeEventListener: jest.fn(),
          abort: jest.fn(),
        }),
      },
    }));
    const result = client.pay(payment());
    merchantListener({
      isTrusted: true,
      validationURL: "https://apple-pay-gateway.apple.com/session",
      complete: (promise) => {
        validationCompletion = promise;
        promise.catch(() => undefined);
      },
    });

    callbacks[1]();

    await expect(validationCompletion).rejects.toMatchObject({
      code: "MERCHANT_VALIDATION_FAILED",
      message: "Merchant validation timed out",
    });
    await expect(result).rejects.toMatchObject({
      code: "MERCHANT_VALIDATION_FAILED",
    });
    expect(validationSignal.aborted).toBe(true);
  });

  test("emits typed identifier-only events with injected loader, clock, ID, and factory", async () => {
    const events = [];
    const loader = { load: jest.fn(() => Promise.resolve()) };
    const clock = deterministicClock();
    const paymentRequestFactory = jest.fn((methodData, details) => ({
      canMakePayment: () => Promise.resolve(true),
      show: () => Promise.resolve({
        details: { paymentData: { secret: "never-in-events" } },
        complete: jest.fn(() => Promise.resolve()),
      }),
      addEventListener: jest.fn(),
      removeEventListener: jest.fn(),
      abort: jest.fn(),
      methodData,
      details,
    }));
    const client = createVqApplePay(endpointConfig({
      merchantValidation: { validator: { validate: jest.fn() } },
      observability: { events: (event) => events.push(event) },
      platform: {
        loader,
        clock,
        requestIdFactory: () => "trace-123",
        paymentRequestFactory,
      },
    }));

    await expect(client.checkAvailability()).resolves.toMatchObject({
      status: "available",
    });
    await expect(client.pay(payment())).resolves.toMatchObject({
      sdkRequestId: "trace-123",
    });
    await client.destroy();

    expect(loader.load).toHaveBeenCalledTimes(1);
    expect(events.map((event) => event.type)).toEqual([
      "availability.checked",
      "payment.started",
      "payment.succeeded",
      "client.destroyed",
    ]);
    expect(events.every((event) => event.timestamp === "2026-08-06T10:00:00.000Z"))
      .toBe(true);
    expect(events.every((event) => event.sdkVersion === "2.0.1")).toBe(true);
    expect(JSON.stringify(events)).not.toContain("never-in-events");
  });

  test("observability failures never replace the payment outcome", async () => {
    const logger = {
      error: jest.fn(() => {
        throw new Error("logger failed");
      }),
    };
    const client = createVqApplePay(endpointConfig({
      merchantValidation: { validator: { validate: jest.fn() } },
      observability: {
        logger,
        events: () => {
          throw new Error("sink failed");
        },
      },
      platform: {
        paymentRequestFactory: () => ({
          canMakePayment: () => Promise.resolve(true),
          show: () => Promise.reject(new Error("browser detail")),
          addEventListener: jest.fn(),
          removeEventListener: jest.fn(),
          abort: jest.fn(),
        }),
        requestIdFactory: () => "safe-id",
        clock: deterministicClock(),
      },
    }));

    await expect(client.pay(payment())).rejects.toMatchObject({
      code: "PAYMENT_FAILED",
      sdkRequestId: "safe-id",
    });
    expect(logger.error).toHaveBeenCalledWith(
      "Apple Pay payment failed",
      expect.objectContaining({
        errorCode: "PAYMENT_FAILED",
        sdkRequestId: "safe-id",
      }),
    );
  });
});
