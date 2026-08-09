# Security Policy

The current `2.x` browser SDK line receives security and Apple compatibility fixes. Older, removed integration surfaces are unsupported.

## Reporting a vulnerability

Report vulnerabilities through [GitHub private vulnerability reporting](https://github.com/Veritas-Quaesitor/vq-digitalwallet-apple/security/advisories/new). Do not open a public issue.

Include only the SDK version, exact script URL, hosting topology, safe semantic error code and `sdkRequestId` when available, redacted reproduction, browser/OS versions, affected lifecycle stage, and impact.

Never submit Apple payment data, merchant sessions, certificates, private keys, authorization headers, cookies, backend responses, or customer details.

## Security boundaries

- The payment token is `Base64(JSON.stringify(paymentResponse.details))` to preserve the proven downstream WAF and payment-flow contract. Base64 is transport encoding, not additional encryption. The Apple payload inside it remains Apple-encrypted and must be handled only by the authorized server-side payment flow.
- The SDK returns the token once and does not log, persist, decrypt, inspect, authorize, or replay it.
- Merchant validation accepts only trusted Apple HTTPS validation origins and must cross a merchant-controlled server boundary. Certificates and private keys never belong in browser configuration.
- Semantic errors and observability intentionally expose safe identifiers and lifecycle information instead of sensitive payloads.
- Browser configuration is public by definition. Do not place secrets, credentials, certificates, private keys, or privileged backend headers in it.

This browser SDK does not own merchant certificates, decryption, authorization, capture, refund, settlement, backend idempotency, replay prevention, or production rate limiting. Those controls remain server-side merchant responsibilities.

## Distribution and dependency security

- Merchants may load the release's `docs/vq-apple-pay.js` artifact from GitHub Pages or host the same file unchanged on their own trusted application/CDN. The SDK is not published to npm and makes no runtime request to GitHub.
- The browser artifact is built from the modular TypeScript source and checked for freshness, public API shape, version, function, and size in CI.
- Apple's versioned Apple Pay JS URL and published Subresource Integrity hash are pinned in source and cross-checked against `release/browser-matrix.json`.
- npm dependencies are development tooling only. CI installs the lockfile with `npm ci` and runs `npm audit`.

Capability and real-device evidence is recorded in `release/browser-matrix.json`; a `pending` entry is not a claim of verified support.
