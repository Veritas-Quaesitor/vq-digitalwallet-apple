import type { BrowserPaymentResponse } from "../browser/environment.js";
import type {
  ApplePayPaymentResult,
  NormalizedApplePayPaymentRequest,
} from "../core/contracts.js";
import { VqWalletError } from "../core/errors.js";

export function mapPaymentResponse(
  response: BrowserPaymentResponse,
  request: NormalizedApplePayPaymentRequest,
  sdkRequestId: string,
  encodeBase64: (data: string) => string,
): ApplePayPaymentResult {
  const details = response?.details;
  if (details === undefined || details === null) {
    throw paymentEncodingError("Apple Pay returned no payment details", sdkRequestId);
  }

  let token: string;
  try {
    const serializedDetails = JSON.stringify(details);
    if (typeof serializedDetails !== "string") {
      throw new TypeError("payment details are not JSON serializable");
    }
    // Preserve the original SDK wire contract used by downstream payment flows:
    // Base64(JSON.stringify(paymentResponse.details)).
    token = encodeBase64(serializedDetails);
  } catch (cause) {
    throw paymentEncodingError("Failed to encode Apple Pay payment details", sdkRequestId, cause);
  }

  const payer = compactRecord({
    name: response.payerName,
    email: response.payerEmail,
    phone: response.payerPhone,
  });
  const shippingAddress = asRecord(response.shippingAddress);

  return Object.freeze({
    walletType: "applePay" as const,
    success: true as const,
    token,
    transactionId: sdkRequestId,
    message: "Apple Pay token generated successfully",
    paymentDataEncoding: "base64-json" as const,
    merchantTransactionId: request.merchantTransactionId,
    sdkRequestId,
    ...(payer ? { payer } : {}),
    ...(shippingAddress ? { shippingAddress } : {}),
  });
}

function paymentEncodingError(
  message: string,
  sdkRequestId: string,
  cause?: unknown,
): VqWalletError {
  return new VqWalletError("PAYMENT_FAILED", message, {
    category: "payment",
    retryable: false,
    sdkRequestId,
    ...(cause === undefined ? {} : { cause }),
  });
}

function compactRecord(
  input: Record<string, unknown>,
): Readonly<Record<string, unknown>> | undefined {
  const entries = Object.entries(input).filter(([, value]) => value != null);
  return entries.length > 0 ? Object.freeze(Object.fromEntries(entries)) : undefined;
}

function asRecord(value: unknown): Readonly<Record<string, unknown>> | undefined {
  return value && typeof value === "object"
    ? Object.freeze({ ...(value as Record<string, unknown>) })
    : undefined;
}
