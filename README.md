# ShipToCash verification labs

Runnable source and recorded evidence for the deployment and payment tutorials on [ShipToCash](https://shiptocash.com).

These are synthetic teaching projects created with AI assistance and executed locally. They are not production incidents, customer transactions, provider certifications, or measurements of an AI coding agent. All order identifiers and signing keys are deliberately artificial.

## Projects

- [`payment-delivery-lab/`](payment-delivery-lab/): a built Astro application demonstrating raw-body webhook verification, durable idempotency, refunds, signed private downloads, and the failure of a signed redirect to a public URL.
- [`astro-image-path-lab/`](astro-image-path-lab/): two local static Astro builds under different `base` settings, showing where optimized images are emitted and why a `public/` asset string keeps its literal path on a subpath deploy.
- [`workers-redirects-lab/`](workers-redirects-lab/): extracts Cloudflare's `_redirects` parser from a pinned Wrangler bundle and records how a wildcard or placeholder early in the file pushes later exact rules into the 100-rule dynamic budget, dropping the tail.

The lab pins its own runtime and framework. The website's dependencies are separate; a successful run applies only to the versions and scenarios in the evidence.

## Reproduce

Install the Node version in [`.nvmrc`](.nvmrc), then:

```sh
cd payment-delivery-lab
npm ci
npm run verify
```

If using nvm, run `nvm install` and `nvm use` at the repository root first. Verification builds the production server, uses an ephemeral loopback port and temporary SQLite state, checks actual HTTP responses, writes fresh evidence under ignored `runs/`, and shuts down the child processes.

Read the [lab README](payment-delivery-lab/README.md) for interactive commands and the complete test boundaries. The committed [evidence snapshot](payment-delivery-lab/evidence/) is separate from your fresh run.

## Related guides

- [Verify Lemon Squeezy webhooks in Astro](https://shiptocash.com/payments/lemon-squeezy-webhook-signature-astro/)
- [Deliver downloads after payment](https://shiptocash.com/payments/send-download-link-after-payment-no-backend/)
- [Astro images work locally but 404 in production](https://shiptocash.com/deploy/astro-images-not-loading-after-deploy/)
- [Cloudflare Workers `_redirects` not working](https://shiptocash.com/deploy/cloudflare-workers-redirects-not-working/)

## Reuse

Source code and documentation are provided under [MIT](LICENSE). Do not use the included non-secret fixture keys on any public service. The lab intentionally refuses a non-loopback host when started through its supported command.
