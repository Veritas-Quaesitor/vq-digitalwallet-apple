import type {
  ApplePayDisplayItem,
  ApplePayPaymentRequest,
  ApplePayRequestPreferences,
  ApplePayShippingOption,
  NormalizedApplePayPaymentRequest,
  ResolvedVqApplePayConfig,
  VqApplePayConfig,
} from "./contracts.js";
import { VqWalletError } from "./errors.js";
import { normalizeMoney } from "./money.js";

const DEFAULT_PAYMENT_TIMEOUT = 30_000;
const DEFAULT_VALIDATION_TIMEOUT = 10_000;
const IDENTIFIER = /^[A-Za-z0-9._-]+$/;
const COUNTRY_CODE = /^[A-Z]{2}$/;
const CURRENCY_CODE = /^[A-Z]{3}$/;
// Control characters are invalid in payment-sheet and identity text fields.
// eslint-disable-next-line no-control-regex
const CONTROL_CHARACTERS = /[\u0000-\u001F\u007F]/;

const DEFAULT_PREFERENCES: Required<ApplePayRequestPreferences> = {
  requestPayerName: false,
  requestPayerEmail: false,
  requestPayerPhone: false,
  requestShipping: false,
  shippingType: "shipping",
};

export function resolveV2Config(
  input: VqApplePayConfig,
): ResolvedVqApplePayConfig {
  if (!input || typeof input !== "object") {
    throw invalidConfig("configuration is required");
  }
  rejectUnknownKeys(input, [
    "merchant",
    "defaults",
    "policies",
    "paymentRequest",
    "merchantValidation",
    "timeouts",
    "observability",
    "platform",
  ], "configuration");

  const identifier = validateText(
    input.merchant?.identifier,
    "merchant.identifier",
    255,
    invalidConfig,
  );
  if (!IDENTIFIER.test(identifier)) {
    throw invalidConfig("merchant.identifier contains invalid characters");
  }
  const displayName = validateText(
    input.merchant?.displayName,
    "merchant.displayName",
    128,
    invalidConfig,
  );
  rejectUnknownKeys(input.merchant, ["identifier", "displayName"], "merchant");

  const countryCode = validateCountry(
    input.defaults?.countryCode || "ZA",
    "defaults.countryCode",
    invalidConfig,
  );
  const currency = validateCurrency(
    input.defaults?.currency || "ZAR",
    "defaults.currency",
    invalidConfig,
  );
  const supportedNetworks = validateStringList(
    input.defaults?.supportedNetworks || ["masterCard", "visa"],
    "defaults.supportedNetworks",
  );
  const merchantCapabilities = validateStringList(
    input.defaults?.merchantCapabilities || ["supports3DS"],
    "defaults.merchantCapabilities",
  );
  rejectUnknownKeys(
    input.defaults,
    ["countryCode", "currency", "supportedNetworks", "merchantCapabilities"],
    "defaults",
  );

  const allowedCountries = validateCodePolicy(
    input.policies?.allowedCountries || [countryCode],
    "policies.allowedCountries",
    COUNTRY_CODE,
  );
  const allowedCurrencies = validateCodePolicy(
    input.policies?.allowedCurrencies || [currency],
    "policies.allowedCurrencies",
    CURRENCY_CODE,
  );
  if (!allowedCountries.includes(countryCode)) {
    throw invalidConfig("defaults.countryCode must be allowed by policies.allowedCountries");
  }
  if (!allowedCurrencies.includes(currency)) {
    throw invalidConfig("defaults.currency must be allowed by policies.allowedCurrencies");
  }
  rejectUnknownKeys(
    input.policies,
    ["allowedCountries", "allowedCurrencies"],
    "policies",
  );

  const paymentRequest = resolvePreferences(input.paymentRequest);
  rejectUnknownKeys(
    input.paymentRequest,
    [
      "requestPayerName",
      "requestPayerEmail",
      "requestPayerPhone",
      "requestShipping",
      "shippingType",
      "extension",
    ],
    "paymentRequest",
  );
  if (
    input.paymentRequest?.extension !== undefined &&
    typeof input.paymentRequest.extension !== "function"
  ) {
    throw invalidConfig("paymentRequest.extension must be a function");
  }

  const merchantValidation = resolveMerchantValidation(input);
  const payment = validateTimeout(
    input.timeouts?.payment,
    DEFAULT_PAYMENT_TIMEOUT,
    "timeouts.payment",
  );
  const merchantValidationTimeout = validateTimeout(
    input.timeouts?.merchantValidation,
    DEFAULT_VALIDATION_TIMEOUT,
    "timeouts.merchantValidation",
  );
  rejectUnknownKeys(
    input.timeouts,
    ["payment", "merchantValidation"],
    "timeouts",
  );

  validateAdapters(input);

  return Object.freeze({
    merchant: Object.freeze({ identifier, displayName }),
    defaults: Object.freeze({
      countryCode,
      currency,
      supportedNetworks,
      merchantCapabilities,
    }),
    policies: Object.freeze({ allowedCountries, allowedCurrencies }),
    paymentRequest: Object.freeze({
      ...paymentRequest,
      ...(input.paymentRequest?.extension
        ? { extension: input.paymentRequest.extension }
        : {}),
    }),
    merchantValidation,
    timeouts: Object.freeze({
      payment,
      merchantValidation: merchantValidationTimeout,
    }),
    observability: Object.freeze({
      ...(input.observability?.logger ? { logger: input.observability.logger } : {}),
      ...(input.observability?.events ? { events: input.observability.events } : {}),
    }),
    platform: Object.freeze({
      ...(input.platform?.requestIdFactory
        ? { requestIdFactory: input.platform.requestIdFactory }
        : {}),
      ...(input.platform?.clock ? { clock: input.platform.clock } : {}),
      ...(input.platform?.loader ? { loader: input.platform.loader } : {}),
      ...(input.platform?.paymentRequestFactory
        ? { paymentRequestFactory: input.platform.paymentRequestFactory }
        : {}),
    }),
  });
}

