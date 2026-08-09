# Changelog

All notable changes are documented here. This project follows Semantic Versioning and the Keep a Changelog structure.

## [Unreleased]

## [2.0.1] - 2026-08-09

### Fixed

- Fixed Apple Pay availability on browsers where Apple Pay JS installs or replaces `PaymentRequest`; the SDK now resolves browser capabilities after the Apple loader completes, matching the proven legacy execution order.

### Changed

- Replaced migration-era `V2` and phase labels in active source, tests, and merchant documentation with durable Apple SDK terminology. Historical release numbers remain unchanged.
- Aligned the declared Node.js tooling floor with the Node.js 22 and 24 versions exercised in CI.
- Corrected active documentation wording so it describes the current SDK rather than the migration that produced it.
- Strengthened verification of the exact hosted browser artifact, browser-global boundaries, SDK version, and functional client creation.
- Expanded focused coverage for secure request identifiers, browser capability detection, and Apple Pay JS loader failure, timeout, and retry behavior.
- Added local HTML, LCOV, and JSON coverage reports alongside the terminal summary.
- Added a generated, browser-facing API reference under `docs/api` with freshness validation in the repository gates.
- Clarified the payment-token encoding, sensitive-data, merchant-server, and hosted-script supply-chain boundaries in the security policy.
- Enforced coherent browser and real-device release evidence while keeping unverified matrix entries explicitly pending.
- Extended CI coverage to the repository's supported change-branch conventions and clarified the generated-output gate.
- Ratcheted coverage floors against the measured baseline and separated jsdom artifact testing from the standalone VM build gate.
- Added concise React, Vue 3, and Angular integration examples using the hosted browser script and explicit lifecycle cleanup.
- Rebuilt the demo as the shared VQ wallet evaluator layout, using the proven Apple mocker sequence to configure the client, check capability, separately mount the SDK button, and invoke Apple's real payment or scan-with-iPhone window without exposing returned tokens.
- Removed the Google-specific demo CSP and matched the working Apple mocker's availability configuration and fixed ZA/ZAR defaults exactly.
- Restored the mocker's complete payer, shipping, button-style, button-type, locale, abort, and reset controls as one coherent sheet-and-button-options step.
- Documented GitHub Pages and merchant-controlled self-hosting as equivalent distribution options for the same browser artifact.
- Made the verification workflow build the browser artifact before exercising artifact-level tests, removing reliance on an undocumented manual generation step.

## [2.0.0] - 2026-08-06

### Added

- Headless `createVqApplePay` API with immutable configuration and semantic errors.
- Configurable policy, merchant-validator, observability, platform, and protected request-extension seams.
- Framework-neutral button helper bundled into the browser global.
- One production IIFE hosted directly through GitHub Pages.
- Payment-scoped timeout, cancellation, cleanup, and separate merchant/SDK identities.
- Browser-global, bundle-size, version, documentation, and generated-artifact gates.
- Merchant quick start, configuration/API overview, security policy, integration demo, and GitHub release guidance.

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
- Obsolete generated JSDoc assets and internal migration/planning records from the product repository.

[Unreleased]: https://github.com/Veritas-Quaesitor/vq-digitalwallet-apple/compare/v2.0.1...HEAD
[2.0.1]: https://github.com/Veritas-Quaesitor/vq-digitalwallet-apple/compare/v2.0.0...v2.0.1
[2.0.0]: https://github.com/Veritas-Quaesitor/vq-digitalwallet-apple/compare/v1.1.0...v2.0.0
