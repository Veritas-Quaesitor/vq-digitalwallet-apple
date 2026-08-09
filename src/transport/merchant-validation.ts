import type { BrowserEnvironment } from "../browser/environment.js";
import type {
  ApplePayClock,
  MerchantValidationContext,
  MerchantValidationHeaderProvider,
  MerchantValidator,
  ResolvedVqApplePayConfig,
} from "../core/contracts.js";
import { VqWalletError } from "../core/errors.js";

interface MerchantValidationEventLike {
  readonly isTrusted?: boolean;
  readonly validationURL?: unknown;
  complete?(result: Promise<unknown>): void;
}

export interface FetchMerchantValidatorOptions {
  readonly endpoint: string;
  readonly fetch: typeof fetch;
  readonly headers?: MerchantValidationHeaderProvider;
  readonly credentials?: RequestCredentials;
}

export class FetchMerchantValidator implements MerchantValidator {
  constructor(private readonly options: FetchMerchantValidatorOptions) {}

  async validate(
    context: MerchantValidationContext,
    options: Readonly<{ signal: AbortSignal }>,
  ): Promise<unknown> {
    const headers = await resolveHeaders(this.options.headers, context);
    const response = await this.options.fetch(this.options.endpoint, {
      method: "POST",
      headers,
      body: JSON.stringify(context),
      signal: options.signal,
      credentials: this.options.credentials || "same-origin",
      referrerPolicy: "strict-origin-when-cross-origin",
    });

    if (!response.ok) {
      throw new Error("Merchant validation endpoint rejected the request");
    }
    const merchantSession = await response.json();
    if (!merchantSession || typeof merchantSession !== "object") {
      throw new Error("Merchant validation endpoint returned an invalid session");
    }
    return merchantSession;
  }
}

export function createConfiguredMerchantValidator(
  config: ResolvedVqApplePayConfig,
  environment: BrowserEnvironment,
): MerchantValidator {
  if (config.merchantValidation.validator) {
    return config.merchantValidation.validator;
  }
  const fetchImplementation = config.merchantValidation.fetch || environment.fetch;
  if (!config.merchantValidation.endpoint || !fetchImplementation) {
    throw new VqWalletError(
      "MERCHANT_VALIDATION_FAILED",
      "Merchant validation transport is unavailable",
      { category: "merchantValidation", retryable: true },
    );
  }
  return new FetchMerchantValidator({
    endpoint: config.merchantValidation.endpoint,
    fetch: fetchImplementation,
    headers: config.merchantValidation.headers,
    credentials: config.merchantValidation.credentials,
  });
}

export function completeMerchantValidation(
  eventValue: unknown,
  config: ResolvedVqApplePayConfig,
  sdkRequestId: string,
  environment: BrowserEnvironment,
  paymentSignal: AbortSignal,
  clock: ApplePayClock,
): Promise<void> {
  const event = eventValue as MerchantValidationEventLike | null;
  if (!event || typeof event.complete !== "function") {
    throw validationError("Invalid merchant validation event", sdkRequestId);
  }

  let validation: Promise<unknown>;
  try {
    if (event.isTrusted === false) {
      throw validationError(
        "Untrusted merchant validation event",
        sdkRequestId,
      );
    }
    if (typeof event.validationURL !== "string") {
      throw validationError("Invalid Apple validation URL", sdkRequestId);
    }

    const context = buildValidationContext(
      event.validationURL,
      config,
      sdkRequestId,
      environment,
    );
    const validator = createConfiguredMerchantValidator(config, environment);
    validation = runValidatorWithPolicy(
      validator,
      context,
      paymentSignal,
      config.timeouts.merchantValidation,
      clock,
      environment.AbortController!,
    );
  } catch (cause) {
    validation = Promise.reject(asValidationError(cause, sdkRequestId));
  }

  const completion = validation.then(() => undefined);
  try {
    event.complete(validation);
  } catch (cause) {
    void completion.catch(() => undefined);
    throw validationError(
      "Merchant validation event completion failed",
      sdkRequestId,
      cause,
    );
  }
  return completion;
}