export function normalizePaymentRequest(
  input: ApplePayPaymentRequest,
  config: ResolvedVqApplePayConfig,
): NormalizedApplePayPaymentRequest {
  if (!input || typeof input !== "object") {
    throw invalidPayment("payment request is required");
  }
  rejectUnknownKeys(input, [
    "merchantTransactionId",
    "amount",
    "countryCode",
    "description",
    "displayItems",
    "shippingOptions",
    "preferences",
  ], "payment request", invalidPayment);

  const merchantTransactionId = validateText(
    input.merchantTransactionId,
    "merchantTransactionId",
    128,
    invalidPayment,
  );
  const amount = normalizeMoney(input.amount);
  const countryCode = validateCountry(
    input.countryCode || config.defaults.countryCode,
    "countryCode",
    invalidPayment,
  );

  if (!config.policies.allowedCountries.includes(countryCode)) {
    throw invalidPayment(`countryCode ${countryCode} is not allowed`);
  }
  if (!config.policies.allowedCurrencies.includes(amount.currency)) {
    throw invalidPayment(`amount.currency ${amount.currency} is not allowed`);
  }

  const description = input.description === undefined
    ? undefined
    : validateText(input.description, "description", 255, invalidPayment);
  const displayItems = normalizeDisplayItems(input.displayItems, amount.currency);
  const shippingOptions = normalizeShippingOptions(
    input.shippingOptions,
    amount.currency,
  );
  rejectUnknownKeys(
    input.preferences,
    [
      "requestPayerName",
      "requestPayerEmail",
      "requestPayerPhone",
      "requestShipping",
      "shippingType",
    ],
    "preferences",
    invalidPayment,
  );
  const preferences = Object.freeze(
    resolvePreferences(input.preferences, config.paymentRequest, invalidPayment),
  );

  if (shippingOptions.length > 0 && !preferences.requestShipping) {
    throw invalidPayment("shippingOptions require requestShipping to be enabled");
  }

  return Object.freeze({
    merchantTransactionId,
    amount,
    countryCode,
    ...(description ? { description } : {}),
    displayItems,
    shippingOptions,
    preferences,
  });
}

function resolveMerchantValidation(
  input: VqApplePayConfig,
): ResolvedVqApplePayConfig["merchantValidation"] {
  const value = input.merchantValidation;
  if (!value || typeof value !== "object") {
    throw invalidConfig("merchantValidation configuration is required");
  }
  rejectUnknownKeys(
    value,
    ["endpoint", "validator", "fetch", "headers", "credentials"],
    "merchantValidation",
  );

  const hasEndpoint = value.endpoint !== undefined;
  const hasValidator = value.validator !== undefined;
  if (hasEndpoint === hasValidator) {
    throw invalidConfig(
      "merchantValidation must configure exactly one endpoint or validator",
    );
  }
  if (hasValidator && typeof value.validator?.validate !== "function") {
    throw invalidConfig("merchantValidation.validator must implement validate()");
  }
  if (hasValidator && (value.fetch || value.headers || value.credentials)) {
    throw invalidConfig(
      "fetch, headers, and credentials apply only to endpoint validation",
    );
  }
  if (value.fetch !== undefined && typeof value.fetch !== "function") {
    throw invalidConfig("merchantValidation.fetch must be a function");
  }
  if (value.headers !== undefined && typeof value.headers !== "function") {
    throw invalidConfig("merchantValidation.headers must be a function");
  }
  if (
    value.credentials !== undefined &&
    !["omit", "same-origin", "include"].includes(value.credentials)
  ) {
    throw invalidConfig("merchantValidation.credentials is invalid");
  }

  return Object.freeze({
    ...(hasEndpoint ? { endpoint: validateMerchantEndpoint(value.endpoint) } : {}),
    ...(hasValidator ? { validator: value.validator } : {}),
    ...(value.fetch ? { fetch: value.fetch } : {}),
    ...(value.headers ? { headers: value.headers } : {}),
    ...(value.credentials ? { credentials: value.credentials } : {}),
  });
}

