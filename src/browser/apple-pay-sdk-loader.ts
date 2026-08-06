import type { ApplePaySdkLoader } from "../core/contracts.js";

export const APPLE_PAY_SDK_URL =
  "https://applepay.cdn-apple.com/jsapi/v1.3.8/apple-pay-sdk.js";
export const APPLE_PAY_SDK_SRI =
  "sha384-u/9mOkmShCO0v+dqCAZFhiutJuORfzvuyM5i+676iy7mLSWS6rlllHrIt15f/mqH";

let loadingPromise: Promise<void> | null = null;

export class BrowserApplePaySdkLoader implements ApplePaySdkLoader {
  constructor(
    private readonly timeoutMs = 10_000,
    private readonly cspNonce?: string,
  ) {
    if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
      throw new TypeError("Apple Pay JS timeout must be a positive number");
    }
  }

  load(): Promise<void> {
    if (loadingPromise) return loadingPromise;
    if (typeof document === "undefined") {
      return Promise.reject(new Error("Apple Pay JS requires a browser document"));
    }

    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${APPLE_PAY_SDK_URL}"]`,
    );
    if (existing?.dataset.vqApplePayReady === "true") return Promise.resolve();

    loadingPromise = new Promise<void>((resolve, reject) => {
      const script = existing ?? document.createElement("script");
      let timeoutId: ReturnType<typeof setTimeout>;

      const settle = (error?: Error): void => {
        clearTimeout(timeoutId);
        script.onload = null;
        script.onerror = null;
        loadingPromise = null;
        if (error) reject(error);
        else {
          script.dataset.vqApplePayReady = "true";
          resolve();
        }
      };

      timeoutId = setTimeout(
        () => settle(new Error("Apple Pay JS loading timed out")),
        this.timeoutMs,
      );
      script.onload = () => settle();
      script.onerror = () => settle(new Error("Apple Pay JS failed to load"));

      if (!existing) {
        script.src = APPLE_PAY_SDK_URL;
        script.async = true;
        script.crossOrigin = "anonymous";
        script.integrity = APPLE_PAY_SDK_SRI;
        script.referrerPolicy = "no-referrer-when-downgrade";
        if (this.cspNonce) script.nonce = this.cspNonce;
        document.head.appendChild(script);
      }
    });

    return loadingPromise;
  }
}

export function resetApplePaySdkLoaderForTests(): void {
  loadingPromise = null;
}