function buildValidationContext(
  validationURL: string,
  config: ResolvedVqApplePayConfig,
  sdkRequestId: string,
  environment: BrowserEnvironment,
): MerchantValidationContext {
  if (!environment.URL || !environment.location) {
    throw validationError(
      "Merchant validation requires URL and location capabilities",
      sdkRequestId,
    );
  }

  let url: URL;
  try {
    url = new environment.URL(validationURL);
  } catch (cause) {
    throw validationError("Invalid Apple validation URL", sdkRequestId, cause);
  }

  const appleHost = /^(?:apple-pay-gateway|cn-apple-pay-gateway)(?:-[a-z0-9]+)*\.apple\.com$/i;
  if (url.protocol !== "https:" || !appleHost.test(url.hostname)) {
    throw validationError("Apple validation URL is not allowed", sdkRequestId);
  }

  return Object.freeze({
    validationURL: url.toString(),
    merchantIdentifier: config.merchant.identifier,
    displayName: config.merchant.displayName,
    domainName: environment.location.hostname,
    initiative: "web" as const,
    initiativeContext: environment.location.hostname,
    sdkRequestId,
  });
}

async function runValidatorWithPolicy(
  validator: MerchantValidator,
  context: MerchantValidationContext,
  paymentSignal: AbortSignal,
  timeout: number,
  clock: ApplePayClock,
  AbortControllerImplementation: typeof AbortController,
): Promise<unknown> {
  const controller = new AbortControllerImplementation();
  let rejectCancellation!: (cause: VqWalletError) => void;
  const cancellation = new Promise<never>((_, reject) => {
    rejectCancellation = reject;
  });
  const abort = (): void => {
    controller.abort();
    rejectCancellation(validationError("Merchant validation was cancelled", context.sdkRequestId));
  };
  paymentSignal.addEventListener("abort", abort, { once: true });
  if (paymentSignal.aborted) abort();
  const timeoutId = clock.setTimeout(() => {
    controller.abort();
    rejectCancellation(validationError("Merchant validation timed out", context.sdkRequestId));
  }, timeout);

  try {
    const validation = Promise.resolve().then(() =>
      validator.validate(context, Object.freeze({ signal: controller.signal })));
    return await Promise.race([validation, cancellation]);
  } catch (cause) {
    throw asValidationError(cause, context.sdkRequestId);
  } finally {
    clock.clearTimeout(timeoutId);
    paymentSignal.removeEventListener("abort", abort);
  }
}

async function resolveHeaders(
  provider: MerchantValidationHeaderProvider | undefined,
  context: MerchantValidationContext,
): Promise<Readonly<Record<string, string>>> {
  const supplied = provider ? await provider(context) : {};
  if (!supplied || typeof supplied !== "object" || Array.isArray(supplied)) {
    throw new Error("Merchant validation headers must be an object");
  }
  const headers: Record<string, string> = Object.create(null);
  for (const [name, value] of Object.entries(supplied)) {
    if (!/^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/.test(name)) {
      throw new Error("Merchant validation header name is invalid");
    }
    if (name.toLowerCase() === "content-type") {
      throw new Error("Content-Type is protected by the SDK");
    }
    if (typeof value !== "string" || /[\r\n]/.test(value)) {
      throw new Error("Merchant validation header values must be strings");
    }
    headers[name] = value;
  }
  headers["Content-Type"] = "application/json";
  return Object.freeze(headers);
}

function asValidationError(cause: unknown, sdkRequestId: string): VqWalletError {
  return cause instanceof VqWalletError
    ? cause
    : validationError("Merchant validation failed", sdkRequestId, cause);
}

function validationError(
  message: string,
  sdkRequestId: string,
  cause?: unknown,
): VqWalletError {
  return new VqWalletError("MERCHANT_VALIDATION_FAILED", message, {
    category: "merchantValidation",
    retryable: true,
    sdkRequestId,
    cause,
  });
}
