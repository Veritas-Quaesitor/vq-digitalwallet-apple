import type {
  ApplePayRequestExtension,
  NormalizedApplePayPaymentRequest,
  ResolvedVqApplePayConfig,
} from "../core/contracts.js";
import { VqWalletError } from "../core/errors.js";

export interface BrowserPaymentRequestConfiguration {
  readonly methodData: readonly unknown[];
  readonly details: Readonly<Record<string, unknown>>;
  readonly options: Readonly<Record<string, unknown>>;
}

const PROTECTED_METHOD_FIELDS = new Set([
  "version",
  "merchantIdentifier",
  "merchantCapabilities",
  "supportedNetworks",
  "countryCode",
]);
const PROTECTED_DETAIL_FIELDS = new Set([
  "total",
  "displayItems",
  "shippingOptions",
]);

export function buildPaymentRequestConfiguration(
  config: ResolvedVqApplePayConfig,
  payment: NormalizedApplePayPaymentRequest,
  sdkRequestId: string,
): BrowserPaymentRequestConfiguration {
  const extension = resolveExtension(config, payment, sdkRequestId);
  const amount = payment.amount;
  const methodData = Object.freeze([
    Object.freeze({
      supportedMethods: "https://apple.com/apple-pay",
      data: Object.freeze({
        ...extension.methodData,
        version: 3,
        merchantIdentifier: config.merchant.identifier,
        merchantCapabilities: config.defaults.merchantCapabilities,
        supportedNetworks: config.defaults.supportedNetworks,
        countryCode: payment.countryCode,
      }),
    }),
  ]);
  const total = Object.freeze({
    label: config.merchant.displayName,
    amount,
  });
  const displayItems = payment.displayItems.length > 0
    ? payment.displayItems
    : payment.description
      ? Object.freeze([
          Object.freeze({ label: payment.description, amount }),
        ])
      : undefined;
  const details = Object.freeze({
    ...extension.details,
    total,
    ...(displayItems ? { displayItems } : {}),
    ...(payment.shippingOptions.length > 0
      ? { shippingOptions: payment.shippingOptions }
      : {}),
  });
  const options = Object.freeze({ ...payment.preferences });

  return Object.freeze({ methodData, details, options });
}

export function buildAvailabilityRequestConfiguration(
  config: ResolvedVqApplePayConfig,
): BrowserPaymentRequestConfiguration {
  const payment: NormalizedApplePayPaymentRequest = {
    merchantTransactionId: "availability-check",
    amount: Object.freeze({ value: "0.01", currency: config.defaults.currency }),
    countryCode: config.defaults.countryCode,
    displayItems: Object.freeze([]),
    shippingOptions: Object.freeze([]),
    preferences: Object.freeze({
      requestPayerName: false,
      requestPayerEmail: false,
      requestPayerPhone: false,
      requestShipping: false,
      shippingType: "shipping",
    }),
  };
  return buildRequestWithoutExtension(config, payment);
}

function buildRequestWithoutExtension(
  config: ResolvedVqApplePayConfig,
  payment: NormalizedApplePayPaymentRequest,
): BrowserPaymentRequestConfiguration {
  const amount = payment.amount;
  return Object.freeze({
    methodData: Object.freeze([
      Object.freeze({
        supportedMethods: "https://apple.com/apple-pay",
        data: Object.freeze({
          version: 3,
          merchantIdentifier: config.merchant.identifier,
          merchantCapabilities: config.defaults.merchantCapabilities,
          supportedNetworks: config.defaults.supportedNetworks,
          countryCode: payment.countryCode,
        }),
      }),
    ]),
    details: Object.freeze({
      total: Object.freeze({ label: config.merchant.displayName, amount }),
    }),
    options: Object.freeze({ ...payment.preferences }),
  });
}

function resolveExtension(
  config: ResolvedVqApplePayConfig,
  payment: NormalizedApplePayPaymentRequest,
  sdkRequestId: string,
): Required<ApplePayRequestExtension> {
  const extension = config.paymentRequest.extension?.(Object.freeze({
    merchantTransactionId: payment.merchantTransactionId,
    sdkRequestId,
    countryCode: payment.countryCode,
    amount: payment.amount,
  })) || {};

  if (!extension || typeof extension !== "object" || Array.isArray(extension)) {
    throw extensionError("paymentRequest.extension must return an object");
  }
  const unknown = Object.keys(extension).filter(
    (key) => key !== "methodData" && key !== "details",
  );
  if (unknown.length > 0) {
    throw extensionError(`request extension contains unknown field(s): ${unknown.join(", ")}`);
  }

  return Object.freeze({
    methodData: normalizeExtensionRecord(
      extension.methodData,
      PROTECTED_METHOD_FIELDS,
      "methodData",
    ),
    details: normalizeExtensionRecord(
      extension.details,
      PROTECTED_DETAIL_FIELDS,
      "details",
    ),
  });
}

function normalizeExtensionRecord(
  value: Readonly<Record<string, unknown>> | undefined,
  protectedFields: ReadonlySet<string>,
  field: string,
): Readonly<Record<string, unknown>> {
  if (value === undefined) return Object.freeze({});
  if (!isPlainObject(value)) {
    throw extensionError(`request extension ${field} must be a plain object`);
  }
  const protectedKeys = Object.keys(value).filter((key) => protectedFields.has(key));
  if (protectedKeys.length > 0) {
    throw extensionError(
      `request extension cannot overwrite protected ${field} field(s): ${protectedKeys.join(", ")}`,
    );
  }
  return cloneExtensionObject(value, new Set());
}

function cloneExtensionObject(
  value: Readonly<Record<string, unknown>>,
  seen: Set<object>,
): Readonly<Record<string, unknown>> {
  if (seen.has(value)) throw extensionError("request extension must not be cyclic");
  seen.add(value);
  const output: Record<string, unknown> = {};
  for (const [key, child] of Object.entries(value)) {
    if (["__proto__", "constructor", "prototype"].includes(key)) {
      throw extensionError(`request extension field ${key} is not allowed`);
    }
    output[key] = cloneExtensionValue(child, seen);
  }
  seen.delete(value);
  return Object.freeze(output);
}

function cloneExtensionValue(value: unknown, seen: Set<object>): unknown {
  if (
    value === null ||
    typeof value === "string" ||
    typeof value === "boolean"
  ) {
    return value;
  }
  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      throw extensionError("request extension numbers must be finite");
    }
    return value;
  }
  if (Array.isArray(value)) {
    if (seen.has(value)) throw extensionError("request extension must not be cyclic");
    seen.add(value);
    const result = Object.freeze(value.map((item) => cloneExtensionValue(item, seen)));
    seen.delete(value);
    return result;
  }
  if (isPlainObject(value)) return cloneExtensionObject(value, seen);
  throw extensionError("request extension values must be JSON-compatible");
}

function isPlainObject(value: unknown): value is Readonly<Record<string, unknown>> {
  if (!value || typeof value !== "object") return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function extensionError(message: string): VqWalletError {
  return new VqWalletError("INVALID_CONFIGURATION", message, {
    category: "configuration",
    retryable: false,
  });
}
