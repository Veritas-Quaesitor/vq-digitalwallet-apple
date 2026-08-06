import type {
  VqWalletErrorCategory,
  VqWalletErrorCode,
} from "./contracts.js";
import { SDK_VERSION } from "../version.js";

export interface VqWalletErrorOptions {
  readonly category: VqWalletErrorCategory;
  readonly retryable: boolean;
  readonly sdkRequestId?: string;
  readonly cause?: unknown;
}

export class VqWalletError extends Error {
  readonly sdkVersion = SDK_VERSION;
  readonly code: VqWalletErrorCode;
  readonly category: VqWalletErrorCategory;
  readonly retryable: boolean;
  readonly sdkRequestId?: string;
  readonly cause?: unknown;

  constructor(
    code: VqWalletErrorCode,
    message: string,
    options: VqWalletErrorOptions,
  ) {
    super(message);
    this.name = "VqWalletError";
    this.code = code;
    this.category = options.category;
    this.retryable = options.retryable;
    this.sdkRequestId = options.sdkRequestId;
    this.cause = options.cause;
  }

  toJSON(): Readonly<Record<string, unknown>> {
    return {
      name: this.name,
      sdkVersion: this.sdkVersion,
      code: this.code,
      category: this.category,
      message: this.message,
      retryable: this.retryable,
      ...(this.sdkRequestId ? { sdkRequestId: this.sdkRequestId } : {}),
    };
  }
}

export function isVqWalletError(error: unknown): error is VqWalletError {
  return error instanceof VqWalletError;
}