function validateAdapters(input: VqApplePayConfig): void {
  rejectUnknownKeys(input.observability, ["logger", "events"], "observability");
  if (input.observability?.events && typeof input.observability.events !== "function") {
    throw invalidConfig("observability.events must be a function");
  }
  rejectUnknownKeys(
    input.platform,
    ["requestIdFactory", "clock", "loader", "paymentRequestFactory"],
    "platform",
  );
  if (
    input.platform?.requestIdFactory &&
    typeof input.platform.requestIdFactory !== "function"
  ) {
    throw invalidConfig("platform.requestIdFactory must be a function");
  }
  if (
    input.platform?.paymentRequestFactory &&
    typeof input.platform.paymentRequestFactory !== "function"
  ) {
    throw invalidConfig("platform.paymentRequestFactory must be a function");
  }
  if (input.platform?.loader && typeof input.platform.loader.load !== "function") {
    throw invalidConfig("platform.loader must implement load()");
  }
  const clock = input.platform?.clock;
  if (
    clock &&
    (typeof clock.now !== "function" ||
      typeof clock.setTimeout !== "function" ||
      typeof clock.clearTimeout !== "function")
  ) {
    throw invalidConfig("platform.clock must implement now/setTimeout/clearTimeout");
  }
}

function resolvePreferences(
  input: ApplePayRequestPreferences | undefined,
  fallback: Required<ApplePayRequestPreferences> = DEFAULT_PREFERENCES,
  errorFactory: (message: string) => VqWalletError = invalidConfig,
): Required<ApplePayRequestPreferences> {
  if (input?.shippingType && !["shipping", "delivery", "pickup"].includes(input.shippingType)) {
    throw errorFactory("shippingType is invalid");
  }
  return {
    requestPayerName: resolveBoolean(
      input?.requestPayerName,
      fallback.requestPayerName,
      "requestPayerName",
      errorFactory,
    ),
    requestPayerEmail: resolveBoolean(
      input?.requestPayerEmail,
      fallback.requestPayerEmail,
      "requestPayerEmail",
      errorFactory,
    ),
    requestPayerPhone: resolveBoolean(
      input?.requestPayerPhone,
      fallback.requestPayerPhone,
      "requestPayerPhone",
      errorFactory,
    ),
    requestShipping: resolveBoolean(
      input?.requestShipping,
      fallback.requestShipping,
      "requestShipping",
      errorFactory,
    ),
    shippingType: input?.shippingType ?? fallback.shippingType,
  };
}

function normalizeDisplayItems(
  items: readonly ApplePayDisplayItem[] | undefined,
  currency: string,
): readonly Readonly<ApplePayDisplayItem>[] {
  if (!items) return Object.freeze([]);
  if (!Array.isArray(items) || items.length > 50) {
    throw invalidPayment("displayItems must be an array with at most 50 items");
  }
  return Object.freeze(items.map((item, index) => {
    const amount = normalizeMoney(item?.amount, {
      allowZero: true,
      allowNegative: true,
    });
    if (amount.currency !== currency) {
      throw invalidPayment(`displayItems[${index}] currency must match total`);
    }
    return Object.freeze({
      label: validateText(item?.label, `displayItems[${index}].label`, 255, invalidPayment),
      amount,
    });
  }));
}

function normalizeShippingOptions(
  options: readonly ApplePayShippingOption[] | undefined,
  currency: string,
): readonly Readonly<ApplePayShippingOption>[] {
  if (!options) return Object.freeze([]);
  if (!Array.isArray(options) || options.length > 20) {
    throw invalidPayment("shippingOptions must be an array with at most 20 items");
  }
  let selectedCount = 0;
  const normalized = options.map((option, index) => {
    const amount = normalizeMoney(option?.amount, { allowZero: true });
    if (amount.currency !== currency) {
      throw invalidPayment(`shippingOptions[${index}] currency must match total`);
    }
    if (option.selected) selectedCount += 1;
    return Object.freeze({
      id: validateText(option?.id, `shippingOptions[${index}].id`, 128, invalidPayment),
      label: validateText(option?.label, `shippingOptions[${index}].label`, 255, invalidPayment),
      amount,
      selected: option.selected === true,
    });
  });
  if (selectedCount > 1) {
    throw invalidPayment("only one shipping option may be selected");
  }
  if (new Set(normalized.map((option) => option.id)).size !== normalized.length) {
    throw invalidPayment("shipping option IDs must be unique");
  }
  return Object.freeze(normalized);
}

