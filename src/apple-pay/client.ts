import {
  missingBrowserCapabilities,
  readBrowserEnvironment,
  type BrowserEnvironment,
  type BrowserPaymentRequest,
  type BrowserPaymentResponse,
} from "../browser/environment.js";
import {
  normalizePaymentRequest,
  resolveConfig,
} from "../core/config.js";
import type {
  ApplePayAvailability,
  ApplePayClock,
  ApplePayClientState,
  ApplePayPaymentRequest,
  ApplePayPaymentResult,
  ApplePayPayOptions,
  ResolvedVqApplePayConfig,
  VqApplePayClient,
  VqApplePayConfig,
} from "../core/contracts.js";
import { VqWalletError, isVqWalletError } from "../core/errors.js";
import { createSdkRequestId } from "../core/ids.js";
import { emitEvent, resolveClock, safeLog } from "../observability/runtime.js";
import { completeMerchantValidation } from "../transport/merchant-validation.js";
import {
  buildAvailabilityRequestConfiguration,
  buildPaymentRequestConfiguration,
} from "./request-builder.js";
import { mapPaymentResponse } from "./response-mapper.js";

type AbortReason = "caller" | "timeout" | "destroy";

interface ActivePayment {
  readonly sdkRequestId: string;
  readonly controller: AbortController;
  readonly failure: Promise<never>;
  readonly fail: (error: VqWalletError) => void;
  readonly done: Promise<void>;
  readonly finish: () => void;
  request: BrowserPaymentRequest | null;
  timeoutId: ReturnType<typeof setTimeout> | null;
  abortReason: AbortReason | null;
  callerSignal?: AbortSignal;
  callerAbort?: () => void;
  merchantListener?: (event: unknown) => void;
  settled: boolean;
}

export class VqApplePayClientImpl implements VqApplePayClient {
  private readonly config: ResolvedVqApplePayConfig;
  private state: ApplePayClientState = "created";
  private availability: ApplePayAvailability | null = null;
  private availabilityPromise: Promise<ApplePayAvailability> | null = null;
  private activePayment: ActivePayment | null = null;

  constructor(config: VqApplePayConfig) {
    this.config = resolveConfig(config);
  }

  checkAvailability(): Promise<ApplePayAvailability> {
    if (this.state === "destroyed") {
      return Promise.resolve(
        Object.freeze({ status: "unsupported", missing: Object.freeze(["active client"]) }),
      );
    }
    if (this.availability) return Promise.resolve(this.availability);
    if (this.availabilityPromise) return this.availabilityPromise;

    if (this.state !== "paying") this.state = "checking";
    this.availabilityPromise = this.performAvailabilityCheck().then((result) => {
      this.availability = result;
      this.availabilityPromise = null;
      if (this.state !== "paying" && this.state !== "destroyed") {
        this.state = result.status === "available" ? "ready" : "unavailable";
      }
      const environment = readBrowserEnvironment();
      const clock = resolveClock(this.config, environment);
      emitEvent(this.config, clock, {
        type: "availability.checked",
        status: result.status,
      });
      return result;
    });
    return this.availabilityPromise;
  }

