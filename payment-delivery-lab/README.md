# Payment and private-delivery verification lab

Two connected experiments through one **built Astro HTTP application**:

1. A correct HMAC authenticates the raw webhook bytes. Product, store, mode and paid state still need independent validation. SQLite commits the authorization decision and duplicate marker in one transaction before success is returned.
2. A download token binds one order to one asset for at most five minutes. Every request rechecks the durable entitlement and returns private bytes directly. A separate, disabled-by-default anti-example redirects only to a public canary and demonstrates why that pattern cannot protect a paid file.

No Lemon Squeezy API, account, tunnel, Docker daemon, real payment, mail service or paid storage is required. The payloads follow a deliberately small subset of the documented order shape. Every event is signed locally using published **non-secret fixture keys**.

## Versions and installation

Use Node **22.23.4** (see repository `.nvmrc`), Astro **7.4.4**, and `@astrojs/node` **11.1.9**. The exact dependency tree is in `package-lock.json`. SQLite uses Node's built-in `node:sqlite`, avoiding a platform-dependent native npm addon. Node may print an experimental SQLite notice; the HTTP and database assertions remain the verification criteria.

```sh
npm ci
npm run verify
```

Run from this directory. The verifier rebuilds the app, launches the Node adapter's standalone server at an ephemeral `127.0.0.1` port, sends real HTTP requests, reads durable SQLite rows via a separate connection and hashes the downloaded ZIP. It uses a fresh temporary directory and removes only its own temporary state. Failure exits nonzero.

Fresh results:

- `runs/latest.json`: environment, source-file hashes and observed results for each named check.
- `runs/latest.txt`: the console assertions in plain text.

`evidence/reference-run.json` and `evidence/reference-output.txt` are a committed historical run. They do not update when you rerun the lab. To deliberately replace the reference after a successful run:

```sh
npm run evidence:capture
```

Capture refuses a failed/empty run, source files that changed after execution, machine-specific path markers and fixture credentials in evidence. It does not fabricate output.

## Inspect the example interactively

In one terminal:

```sh
npm run demo
```

This starts the same built server on loopback, without the unsafe demo flag, and stores local state in ignored `.demo/`. Build first with `npm run build` if verification has not already done it.

In another terminal, from this directory:

```sh
npm run send -- paid-order
npm run link -- 73001
```

Open the printed local URL or request it with curl. The first paid event grants an entitlement; sending it again should report `duplicate`. The link command is a **local operator tool**, not customer authentication. There is no public link-issuing HTTP endpoint.

Then send the synthetic full refund:

```sh
npm run send -- refunded-order
```

Request the same still-unexpired link again. It should return 403 because the durable order has been revoked. Sending the paid fixture again must not restore access. The committed evidence records these actual outcomes from the automated run. Interactive state remains revoked across server restarts; use a separate clean clone if you need a fresh manual run.

## What the verification checks

| Boundary | Normal case | Negative or failure cases |
|---|---|---|
| Authenticity | Correct signature over exact bytes | Missing, malformed, wrong-key or modified-body signatures |
| Envelope | Single expected paid product | Wrong store/product, missing or mistyped mode, unpaid status, invalid date/JSON, oversized body |
| Mode and event | Supported production-mode synthetic event | Test and unsupported events grant nothing |
| Persistence | Committed order and event fingerprint | Database unavailable returns 503; retry succeeds after recovery |
| Idempotency | One entitlement | Exact retry, reserialized payload, eight concurrent deliveries, restart |
| Event ordering | Paid order grants access | Older snapshots ignored; refunds before creation leave tombstones; paid replay cannot undo revocation |
| Private bytes | Exact ZIP content and SHA-256 | Direct origin path, missing object, no success-flag bypass |
| Token | Signed order, asset, issuance, expiry | Altered order/path/expiry, duplicate query values, empty/noninteger/expired/future/excessive lifetime |
| Bearer behavior | Reusable before expiry | No single-use claim; refund revokes subsequent requests |
| Anti-example | Signed gate redirects to public canary | Expired gate rejects while saved public destination still responds |
| Publication boundary | Private ZIP and keys stay out of client output | Scan actual `dist/client`; reject non-loopback startup |

Review the exact assertions in [`scripts/verify.mjs`](scripts/verify.mjs), not only the pass count. A 200 status alone is insufficient: grants and duplicates also check durable state; successful downloads check the exact bytes and absence of a redirect.

## Implementation map

- `astro.config.mjs`: static output plus the standalone Node adapter. The homepage is prerendered; API and download endpoints opt into on-demand execution.
- `src/lib/webhook.mjs`: authenticate raw bytes before decoding and validating the synthetic order schema.
- `src/lib/orders.mjs`: SQLite schema and atomic event/order transaction. A SHA-256 body fingerprint deduplicates identical payloads; the unique order key and state rules handle different serializations and stale paid snapshots.
- `src/lib/downloads.mjs`: independent token key, bounded validity, fixed asset mapping, durable entitlement lookup, direct private-byte response.
- `src/pages/api/broken-download.js`: disabled by default. Verification enables it only for a synthetic public-canary experiment, never for the private ZIP.
- `private/starter-kit.zip`: deterministic teaching ZIP outside the public directory. The harness copies it into temporary private storage. Its content is not a real product.
- `fixtures/`: minimal, artificial paid/refunded order payloads.

## Deliberate limits

- Local Node adapter behavior only. This is not a Vercel or Cloudflare deployment test, and does not establish delivery behavior from a real provider.
- One fixed product and full refunds only. Mixed carts, partial refunds, currencies, amount reconciliation, subscriptions, tax, disputes and license seats are outside the fixture.
- Revocation is terminal for an order in this example. Refund ordering cannot reactivate access; a new purchase needs a new order ID. A production system needs its own documented lifecycle.
- Duplicate protection applies to the database entitlement, not an email sender or arbitrary external side effect. There is no email integration or durable job queue.
- SQLite is a single-host teaching persistence layer. This is not a distributed storage or availability test.
- The local operator CLI bypasses the question of buyer login by operating on the local database. Production customer link issuance needs real customer authentication and order ownership checks.
- Signed bearer links can be shared and replayed before expiry. They are not single-use. Revocation prevents later server requests; it cannot retract bytes already downloaded.
- The body-size check rejects requests after reading their bytes; it is not a network-level denial-of-service limit. Public deployments need request limits, rate controls, TLS, real secret management and operational monitoring.
- No external checkout, customer identity, or production credentials are stored. The demo's keys are documented public fixture values and must never secure a real service.

## Primary references

- [Astro Node adapter](https://docs.astro.build/en/guides/integrations-guide/node/)
- [Astro on-demand rendering](https://docs.astro.build/en/guides/on-demand-rendering/)
- [Lemon Squeezy signing requests](https://docs.lemonsqueezy.com/help/webhooks/signing-requests)
- [Lemon Squeezy order object](https://docs.lemonsqueezy.com/api/orders/the-order-object)
- [Lemon Squeezy webhook event types](https://docs.lemonsqueezy.com/help/webhooks/event-types)
- [Node SQLite](https://nodejs.org/api/sqlite.html)

The provider references describe the integration contract. The committed run proves only the local scenarios identified in this repository.
