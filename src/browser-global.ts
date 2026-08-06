import { createVqApplePay as createCoreClient } from "./apple-pay/client.js";
import { BrowserApplePaySdkLoader } from "./browser/apple-pay-sdk-loader.js";
import type { VqApplePayClient, VqApplePayConfig } from "./core/contracts.js";

export { VqWalletError, isVqWalletError } from "./core/errors.js";
export { FetchMerchantValidator } from "./transport/merchant-validation.js";
export { mountApplePayButton } from "./ui/button.js";
export { SDK_VERSION } from "./version.js";

export interface BrowserApplePaySdkOptions {
  readonly timeoutMs?: number;
  readonly cspNonce?: string;
}

export type BrowserVqApplePayConfig = VqApplePayConfig & Readonly<{
  applePaySdk?: BrowserApplePaySdkOptions;
}>;

export function createVqApplePay(config: BrowserVqApplePayConfig): VqApplePayClient {
  const { applePaySdk, ...coreConfig } = config;
  return createCoreClient({
    ...coreConfig,
    platform: {
      ...coreConfig.platform,
      loader: coreConfig.platform?.loader ?? new BrowserApplePaySdkLoader(
        applePaySdk?.timeoutMs,
        applePaySdk?.cspNonce,
      ),
    },
  });
}
