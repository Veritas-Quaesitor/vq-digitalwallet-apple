import { VqWalletError } from "./errors.js";
import type { Money } from "./contracts.js";

const DECIMAL_AMOUNT = /^(?:0|[1-9]\d*)(?:\.(\d{1,2}))?$/;
const SIGNED_DECIMAL_AMOUNT = /^-?(?:0|[1-9]\d*)(?:\.(\d{1,2}))?$/;
const ISO_CURRENCY = /^[A-Z]{3}$/;

export interface MoneyNormalizationPolicy {
  readonly allowZero?: boolean;
  readonly allowNegative?: boolean;
}

export function normalizeMoney(
  money: Money,
  policy: MoneyNormalizationPolicy = {},
): Readonly<Money> {
  if (!money || typeof money !== "object") {
    throw invalidPayment("amount must be an object");
  }

  const pattern = policy.allowNegative ? SIGNED_DECIMAL_AMOUNT : DECIMAL_AMOUNT;
  if (typeof money.value !== "string" || !pattern.test(money.value)) {
    throw invalidPayment(
      "amount.value must be a positive decimal string with at most two fractional digits",
    );
  }

  const numericValue = Number(money.value);
  if (
    !Number.isFinite(numericValue) ||
    (!policy.allowNegative && numericValue < 0) ||
    (!policy.allowZero && numericValue === 0)
  ) {
    throw invalidPayment(
      policy.allowNegative
        ? "amount.value must be a finite decimal"
        : policy.allowZero
          ? "amount.value must not be negative"
          : "amount.value must be greater than zero",
    );
  }

  if (typeof money.currency !== "string") {
    throw invalidPayment("amount.currency must be a three-letter currency code");
  }

  const currency = money.currency.toUpperCase();
  if (!ISO_CURRENCY.test(currency)) {
    throw invalidPayment("amount.currency must be a three-letter currency code");
  }

  const [, fraction = ""] = pattern.exec(money.value) || [];
  const value = numericValue === 0
    ? "0.00"
    : fraction.length === 0
      ? `${money.value}.00`
      : fraction.length === 1
        ? `${money.value}0`
        : money.value;

  return Object.freeze({ value, currency });
}

function invalidPayment(message: string): VqWalletError {
  return new VqWalletError("INVALID_PAYMENT_REQUEST", message, {
    category: "payment",
    retryable: false,
  });
}
