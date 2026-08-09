const {
  APPLE_PAY_SDK_SRI,
  APPLE_PAY_SDK_URL,
  BrowserApplePaySdkLoader,
  resetApplePaySdkLoaderForTests,
} = require("../src/browser/apple-pay-sdk-loader.ts");

describe("Apple Pay JS browser loader", () => {
  beforeEach(() => {
    resetApplePaySdkLoaderForTests();
    document.createElement.mockClear();
    document.head.appendChild.mockClear();
    document.querySelector.mockReset();
    document.querySelector.mockReturnValue(null);
  });

  test("shares one integrity-pinned script load", async () => {
    const loader = new BrowserApplePaySdkLoader(5000, "nonce-123");
    const first = loader.load();
    const second = loader.load();

    expect(second).toBe(first);
    await first;

    const script = document.head.appendChild.mock.calls[0][0];
    expect(script.src).toBe(APPLE_PAY_SDK_URL);
    expect(script.integrity).toBe(APPLE_PAY_SDK_SRI);
    expect(script.crossOrigin).toBe("anonymous");
    expect(script.nonce).toBe("nonce-123");
    expect(script.dataset.vqApplePayReady).toBe("true");
  });

  test("rejects an invalid timeout before touching the document", () => {
    expect(() => new BrowserApplePaySdkLoader(0)).toThrow(
      "Apple Pay JS timeout must be a positive number",
    );
  });

  test("reuses a script already loaded by this SDK", async () => {
    const existing = { dataset: { vqApplePayReady: "true" } };
    document.querySelector.mockReturnValue(existing);

    await new BrowserApplePaySdkLoader().load();

    expect(document.head.appendChild).not.toHaveBeenCalled();
  });

  test("reports a script load failure and allows a retry", async () => {
    document.head.appendChild.mockImplementationOnce((script) => {
      process.nextTick(() => script.onerror?.());
      return script;
    });

    await expect(new BrowserApplePaySdkLoader().load()).rejects.toThrow(
      "Apple Pay JS failed to load",
    );

    await expect(new BrowserApplePaySdkLoader().load()).resolves.toBeUndefined();
    expect(document.head.appendChild).toHaveBeenCalledTimes(2);
  });

  test("reports a script load timeout and allows a retry", async () => {
    let expire;
    global.setTimeout.mockImplementationOnce((callback) => {
      expire = callback;
      return 1;
    });
    document.head.appendChild.mockImplementationOnce((script) => script);

    const first = new BrowserApplePaySdkLoader(25).load();
    expire();
    await expect(first).rejects.toThrow("Apple Pay JS loading timed out");

    await expect(new BrowserApplePaySdkLoader().load()).resolves.toBeUndefined();
    expect(document.head.appendChild).toHaveBeenCalledTimes(2);
  });
});
