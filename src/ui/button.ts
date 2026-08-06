export type ApplePayButtonStyle = "black" | "white" | "white-outline";
export type ApplePayButtonType =
  | "plain"
  | "buy"
  | "pay"
  | "order"
  | "donate"
  | "subscribe"
  | "checkout"
  | "book"
  | "add-money"
  | "contribute"
  | "reload"
  | "rent"
  | "support"
  | "tip"
  | "top-up";

export interface ApplePayButtonOptions {
  readonly buttonStyle?: ApplePayButtonStyle;
  readonly buttonType?: ApplePayButtonType;
  readonly locale?: string;
  readonly disabled?: boolean;
  readonly cspNonce?: string;
  readonly onClick: (event: Event) => void | Promise<void>;
  readonly onError?: (error: unknown) => void;
}

export interface ApplePayButtonHandle {
  readonly element: HTMLElement;
  update(options: Partial<ApplePayButtonOptions>): void;
  unmount(): void;
}

interface ResolvedButtonOptions {
  buttonStyle: ApplePayButtonStyle;
  buttonType: ApplePayButtonType;
  locale: string;
  disabled: boolean;
  cspNonce: string;
  onClick: (event: Event) => void | Promise<void>;
  onError?: (error: unknown) => void;
}

const BUTTON_STYLES = new Set<ApplePayButtonStyle>([
  "black",
  "white",
  "white-outline",
]);
const BUTTON_TYPES = new Set<ApplePayButtonType>([
  "plain",
  "buy",
  "pay",
  "order",
  "donate",
  "subscribe",
  "checkout",
  "book",
  "add-money",
  "contribute",
  "reload",
  "rent",
  "support",
  "tip",
  "top-up",
]);

export function mountApplePayButton(
  container: string | HTMLElement,
  options: ApplePayButtonOptions,
): ApplePayButtonHandle {
  const browserDocument = resolveDocument(container);
  const containerElement = typeof container === "string"
    ? browserDocument.getElementById(container)
    : container;
  if (!containerElement?.appendChild) {
    throw new TypeError("Apple Pay button container is invalid or missing");
  }

  let current = resolveOptions(options);
  let mounted = true;
  const element = browserDocument.createElement("apple-pay-button") as HTMLElement;
  applyPresentation(element, current);

  const click = (event: Event): void => {
    event.preventDefault();
    event.stopPropagation();
    if (!mounted || current.disabled) return;
    try {
      Promise.resolve(current.onClick(event)).catch((error) => {
        try {
          current.onError?.(error);
        } catch {
          // Optional UI error observers cannot escape the click boundary.
        }
      });
    } catch (error) {
      try {
        current.onError?.(error);
      } catch {
        // Optional UI error observers cannot escape the click boundary.
      }
    }
  };

  element.addEventListener("click", click);
  containerElement.appendChild(element);

  return Object.freeze({
    element,
    update(next: Partial<ApplePayButtonOptions>): void {
      if (!mounted) throw new Error("Apple Pay button is unmounted");
      current = resolveOptions({ ...current, ...next });
      applyPresentation(element, current);
    },
    unmount(): void {
      if (!mounted) return;
      mounted = false;
      element.removeEventListener("click", click);
      element.remove();
    },
  });
}

function resolveDocument(container: string | HTMLElement): Document {
  if (typeof container !== "string" && container?.ownerDocument) {
    return container.ownerDocument;
  }
  const browserDocument = globalThis.document;
  if (!browserDocument) {
    throw new TypeError("Apple Pay button mounting requires a browser document");
  }
  return browserDocument;
}

function resolveOptions(options: ApplePayButtonOptions): ResolvedButtonOptions {
  if (!options || typeof options.onClick !== "function") {
    throw new TypeError("Apple Pay button onClick must be a function");
  }
  if (options.buttonStyle && !BUTTON_STYLES.has(options.buttonStyle)) {
    throw new TypeError("Apple Pay button style is invalid");
  }
  if (options.buttonType && !BUTTON_TYPES.has(options.buttonType)) {
    throw new TypeError("Apple Pay button type is invalid");
  }
  if (options.onError !== undefined && typeof options.onError !== "function") {
    throw new TypeError("Apple Pay button onError must be a function");
  }
  const locale = options.locale || "en-ZA";
  if (!/^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/.test(locale)) {
    throw new TypeError("Apple Pay button locale is invalid");
  }
  const cspNonce = options.cspNonce || "";
  if (cspNonce.length > 256 || !/^[A-Za-z0-9+/_=-]*$/.test(cspNonce)) {
    throw new TypeError("Apple Pay button CSP nonce is invalid");
  }
  return {
    buttonStyle: options.buttonStyle || "black",
    buttonType: options.buttonType || "buy",
    locale,
    disabled: options.disabled === true,
    cspNonce,
    onClick: options.onClick,
    ...(options.onError ? { onError: options.onError } : {}),
  };
}

function applyPresentation(
  element: HTMLElement,
  options: ResolvedButtonOptions,
): void {
  element.setAttribute("buttonstyle", options.buttonStyle);
  element.setAttribute("type", options.buttonType);
  element.setAttribute("locale", options.locale);
  element.setAttribute("aria-disabled", String(options.disabled));
  if (options.cspNonce) element.setAttribute("nonce", options.cspNonce);
  else element.removeAttribute("nonce");
  element.style.display = "inline-block";
  element.style.cursor = options.disabled ? "not-allowed" : "pointer";
}
