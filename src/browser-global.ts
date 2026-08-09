import { createVqApplePay as createCoreClient } from "./apple-pay/client.js";
import { BrowserApplePaySdkLoader } from "./browser/apple-pay-sdk-loader.js";
import type { VqApplePayClient, VqApplePayConfig } from "./core/contracts.js";

export { VqWalletError, isVqWalletError } from "./core/errors.js";
export type { VqWalletErrorOptions } from "./core/errors.js";
export { FetchMerchantValidator } from "./transport/merchant-validation.js";
export { mountApplePayButton } from "./ui/button.js";
export { SDK_VERSION } from "./version.js";
export type { FetchMerchantValidatorOptions } from "./transport/merchant-validation.js";
export type {
  ApplePayButtonHandle,
  ApplePayButtonOptions,
  ApplePayButtonStyle,
  ApplePayButtonType,
} from "./ui/button.js";
export type {
  ApplePayAvailability,
  ApplePayCardNetwork,
  ApplePayClientState,
  ApplePayClock,
  ApplePayDefaultsConfig,
  ApplePayDisplayItem,
  ApplePayMerchantCapability,
  ApplePayMerchantConfig,
  ApplePayObservabilityConfig,
  ApplePayPayOptions,
  ApplePayPaymentRequest,
  ApplePayPaymentRequestConfig,
  ApplePayPaymentRequestFactory,
  ApplePayPaymentRequestLike,
  ApplePayPaymentResponseLike,
  ApplePayPaymentResult,
  ApplePayPlatformConfig,
  ApplePayPolicyConfig,
  ApplePayRequestExtension,
  ApplePayRequestExtensionContext,
  ApplePayRequestExtensionProvider,
  ApplePayRequestPreferences,
  ApplePaySdkLoader,
  ApplePayShippingOption,
  ApplePayTimeoutConfig,
  ApplePayUnavailableReason,
  MerchantValidationConfig,
  MerchantValidationContext,
  MerchantValidationHeaderProvider,
  MerchantValidator,
  Money,
  VqApplePayClient,
  VqApplePayConfig,
  VqApplePayEvent,
  VqApplePayEventSink,
  VqWalletErrorCategory,
  VqWalletErrorCode,
  VqWalletLogger,
} from "./core/contracts.js";

/** Controls loading of Apple's pinned browser SDK. */
export interface BrowserApplePaySdkOptions {
  /** Maximum Apple Pay JS load time in milliseconds. */
  readonly timeoutMs?: number;
  /** Content Security Policy nonce applied to the injected Apple Pay JS script. */
  readonly cspNonce?: string;
}

/** Complete configuration accepted by the hosted browser factory. */
export type BrowserVqApplePayConfig = VqApplePayConfig & Readonly<{
  applePaySdk?: BrowserApplePaySdkOptions;
}>;

/**
 * Creates an immutable Apple Pay client and supplies the secure browser SDK
 * loader unless the merchant injects a platform loader.
 */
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
