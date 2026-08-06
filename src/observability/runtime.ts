import type {
  ApplePayClock,
  ResolvedVqApplePayConfig,
  VqApplePayEvent,
  VqWalletLogger,
} from "../core/contracts.js";
import { SDK_VERSION } from "../version.js";

export function resolveClock(
  config: ResolvedVqApplePayConfig,
  fallback: Pick<ApplePayClock, "setTimeout" | "clearTimeout">,
): ApplePayClock {
  return config.platform.clock || Object.freeze({
    now: () => new Date(),
    setTimeout: fallback.setTimeout,
    clearTimeout: fallback.clearTimeout,
  });
}

export function emitEvent(
  config: ResolvedVqApplePayConfig,
  clock: ApplePayClock,
  event: Omit<VqApplePayEvent, "timestamp" | "sdkVersion">,
): void {
  const sink = config.observability.events;
  if (!sink) return;
  try {
    sink(Object.freeze({ ...event, sdkVersion: SDK_VERSION, timestamp: clock.now().toISOString() }));
  } catch {
    safeLog(config.observability.logger, "warn", "Apple Pay event sink failed");
  }
}

export function safeLog(
  logger: VqWalletLogger | undefined,
  level: "debug" | "info" | "warn" | "error",
  message: string,
  context?: Readonly<Record<string, unknown>>,
): void {
  try {
    logger?.[level]?.(message, Object.freeze({ sdkVersion: SDK_VERSION, ...context }));
  } catch {
    // Observability must never replace an SDK outcome.
  }
}
