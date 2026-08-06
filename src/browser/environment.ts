export interface V2PaymentResponse {
  readonly details: unknown;
  readonly payerName?: string | null;
  readonly payerEmail?: string | null;
  readonly payerPhone?: string | null;
  readonly shippingAddress?: unknown;
  complete(result: "success" | "fail" | "unknown"): Promise<void>;
}

export interface V2PaymentRequest {
  canMakePayment(): Promise<boolean | Record<string, unknown>>;
  show(): Promise<V2PaymentResponse>;
  abort?(): Promise<void> | void;
  addEventListener(type: string, listener: (event: unknown) => void): void;
  removeEventListener?(type: string, listener: (event: unknown) => void): void;
}

export interface V2PaymentRequestConstructor {
  new(
    methodData: readonly unknown[],
    details: Readonly<Record<string, unknown>>,
    options?: Readonly<Record<string, unknown>>,
  ): V2PaymentRequest;
}

export interface V2Environment {
  readonly PaymentRequest?: V2PaymentRequestConstructor;
  readonly AbortController?: typeof AbortController;
  readonly fetch?: typeof fetch;
  readonly crypto?: Pick<Crypto, "randomUUID" | "getRandomValues">;
  readonly URL?: typeof URL;
  readonly btoa?: (data: string) => string;
  readonly location?: Pick<Location, "hostname">;
  readonly setTimeout: typeof setTimeout;
  readonly clearTimeout: typeof clearTimeout;
}

export function readV2Environment(): V2Environment {
  const scope = globalThis as typeof globalThis & {
    PaymentRequest?: V2PaymentRequestConstructor;
    location?: Location;
  };

  return {
    PaymentRequest: scope.PaymentRequest,
    AbortController: scope.AbortController,
    fetch: typeof scope.fetch === "function" ? scope.fetch.bind(scope) : undefined,
    crypto: scope.crypto,
    URL: scope.URL,
    btoa: typeof scope.btoa === "function" ? scope.btoa.bind(scope) : undefined,
    location: scope.location,
    setTimeout: scope.setTimeout.bind(scope),
    clearTimeout: scope.clearTimeout.bind(scope),
  };
}

export interface V2CapabilityRequirements {
  readonly paymentRequest?: boolean;
  readonly fetch?: boolean;
  readonly secureRandom?: boolean;
}

export function missingV2Capabilities(
  environment: V2Environment,
  requirements: V2CapabilityRequirements = {},
): readonly string[] {
  const missing: string[] = [];
  if (requirements.paymentRequest !== false && !environment.PaymentRequest) {
    missing.push("PaymentRequest API");
  }
  if (!environment.AbortController) missing.push("AbortController");
  if (requirements.fetch !== false && !environment.fetch) missing.push("fetch");
  if (
    requirements.secureRandom !== false &&
    !environment.crypto?.randomUUID &&
    !environment.crypto?.getRandomValues
  ) {
    missing.push("secure random source");
  }
  if (!environment.URL) missing.push("URL");
  if (!environment.btoa) missing.push("Base64 encoder");
  return Object.freeze(missing);
}
