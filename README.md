# VQ Apple Pay Web SDK

A secure, configurable browser SDK for Apple Pay on the web. Merchants load one GitHub Pages script; the repository keeps modular TypeScript source and focused tests behind that file.

## Merchant installation

```html
<script src="https://veritas-quaesitor.github.io/vq-digitalwallet-apple/vq-apple-pay.js"></script>
```

The script exposes `window.VqApplePay` and loads Apple's pinned Apple Pay JS SDK when availability is checked.

Review the [browser integration demo](https://veritas-quaesitor.github.io/vq-digitalwallet-apple/demo.html) for the supported button styles, prerequisites, and merchant-validation flow.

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

## Compatibility and support

Apple Pay availability is capability-driven. Call `checkAvailability()` instead of assuming support from a browser name. Stable releases require merchant-sandbox and real-device coverage for availability, button rendering, merchant validation, success, cancellation, timeout, CSP, and backend idempotency.

For a non-sensitive GitHub issue, provide the SDK version, hosted URL, `sdkRequestId`, semantic error code, browser/OS/device, lifecycle stage, sanitized configuration shape, and merchant-validation status/timing. Never include payment data, merchant sessions, credentials, certificates, customer data, or backend payloads. Follow [SECURITY.md](SECURITY.md) for vulnerabilities.

## Development

```bash
npm ci
npm run verify
npm run check:generated
```

`npm` is used only for repository tooling. This SDK is not published to the npm registry. `npm run build` compiles the modular TypeScript source into the committed `docs/vq-apple-pay.js` browser file.

Generated local folders such as `node_modules/` and `coverage/` are Git-ignored and are not merchant SDK files.

## GitHub release

Update version metadata and the browser matrix, run `npm ci`, `npm run verify`, `npm run check:generated`, and `npm audit`, then merge through CI. After real-device approval, create the matching GitHub tag/release and verify the exact GitHub Pages URL from a clean merchant page.
