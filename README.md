# VQ Apple Pay Web SDK

A secure, configurable browser SDK for Apple Pay on the web. Merchants load one browser script from GitHub Pages or their own trusted hosting; the repository keeps modular TypeScript source and focused tests behind that file.

## Merchant installation

GitHub Pages distribution:

```html
<script src="https://veritas-quaesitor.github.io/vq-digitalwallet-apple/vq-apple-pay.js"></script>
```

Self-hosted distribution:

```html
<script src="/assets/vq-apple-pay.js"></script>
```

For self-hosting, copy the release's `docs/vq-apple-pay.js` artifact unchanged to a trusted application or CDN path. Both options expose the same `window.VqApplePay` API and neither requires npm at runtime.

The script exposes `window.VqApplePay` and loads Apple's pinned Apple Pay JS SDK when availability is checked.

Review the [browser integration demo](https://veritas-quaesitor.github.io/vq-digitalwallet-apple/demo.html) for the supported button styles, prerequisites, and merchant-validation flow.
For complete generated signatures and configuration types, use the [API reference](https://veritas-quaesitor.github.io/vq-digitalwallet-apple/api/).

## Quick start

```html
<div id="apple-pay-button"></div>
<script src="https://veritas-quaesitor.github.io/vq-digitalwallet-apple/vq-apple-pay.js"></script>
<script>
  const applePay = VqApplePay.createVqApplePay({
    merchant: {
      identifier: "merchant.com.example",
      displayName: "Example Store"
    },
    defaults: {
      countryCode: "ZA",
      currency: "ZAR"
    },
    merchantValidation: {
      endpoint: "https://merchant.example/apple-pay/validate"
    }
  });

  applePay.checkAvailability().then((availability) => {
    if (availability.status !== "available") return;

    VqApplePay.mountApplePayButton("apple-pay-button", {
      buttonStyle: "black",
      buttonType: "buy",
      onClick: async () => {
        try {
          const result = await applePay.pay({
            merchantTransactionId: "ORDER-12345",
            amount: { value: "199.99", currency: "ZAR" }
          });
          await sendPaymentToBackend({ token: result.token });
        } catch (error) {
          console.error(error.code, error.sdkRequestId);
        }
      }
    });
  });
</script>
```

The payment Promise preserves the original proven gateway contract: `token` is `Base64(JSON.stringify(paymentResponse.details))`. The result also includes `merchantTransactionId`, `sdkRequestId`, `transactionId` (the original SDK request-ID alias), `success`, and `message`. The SDK returns the token once and does not retain or log the raw or encoded payload.

## Configuration

| Option | Required | Purpose |
|---|---:|---|
| `merchant.identifier` | Yes | Apple merchant identifier |
| `merchant.displayName` | Yes | Merchant name shown in the sheet |
| `merchantValidation.endpoint` or `.validator` | Yes | Server-side merchant validation boundary |
| `defaults.countryCode` / `.currency` | No | Defaults to `ZA` / `ZAR` |
| `defaults.supportedNetworks` | No | Defaults to Mastercard and Visa |
| `policies.allowedCountries` / `.allowedCurrencies` | No | Per-payment allowlists |
| `paymentRequest` | No | Contact, shipping, and protected request extensions |
| `timeouts` | No | Payment and merchant-validation timeouts |
| `observability` | No | Redacted logger and identifier-only events |
| `applePaySdk.timeoutMs` / `.cspNonce` | No | Browser loader timeout and CSP nonce |
| `platform` | No | Advanced loader, clock, ID, and Payment Request adapters |

## Public API

- `VqApplePay.createVqApplePay(config)` creates an immutable client.
- `client.checkAvailability()` returns `available`, `unavailable`, or `unsupported`.
- `client.pay(request, { signal? })` performs one payment and returns the Base64 JSON token plus safe identifiers.
- `client.abort()` cancels the active payment.
- `client.destroy()` permanently cleans up the client.
- `VqApplePay.mountApplePayButton(container, options)` mounts an optional Apple Pay button.
- `VqApplePay.VqWalletError` provides semantic `code`, `category`, `retryable`, and safe request identifiers.
- `VqApplePay.isVqWalletError(error)` identifies SDK errors safely.
- `VqApplePay.FetchMerchantValidator` provides the built-in endpoint-based merchant-validation adapter.
- `VqApplePay.SDK_VERSION` exposes the running SDK version.

Only one payment may run per client. Backend authorization, idempotency, token decryption, capture, settlement, certificates, and Apple domain verification remain merchant responsibilities.

## Framework integration

Load the GitHub-hosted or self-hosted SDK before the framework application bundle. React, Vue, and Angular all use the same browser global; there is no npm package to install.

```html
<script src="https://veritas-quaesitor.github.io/vq-digitalwallet-apple/vq-apple-pay.js"></script>
```

The examples receive `config` and `payment` from the application. A minimal configuration and payment shape is:

```javascript
const config = {
  merchant: {
    identifier: "merchant.com.example",
    displayName: "Example Store"
  },
  merchantValidation: {
    endpoint: "https://merchant.example/apple-pay/validate"
  }
};

const payment = {
  merchantTransactionId: "ORDER-12345",
  amount: { value: "199.99", currency: "ZAR" }
};
```

### React

```jsx
import { useEffect, useRef } from "react";

export function ApplePayButton({ config, payment, onToken, onError }) {
  const container = useRef(null);

  useEffect(() => {
    const client = window.VqApplePay.createVqApplePay(config);
    let button;
    let disposed = false;

    client.checkAvailability().then((availability) => {
      if (disposed || availability.status !== "available") return;
      button = window.VqApplePay.mountApplePayButton(container.current, {
        buttonType: "buy",
        onClick: async () => {
          const result = await client.pay(payment);
          onToken(result.token, result);
        },
        onError
      });
    }).catch(onError);

    return () => {
      disposed = true;
      button?.unmount();
      void client.destroy();
    };
  }, [config, payment, onToken, onError]);

  return <div ref={container} />;
}
```

Keep the `config`, `payment`, and callback references stable when possible so React does not recreate the client unnecessarily.

### Vue 3

```vue
<template><div ref="container"></div></template>

<script setup>
import { onBeforeUnmount, onMounted, ref } from "vue";

const props = defineProps({ config: Object, payment: Object });
const emit = defineEmits(["token", "error"]);
const container = ref(null);
let client;
let button;

onMounted(async () => {
  try {
    client = window.VqApplePay.createVqApplePay(props.config);
    const availability = await client.checkAvailability();
    if (availability.status !== "available") return;
    button = window.VqApplePay.mountApplePayButton(container.value, {
      buttonType: "buy",
      onClick: async () => {
        const result = await client.pay(props.payment);
        emit("token", result.token, result);
      },
      onError: (error) => emit("error", error)
    });
  } catch (error) {
    emit("error", error);
  }
});

onBeforeUnmount(() => {
  button?.unmount();
  void client?.destroy();
});
</script>
```

### Angular

```typescript
import {
  AfterViewInit, Component, ElementRef, EventEmitter,
  Input, OnDestroy, Output, ViewChild
} from "@angular/core";

@Component({
  selector: "app-apple-pay-button",
  template: '<div #container></div>'
})
export class ApplePayButtonComponent implements AfterViewInit, OnDestroy {
  @Input({ required: true }) config!: Record<string, unknown>;
  @Input({ required: true }) payment!: Record<string, unknown>;
  @Output() token = new EventEmitter<{ token: string; result: unknown }>();
  @Output() paymentError = new EventEmitter<unknown>();
  @ViewChild("container", { static: true }) container!: ElementRef<HTMLElement>;

  private client: any;
  private button: any;

  async ngAfterViewInit(): Promise<void> {
    try {
      const sdk = (window as any).VqApplePay;
      this.client = sdk.createVqApplePay(this.config);
      const availability = await this.client.checkAvailability();
      if (availability.status !== "available") return;
      this.button = sdk.mountApplePayButton(this.container.nativeElement, {
        buttonType: "buy",
        onClick: async () => {
          const result = await this.client.pay(this.payment);
          this.token.emit({ token: result.token, result });
        },
        onError: (error: unknown) => this.paymentError.emit(error)
      });
    } catch (error) {
      this.paymentError.emit(error);
    }
  }

  ngOnDestroy(): void {
    this.button?.unmount();
    void this.client?.destroy();
  }
}
```

In every framework, send `result.token` directly to the authorized backend payment flow. It retains the established `Base64(JSON.stringify(paymentResponse.details))` representation; never log, decode, or persist it in browser state.

## Compatibility and support

Apple Pay availability is capability-driven. Call `checkAvailability()` instead of assuming support from a browser name. Stable releases require merchant-sandbox and real-device coverage for availability, button rendering, merchant validation, success, cancellation, timeout, CSP, and backend idempotency.

For a non-sensitive GitHub issue, provide the SDK version, exact script URL, `sdkRequestId`, semantic error code, browser/OS/device, lifecycle stage, sanitized configuration shape, and merchant-validation status/timing. Never include payment data, merchant sessions, credentials, certificates, customer data, or backend payloads. Follow [SECURITY.md](SECURITY.md) for vulnerabilities.

## Development

```bash
npm ci
npm run verify
npm run check:generated
```

`npm` is used only for repository tooling. This SDK is not published to the npm registry. `npm run build` compiles the modular TypeScript source into the committed `docs/vq-apple-pay.js` browser file, and `npm run docs` refreshes the committed `docs/api` reference.

Generated local folders such as `node_modules/` and `coverage/` are Git-ignored and are not merchant SDK files.

## GitHub release

Update version metadata and `release/browser-matrix.json`, then run `npm ci`, `npm run verify`, `npm run check:generated`, and `npm audit`. Each required Tier 1 matrix entry must record the exact browser, OS, device, verification date, result, and non-sensitive evidence reference; `pending` is not approval.

Merge through CI. After the required real-device checks pass, create the matching GitHub tag/release and verify the exact GitHub Pages artifact, a self-hosted copy, demo, and API reference from a clean merchant page. Confirm that the backend receives the established `Base64(JSON.stringify(paymentResponse.details))` representation without logging or persisting it in the browser.
