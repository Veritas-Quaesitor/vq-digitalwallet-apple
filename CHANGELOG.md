# Changelog

All notable changes are documented here. This project follows Semantic Versioning and the Keep a Changelog structure.

## [Unreleased]

## [2.0.0-beta.1] - 2026-08-06

### Added

- Headless `createVqApplePay` API with immutable configuration and semantic errors.
- Configurable policy, merchant-validator, observability, platform, and protected request-extension seams.
- Framework-neutral button helper bundled into the browser global.
- One production IIFE hosted directly through GitHub Pages.
- Payment-scoped timeout, cancellation, cleanup, and separate merchant/SDK identities.
- Browser-global, bundle-size, version, documentation, and generated-artifact gates.
- Migration, compatibility, security, support, and release operations documentation.

### Changed

- Apple Pay JS is pinned to 1.3.8 with Apple's published SRI hash.
- The SDK is GitHub-hosted and is intentionally blocked from npm publication.
- The original constructor and compatibility runtime were removed.

### Security

- The complete Apple `paymentResponse.details` JSON retains the original Base64 wire representation required by downstream WAF/payment flows, but is never stored or logged.
- Merchant validation validates Apple HTTPS origins and owns timeout/event settlement even for custom transports.
- Untrusted merchant-validation events fail closed instead of being ignored.

### Removed

- The original constructor, callbacks, public Base64 helpers, token store, mutable public configuration, and ambiguous input transaction identifier.

[Unreleased]: https://github.com/Veritas-Quaesitor/vq-digitalwallet-apple/compare/v2.0.0-beta.1...HEAD
[2.0.0-beta.1]: https://github.com/Veritas-Quaesitor/vq-digitalwallet-apple/compare/v1.1.0...v2.0.0-beta.1
