# workers-redirects-lab

A small reproducible check of how Cloudflare's `_redirects` parser classifies and counts rules in **Wrangler 4.86.0**, and why putting a wildcard or placeholder near the top of the file can silently drop exact-path rules further down.

This lab extracts `parseRedirects()` **verbatim** from the installed Wrangler bundle (`node_modules/wrangler/wrangler-dist/cli.js`), runs it against synthetic `_redirects` files, and records every accepted and rejected rule. It does not re-implement the parser and does not modify Wrangler.

## Scope and boundaries

- **Verified here:** the parser stage — which lines become valid rules, which are rejected, and the exact limit messages. The Wrangler bundle version, SHA-256 hash, and extracted line range are recorded in each run.
- **Not verified here:** HTTP responses, `not_found_handling`, `run_worker_first`, `_headers`, actual `wrangler dev` / `wrangler deploy` behaviour, or anything on Cloudflare's network. This repo runs on macOS 13.0.1, and the pinned `workerd` binary (`1.20260426.1`) refuses to start on that OS version, so no local HTTP server was started. Runtime statements in the companion article come from Cloudflare's documentation and [workers-sdk#14694](https://github.com/cloudflare/workers-sdk/issues/14694), not from this script.
- **Synthetic inputs:** all paths (`/old-1`, `/about/`, `/blog/*`) are invented for the test. No customer URLs or production config are involved.
- **Version-sensitive:** Wrangler bundles its parser. A different Wrangler release may change the block location or behaviour; the script fails loudly if the expected block is missing rather than falling back to a stale copy.

## Reproduce

Requires Node 22.x (`.nvmrc` at the repository root pins `22.23.4`).

```sh
cd workers-redirects-lab
npm ci
npm run verify
```

`verify` writes `runs/latest.json` (ignored by git) and exits non-zero if any scenario fails. To copy a passing run to the committed evidence snapshot:

```sh
npm run evidence:capture
```

The fresh run is separate from the committed [`evidence/reference-run.json`](evidence/reference-run.json).

## Scenarios

| id | input | expected |
|---|---|---|
| `static-first-baseline` | 2 exact rules, then 1 splat and 1 placeholder | 3 valid, 0 invalid |
| `wildcard-first-100-exact` | 1 splat on line 1, then 100 exact rules | 100 valid (splat + 99 exact); exact rule #100 dropped |
| `static-first-100-exact` | the same 100 exact rules, then the splat | 101 valid, 0 invalid |
| `placeholder-first-100-exact` | 1 placeholder on line 1, then 100 exact rules | 100 valid (placeholder + 99 exact); exact rule #100 dropped |
| `static-limit-2001` | 2001 exact rules, no dynamic rules | 2000 valid; rule #2001 dropped |
| `duplicate-status-and-default` | duplicate source, unsupported `418`, omitted status | duplicate and `418` rejected; omitted status becomes `302` |

## What the recorded run observed

From `evidence/reference-run.json` (Wrangler 4.86.0, Node v22.23.4):

- With a splat on line 1 and 100 exact rules after it, only **100 rules** survive: the splat plus exact rules 1–99. The parser records `Maximum number of dynamic rules supported is 100` and skips the remaining lines.
- Moving the same 100 exact rules **above** the splat lets all **101 rules** survive. Once a dynamic rule is seen, the parser stops granting the static budget to later exact rules.
- A placeholder (`:slug`) on line 1 behaves the same as a splat: **100 rules** survive, exact rule #100 is dropped.
- 2001 exact rules with no dynamic rule: **2000** survive, and the message names the static limit.
- Duplicate source paths keep the **first** rule; status `418` is rejected; an omitted status defaults to **302**.

## Layout

```text
scripts/verify.mjs             extract parser, run scenarios, write runs/latest.json
scripts/capture-evidence.mjs   copy a passing run to evidence/reference-run.json
evidence/reference-run.json    committed snapshot of one passing run
```

## Linked guide

- [Cloudflare Workers `_redirects` not working](https://shiptocash.com/deploy/cloudflare-workers-redirects-not-working/)
