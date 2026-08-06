export type VqWalletErrorCode =
  | "INVALID_CONFIGURATION"
  | "INVALID_PAYMENT_REQUEST"
  | "UNSUPPORTED_ENVIRONMENT"
  | "APPLE_PAY_UNAVAILABLE"
  | "INITIALIZATION_FAILED"
  | "PAYMENT_IN_PROGRESS"
  | "PAYMENT_CANCELLED"
  | "PAYMENT_TIMED_OUT"
  | "MERCHANT_VALIDATION_FAILED"
  | "PAYMENT_FAILED"
  | "CLIENT_DESTROYED";

export type VqWalletErrorCategory =
  | "configuration"
  | "environment"
  | "initialization"
  | "payment"
  | "merchantValidation"
  | "lifecycle";

export type ApplePayCardNetwork =
  | "amex"
  | "discover"
  | "interac"
  | "jcb"
  | "masterCard"
  | "visa"
  | (string & Record<never, never>);

export type ApplePayMerchantCapability =
  | "supports3DS"
  | "supportsCredit"
  | "supportsDebit"
  | "supportsEMV"
  | (string & Record<never, never>);

export interface Money {
  readonly value: string;
  readonly currency: string;
}

export interface ApplePayMerchantConfig {
  readonly identifier: string;
  readonly displayName: string;
}

export interface ApplePayDefaultsConfig {
  readonly countryCode?: string;
  readonly currency?: string;
  readonly supportedNetworks?: readonly ApplePayCardNetwork[];
  readonly merchantCapabilities?: readonly ApplePayMerchantCapability[];
}

export interface ApplePayPolicyConfig {
  readonly allowedCountries?: readonly string[];
  readonly allowedCurrencies?: readonly string[];
}

export interface ApplePayRequestPreferences {
  readonly requestPayerName?: boolean;
  readonly requestPayerEmail?: boolean;
  readonly requestPayerPhone?: boolean;
  readonly requestShipping?: boolean;
  readonly shippingType?: "shipping" | "delivery" | "pickup";
}

export interface ApplePayRequestExtension {
  readonly methodData?: Readonly<Record<string, unknown>>;
  readonly details?: Readonly<Record<string, unknown>>;
}

export interface ApplePayRequestExtensionContext {
  readonly merchantTransactionId: string;
  readonly sdkRequestId: string;
  readonly countryCode: string;
  readonly amount: Readonly<Money>;
}

export type ApplePayRequestExtensionProvider = (
  context: ApplePayRequestExtensionContext,
) => ApplePayRequestExtension | undefined;

export interface ApplePayPaymentRequestConfig
  extends ApplePayRequestPreferences {
  readonly extension?: ApplePayRequestExtensionProvider;
}

export interface MerchantValidationContext {
  readonly validationURL: string;
  readonly merchantIdentifier: string;
  readonly displayName: string;
  readonly domainName: string;
  readonly initiative: "web";
  readonly initiativeContext: string;
  readonly sdkRequestId: string;
}

export interface MerchantValidator {
  validate(
    context: MerchantValidationContext,
    options: Readonly<{ signal: AbortSignal }>,
  ): Promise<unknown>;
}

export type MerchantValidationHeaderProvider = (
  context: MerchantValidationContext,
) =>
  | Readonly<Record<string, string>>
  | Promise<Readonly<Record<string, string>>>;

export interface MerchantValidationConfig {
  readonly endpoint?: string;
  readonly validator?: MerchantValidator;
  readonly fetch?: typeof fetch;
  readonly headers?: MerchantValidationHeaderProvider;
  readonly credentials?: RequestCredentials;
}

export interface ApplePayTimeoutConfig {
  readonly payment?: number;
  readonly merchantValidation?: number;
}

export interface VqWalletLogger {
  debug?(message: string, context?: Readonly<Record<string, unknown>>): void;
  info?(message: string, context?: Readonly<Record<string, unknown>>): void;
  warn?(message: string, context?: Readonly<Record<string, unknown>>): void;
  error?(message: string, context?: Readonly<Record<string, unknown>>): void;
}

export type VqApplePayEvent = Readonly<{
  sdkVersion: string;
  type:
    | "availability.checked"
    | "payment.started"
    | "payment.succeeded"
    | "payment.failed"
    | "client.destroyed";
  timestamp: string;
  sdkRequestId?: string;
  merchantTransactionId?: string;
  status?: "available" | "unavailable" | "unsupported";
  errorCode?: VqWalletErrorCode;
}>;

export type VqApplePayEventSink = (event: VqApplePayEvent) => void;

export interface ApplePayObservabilityConfig {
  readonly logger?: VqWalletLogger;
  readonly events?: VqApplePayEventSink;
}

export interface ApplePayClock {
  now(): Date;
  setTimeout(callback: () => void, delay: number): ReturnType<typeof setTimeout>;
  clearTimeout(timeoutId: ReturnType<typeof setTimeout>): void;
}

export interface ApplePaySdkLoader {
  load(): Promise<void>;
}

