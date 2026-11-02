# ShipToCash payment and delivery verification lab

Approved scope: the two cases discussed in the ShipToCash chat—Astro webhook verification/idempotency and private download delivery—in a new `zhoupeng20188/shiptocash-verification-labs` repository. The AI Kit Guides repository is a reference for source, pinned versions, reproducible commands and sanitized run evidence, not a dependency.

## Architecture

One Astro 7 static-output application with the Node standalone adapter and explicit on-demand endpoints. A webhook authenticates raw bytes using HMAC-SHA256, validates the single-product synthetic order schema and production-mode boundary, and applies an idempotent SQLite transaction. Order revocation is terminal in this bounded example; older or repeated paid events cannot restore a refunded order. A signed download binds an order, a fixed asset, issuance time and expiry to a separate key and checks the durable order on every request. Private bytes are served directly, never redirected to a public origin.

A local CLI issues links after checking the local database. There is no unauthenticated HTTP mint-link endpoint. The CLI is an operator fixture, not buyer authentication. Both keys are explicitly non-secret loopback teaching credentials; startup refuses non-loopback binding and verification only uses temporary directories.

## Alternatives considered

- One coherent Astro app (selected): tests the actual built route and persistence boundary with fewer duplicated files.
- Two unrelated snippets: shorter, but cannot verify end-to-end grants and revocation.
- Cloud-hosted paid checkout: adds provider onboarding and financial operations outside this first local experiment; not used as evidence here.

## Verification and evidence

Run a real Astro production build, spawn its Node server on an ephemeral loopback port, send signed HTTP requests, inspect SQLite from a separate connection, and compare downloaded bytes to the private fixture. Cover malformed signatures, changed raw bytes, ignored test events, invalid seller/product/payment state, sequential and concurrent duplicate deliveries, unavailable storage, process restart, refunds and stale replays. A deliberately unsafe demo is guarded by a lab-only flag and serves only a public canary; verification demonstrates that its public destination survives token expiry. Healthy signed links are reusable until expiry, not advertised as single-use.

Evidence records UTC time, Node/package versions, source digest, named checks and observed HTTP outcomes. Fresh runs write ignored `runs/`; an explicitly captured, sanitized reference run is published in `evidence/`. No personal paths, cookies, real orders, real keys or credentials are published. CI repeats the same verification command. README and site articles state the exact scope and limitations.

## Delivery

Create the public lab repository after local verification succeeds. Keep website changes local pending its separate push confirmation. Link articles to an immutable lab commit and include a compact measured results table. GitHub Actions is a separate result and must not be described as green until checked.

Dependency resolution: use Astro 7.4.4 / Node adapter 11.1.9 and Node 22.23.4, with built-in node:sqlite. The website stays on its own pinned dependency family; evidence only claims the lab versions. This avoids publishing a new lab on known unpatched old framework dependencies and removes native-addon ABI differences.