function validateText(
  value: unknown,
  field: string,
  maxLength: number,
  errorFactory: (message: string) => VqWalletError,
): string {
  if (typeof value !== "string") throw errorFactory(`${field} must be a string`);
  const normalized = value.trim();
  if (
    normalized.length === 0 ||
    normalized.length > maxLength ||
    CONTROL_CHARACTERS.test(normalized)
  ) {
    throw errorFactory(
      `${field} is empty, too long, or contains control characters`,
    );
  }
  return normalized;
}

function validateCountry(
  value: string,
  field: string,
  errorFactory: (message: string) => VqWalletError,
): string {
  const normalized = value.toUpperCase();
  if (!COUNTRY_CODE.test(normalized)) {
    throw errorFactory(`${field} must be an ISO country code`);
  }
  return normalized;
}

function validateCurrency(
  value: string,
  field: string,
  errorFactory: (message: string) => VqWalletError,
): string {
  const normalized = value.toUpperCase();
  if (!CURRENCY_CODE.test(normalized)) {
    throw errorFactory(`${field} must be an ISO currency code`);
  }
  return normalized;
}

function validateStringList(
  values: readonly string[],
  field: string,
): readonly string[] {
  if (!Array.isArray(values) || values.length === 0) {
    throw invalidConfig(`${field} must be a non-empty array`);
  }
  const normalized = values.map((value) =>
    validateText(value, field, 64, invalidConfig));
  if (normalized.some((value) => !/^[A-Za-z][A-Za-z0-9-]*$/.test(value))) {
    throw invalidConfig(`${field} contains an invalid value`);
  }
  if (new Set(normalized).size !== normalized.length) {
    throw invalidConfig(`${field} must not contain duplicates`);
  }
  return Object.freeze(normalized);
}

function resolveBoolean(
  value: boolean | undefined,
  fallback: boolean,
  field: string,
  errorFactory: (message: string) => VqWalletError,
): boolean {
  if (value !== undefined && typeof value !== "boolean") {
    throw errorFactory(`${field} must be a boolean`);
  }
  return value ?? fallback;
}

function validateCodePolicy(
  values: readonly string[],
  field: string,
  pattern: RegExp,
): readonly string[] {
  if (!Array.isArray(values) || values.length === 0) {
    throw invalidConfig(`${field} must be a non-empty array`);
  }
  const normalized = values.map((value) => String(value).toUpperCase());
  if (normalized.some((value) => !pattern.test(value))) {
    throw invalidConfig(`${field} contains an invalid code`);
  }
  return Object.freeze([...new Set(normalized)]);
}

function validateMerchantEndpoint(value: unknown): string {
  if (typeof value !== "string") {
    throw invalidConfig(
      "merchantValidation.endpoint must be a root-relative path or HTTPS URL",
    );
  }
  if (/^\/(?!\/)/.test(value)) return value;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:") throw new Error("insecure protocol");
    return url.toString();
  } catch {
    throw invalidConfig(
      "merchantValidation.endpoint must be a root-relative path or HTTPS URL",
    );
  }
}

function validateTimeout(
  value: number | undefined,
  fallback: number,
  field: string,
): number {
  const resolved = value ?? fallback;
  if (!Number.isInteger(resolved) || resolved < 100 || resolved > 120_000) {
    throw invalidConfig(`${field} must be an integer between 100 and 120000`);
  }
  return resolved;
}

function rejectUnknownKeys(
  value: unknown,
  allowed: readonly string[],
  field: string,
  errorFactory: (message: string) => VqWalletError = invalidConfig,
): void {
  if (!value || typeof value !== "object") return;
  const unknown = Object.keys(value).filter((key) => !allowed.includes(key));
  if (unknown.length > 0) {
    throw errorFactory(`${field} contains unknown field(s): ${unknown.join(", ")}`);
  }
}

function invalidConfig(message: string): VqWalletError {
  return new VqWalletError("INVALID_CONFIGURATION", message, {
    category: "configuration",
    retryable: false,
  });
}

function invalidPayment(message: string): VqWalletError {
  return new VqWalletError("INVALID_PAYMENT_REQUEST", message, {
    category: "payment",
    retryable: false,
  });
}