export interface ApplePayPaymentRequestLike {
  canMakePayment(): Promise<boolean | Record<string, unknown>>;
  show(): Promise<ApplePayPaymentResponseLike>;
  abort?(): Promise<void> | void;
  addEventListener(type: string, listener: (event: unknown) => void): void;
  removeEventListener?(type: string, listener: (event: unknown) => void): void;
}

export interface ApplePayPaymentResponseLike {
  readonly details: unknown;
  readonly payerName?: string | null;
  readonly payerEmail?: string | null;
  readonly payerPhone?: string | null;
  readonly shippingAddress?: unknown;
  complete(result: "success" | "fail" | "unknown"): Promise<void>;
}

export type ApplePayPaymentRequestFactory = (
  methodData: readonly unknown[],
  details: Readonly<Record<string, unknown>>,
  options: Readonly<Record<string, unknown>>,
) => ApplePayPaymentRequestLike;

export interface ApplePayPlatformConfig {
  readonly requestIdFactory?: () => string;
  readonly clock?: ApplePayClock;
  readonly loader?: ApplePaySdkLoader;
  readonly paymentRequestFactory?: ApplePayPaymentRequestFactory;
}

export interface VqApplePayConfig {
  readonly merchant: ApplePayMerchantConfig;
  readonly defaults?: ApplePayDefaultsConfig;
  readonly policies?: ApplePayPolicyConfig;
  readonly paymentRequest?: ApplePayPaymentRequestConfig;
  readonly merchantValidation: MerchantValidationConfig;
  readonly timeouts?: ApplePayTimeoutConfig;
  readonly observability?: ApplePayObservabilityConfig;
  readonly platform?: ApplePayPlatformConfig;
}

export interface ResolvedVqApplePayConfig {
  readonly merchant: Readonly<Required<ApplePayMerchantConfig>>;
  readonly defaults: Readonly<{
    countryCode: string;
    currency: string;
    supportedNetworks: readonly ApplePayCardNetwork[];
    merchantCapabilities: readonly ApplePayMerchantCapability[];
  }>;
  readonly policies: Readonly<{
    allowedCountries: readonly string[];
    allowedCurrencies: readonly string[];
  }>;
  readonly paymentRequest: Readonly<Required<ApplePayRequestPreferences>> &
    Readonly<{ extension?: ApplePayRequestExtensionProvider }>;
  readonly merchantValidation: Readonly<MerchantValidationConfig>;
  readonly timeouts: Readonly<Required<ApplePayTimeoutConfig>>;
  readonly observability: Readonly<ApplePayObservabilityConfig>;
  readonly platform: Readonly<ApplePayPlatformConfig>;
}

export interface ApplePayDisplayItem {
  readonly label: string;
  readonly amount: Money;
}

export interface ApplePayShippingOption {
  readonly id: string;
  readonly label: string;
  readonly amount: Money;
  readonly selected?: boolean;
}

export interface ApplePayPaymentRequest {
  readonly merchantTransactionId: string;
  readonly amount: Money;
  readonly countryCode?: string;
  readonly description?: string;
  readonly displayItems?: readonly ApplePayDisplayItem[];
  readonly shippingOptions?: readonly ApplePayShippingOption[];
  readonly preferences?: ApplePayRequestPreferences;
}

export interface NormalizedApplePayPaymentRequest {
  readonly merchantTransactionId: string;
  readonly amount: Readonly<Money>;
  readonly countryCode: string;
  readonly description?: string;
  readonly displayItems: readonly Readonly<ApplePayDisplayItem>[];
  readonly shippingOptions: readonly Readonly<ApplePayShippingOption>[];
  readonly preferences: Readonly<Required<ApplePayRequestPreferences>>;
}

export interface ApplePayPayOptions {
  readonly signal?: AbortSignal;
}

export type ApplePayUnavailableReason =
  | "cannotMakePayments"
  | "capabilityCheckFailed";

export type ApplePayAvailability =
  | Readonly<{
      status: "available";
      capabilities?: Readonly<Record<string, unknown>>;
    }>
  | Readonly<{
      status: "unavailable";
      reason: ApplePayUnavailableReason;
    }>
  | Readonly<{
      status: "unsupported";
      missing: readonly string[];
    }>;

export interface ApplePayPaymentResult {
  readonly walletType: "applePay";
  readonly success: true;
  readonly token: string;
  readonly transactionId: string;
  readonly message: "Apple Pay token generated successfully";
  readonly paymentDataEncoding: "base64-json";
  readonly merchantTransactionId: string;
  readonly sdkRequestId: string;
  readonly payer?: Readonly<Record<string, unknown>>;
  readonly shippingAddress?: Readonly<Record<string, unknown>>;
}

export type ApplePayClientState =
  | "created"
  | "checking"
  | "ready"
  | "unavailable"
  | "paying"
  | "destroyed";

export interface VqApplePayClient {
  checkAvailability(): Promise<ApplePayAvailability>;
  pay(
    request: ApplePayPaymentRequest,
    options?: ApplePayPayOptions,
  ): Promise<ApplePayPaymentResult>;
  abort(): Promise<void>;
  destroy(): Promise<void>;
}