  async pay(
    requestInput: ApplePayPaymentRequest,
    options: ApplePayPayOptions = {},
  ): Promise<ApplePayPaymentResult> {
    if (this.state === "destroyed") {
      throw lifecycleError("CLIENT_DESTROYED", "The Apple Pay client is destroyed");
    }
    if (this.activePayment) {
      throw lifecycleError(
        "PAYMENT_IN_PROGRESS",
        "Another Apple Pay payment is already in progress",
      );
    }

    const request = normalizePaymentRequest(requestInput, this.config);
    const environment = readBrowserEnvironment();
    const missing = missingBrowserCapabilities(environment, {
      paymentRequest: !this.config.platform.paymentRequestFactory,
      fetch: !this.config.merchantValidation.validator &&
        !this.config.merchantValidation.fetch,
      secureRandom: !this.config.platform.requestIdFactory,
    });
    if (missing.length > 0) {
      throw new VqWalletError(
        "UNSUPPORTED_ENVIRONMENT",
        `Apple Pay requires: ${missing.join(", ")}`,
        { category: "environment", retryable: false },
      );
    }

    const clock = resolveClock(this.config, environment);
    const sdkRequestId = this.createRequestId(environment);
    if (options.signal?.aborted) {
      throw new VqWalletError("PAYMENT_CANCELLED", "Payment was cancelled", {
        category: "payment",
        retryable: true,
        sdkRequestId,
      });
    }
    const active = this.createActivePayment(environment, sdkRequestId);
    this.activePayment = active;
    this.state = "paying";
    emitEvent(this.config, clock, {
      type: "payment.started",
      sdkRequestId,
      merchantTransactionId: request.merchantTransactionId,
    });
    let response: BrowserPaymentResponse | null = null;
    let responseCompletionAttempted = false;

    try {
      const configuration = buildPaymentRequestConfiguration(
        this.config,
        request,
        sdkRequestId,
      );
      active.request = this.createPaymentRequest(environment, configuration);

      active.merchantListener = (event: unknown): void => {
        try {
          void completeMerchantValidation(
            event,
            this.config,
            sdkRequestId,
            environment,
            active.controller.signal,
            clock,
          ).catch((cause) => active.fail(this.asPaymentError(cause, active)));
        } catch (cause) {
          active.fail(this.asPaymentError(cause, active));
        }
      };
      active.request.addEventListener(
        "merchantvalidation",
        active.merchantListener,
      );

      if (options.signal) {
        active.callerSignal = options.signal;
        active.callerAbort = (): void => this.cancelActive(active, "caller");
        options.signal.addEventListener("abort", active.callerAbort, { once: true });
      }

      active.timeoutId = clock.setTimeout(
        () => this.cancelActive(active, "timeout"),
        this.config.timeouts.payment,
      );

      response = await Promise.race([active.request.show(), active.failure]);
      const result = mapPaymentResponse(
        response,
        request,
        sdkRequestId,
        environment.btoa!,
      );
      responseCompletionAttempted = true;
      await response.complete("success");
      emitEvent(this.config, clock, {
        type: "payment.succeeded",
        sdkRequestId,
        merchantTransactionId: request.merchantTransactionId,
      });
      return result;
    } catch (cause) {
      if (response && !responseCompletionAttempted) {
        responseCompletionAttempted = true;
        try {
          await response.complete("fail");
        } catch {
          // Payment failure remains authoritative over sheet completion failure.
        }
      }
      const error = this.asPaymentError(cause, active);
      emitEvent(this.config, clock, {
        type: "payment.failed",
        sdkRequestId,
        merchantTransactionId: request.merchantTransactionId,
        errorCode: error.code,
      });
      safeLog(this.config.observability.logger, "error", "Apple Pay payment failed", {
        errorCode: error.code,
        sdkRequestId,
        merchantTransactionId: request.merchantTransactionId,
      });
      throw error;
    } finally {
      this.cleanupActive(active, clock);
    }
  }

  async abort(): Promise<void> {
    const active = this.activePayment;
    if (!active) return;
    this.cancelActive(active, "caller");
    await active.done;
  }

  async destroy(): Promise<void> {
    if (this.state === "destroyed") return;
    this.state = "destroyed";
    const active = this.activePayment;
    if (active) {
      this.cancelActive(active, "destroy");
      await active.done;
    }
    this.availability = null;
    this.availabilityPromise = null;
    const environment = readBrowserEnvironment();
    emitEvent(this.config, resolveClock(this.config, environment), {
      type: "client.destroyed",
    });
  }

  private async performAvailabilityCheck(): Promise<ApplePayAvailability> {
    try {
      if (this.config.platform.loader) {
        await this.config.platform.loader.load();
      }
      // Apple Pay JS can install or replace the browser's PaymentRequest
      // implementation. Read the environment only after the loader settles so
      // the capability check uses Apple's current implementation, as v1 did.
      const environment = readBrowserEnvironment();
      const missing = missingBrowserCapabilities(environment, {
        paymentRequest: !this.config.platform.paymentRequestFactory,
        fetch: false,
        secureRandom: false,
      });
      if (missing.length > 0) {
        return Object.freeze({ status: "unsupported", missing });
      }
      const configuration = buildAvailabilityRequestConfiguration(this.config);
      const request = this.createPaymentRequest(environment, configuration);
      const capability = await request.canMakePayment();
      return capability
        ? Object.freeze({
            status: "available" as const,
            ...(typeof capability === "object"
              ? { capabilities: Object.freeze({ ...capability }) }
              : {}),
          })
        : Object.freeze({
            status: "unavailable" as const,
            reason: "cannotMakePayments" as const,
          });
    } catch {
      return Object.freeze({
        status: "unavailable",
        reason: "capabilityCheckFailed",
      });
    }
  }

  private createActivePayment(
    environment: BrowserEnvironment,
    sdkRequestId: string,
  ): ActivePayment {
    let rejectFailure!: (error: VqWalletError) => void;
    let resolveDone!: () => void;
    const failure = new Promise<never>((_, reject) => {
      rejectFailure = reject;
    });
    const done = new Promise<void>((resolve) => {
      resolveDone = resolve;
    });
    const Controller = environment.AbortController!;

    return {
      sdkRequestId,
      controller: new Controller(),
      failure,
      fail: rejectFailure,
      done,
      finish: resolveDone,
      request: null,
      timeoutId: null,
      abortReason: null,
      settled: false,
    };
  }

