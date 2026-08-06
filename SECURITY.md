# Security Policy

The current `2.x` browser SDK line receives security and Apple compatibility fixes. The removed original constructor/IIFE is unsupported.

Report vulnerabilities through [GitHub private vulnerability reporting](https://github.com/Veritas-Quaesitor/vq-digitalwallet-apple/security/advisories/new). Include only the SDK version, hosted script URL, safe semantic error code, redacted reproduction, browser/OS versions, affected lifecycle stage, and impact.

Never submit Apple payment data, merchant sessions, certificates, private keys, authorization headers, cookies, backend responses, or customer details.

This browser SDK does not own merchant certificates, decryption, authorization, capture, refund, settlement, backend idempotency, replay prevention, or production rate limiting. Those controls remain server-side merchant responsibilities.
