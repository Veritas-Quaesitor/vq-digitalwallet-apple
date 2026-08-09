const {
  missingBrowserCapabilities,
  readBrowserEnvironment,
} = require("../src/browser/environment.ts");

describe("browser environment boundary", () => {
  test("captures the supported browser adapters", () => {
    const environment = readBrowserEnvironment();

    expect(environment).toMatchObject({
      PaymentRequest: global.PaymentRequest,
      AbortController: global.AbortController,
      crypto: global.crypto,
      URL: global.URL,
      location: global.location,
    });
    expect(environment.fetch).toEqual(expect.any(Function));
    expect(environment.btoa).toEqual(expect.any(Function));
    expect(environment.setTimeout).toEqual(expect.any(Function));
    expect(environment.clearTimeout).toEqual(expect.any(Function));
  });

  test("reports every required missing browser capability", () => {
    expect(missingBrowserCapabilities({
      setTimeout: global.setTimeout,
      clearTimeout: global.clearTimeout,
    })).toEqual([
      "PaymentRequest API",
      "AbortController",
      "fetch",
      "secure random source",
      "URL",
      "Base64 encoder",
    ]);
  });

  test("supports injected adapters for optional capability requirements", () => {
    const missing = missingBrowserCapabilities({
      AbortController: global.AbortController,
      URL: global.URL,
      btoa: global.btoa,
      setTimeout: global.setTimeout,
      clearTimeout: global.clearTimeout,
    }, {
      paymentRequest: false,
      fetch: false,
      secureRandom: false,
    });

    expect(missing).toEqual([]);
    expect(Object.isFrozen(missing)).toBe(true);
  });
});