  private cancelActive(active: ActivePayment, reason: AbortReason): void {
    if (active.settled || active.abortReason) return;
    active.abortReason = reason;
    active.controller.abort();
    try {
      void active.request?.abort?.();
    } catch {
      // The typed cancellation outcome remains authoritative.
    }
    active.fail(this.cancellationError(active));
  }

  private cleanupActive(active: ActivePayment, clock: ApplePayClock): void {
    if (active.settled) return;
    active.settled = true;
    active.controller.abort();
    if (active.timeoutId !== null) clock.clearTimeout(active.timeoutId);
    if (active.callerSignal && active.callerAbort) {
      active.callerSignal.removeEventListener("abort", active.callerAbort);
    }
    if (active.request && active.merchantListener) {
      active.request.removeEventListener?.(
        "merchantvalidation",
        active.merchantListener,
      );
    }
    active.request = null;
    active.timeoutId = null;
    if (this.activePayment === active) this.activePayment = null;
    if (this.state !== "destroyed") {
      this.state = this.availability?.status === "available" ? "ready" : "created";
    }
    active.finish();
  }

  private createRequestId(environment: BrowserEnvironment): string {
    let value: string;
    try {
      value = this.config.platform.requestIdFactory
        ? this.config.platform.requestIdFactory()
        : createSdkRequestId(environment.crypto);
    } catch (cause) {
      throw new VqWalletError(
        "INVALID_CONFIGURATION",
        "platform.requestIdFactory failed",
        { category: "configuration", retryable: false, cause },
      );
    }
    if (
      typeof value !== "string" ||
      value.trim().length === 0 ||
      value.trim() !== value ||
      /[\r\n\t]/.test(value) ||
      value.length > 128
    ) {
      throw new VqWalletError(
        "INVALID_CONFIGURATION",
        "platform.requestIdFactory returned an invalid request ID",
        { category: "configuration", retryable: false },
      );
    }
    return value;
  }

  private createPaymentRequest(
    environment: BrowserEnvironment,
    configuration: ReturnType<typeof buildPaymentRequestConfiguration>,
  ): BrowserPaymentRequest {
    if (this.config.platform.paymentRequestFactory) {
      return this.config.platform.paymentRequestFactory(
        configuration.methodData,
        configuration.details,
        configuration.options,
      ) as BrowserPaymentRequest;
    }
    const PaymentRequest = environment.PaymentRequest!;
    return new PaymentRequest(
      configuration.methodData,
      configuration.details,
      configuration.options,
    );
  }

  private asPaymentError(cause: unknown, active: ActivePayment): VqWalletError {
    if (active.abortReason) return this.cancellationError(active);
    if (isVqWalletError(cause)) {
      if (cause.sdkRequestId) return cause;
      return new VqWalletError(cause.code, cause.message, {
        category: cause.category,
        retryable: cause.retryable,
        sdkRequestId: active.sdkRequestId,
        cause: cause.cause,
      });
    }
    if ((cause as { name?: string } | null)?.name === "AbortError") {
      return new VqWalletError("PAYMENT_CANCELLED", "Payment was cancelled", {
        category: "payment",
        retryable: true,
        sdkRequestId: active.sdkRequestId,
        cause,
      });
    }
    return new VqWalletError("PAYMENT_FAILED", "Apple Pay payment failed", {
      category: "payment",
      retryable: true,
      sdkRequestId: active.sdkRequestId,
      cause,
    });
  }

  private cancellationError(active: ActivePayment): VqWalletError {
    const code = active.abortReason === "timeout"
      ? "PAYMENT_TIMED_OUT"
      : active.abortReason === "destroy"
        ? "CLIENT_DESTROYED"
        : "PAYMENT_CANCELLED";
    const message = code === "PAYMENT_TIMED_OUT"
      ? "Apple Pay payment timed out"
      : code === "CLIENT_DESTROYED"
        ? "The Apple Pay client was destroyed"
        : "Payment was cancelled";
    return new VqWalletError(code, message, {
      category: code === "CLIENT_DESTROYED" ? "lifecycle" : "payment",
      retryable: code !== "CLIENT_DESTROYED",
      sdkRequestId: active.sdkRequestId,
    });
  }
}

function lifecycleError(
  code: "PAYMENT_IN_PROGRESS" | "CLIENT_DESTROYED",
  message: string,
): VqWalletError {
  return new VqWalletError(code, message, {
    category: "lifecycle",
    retryable: code === "PAYMENT_IN_PROGRESS",
  });
}

export function createVqApplePay(config: VqApplePayConfig): VqApplePayClient {
  return new VqApplePayClientImpl(config);
}
