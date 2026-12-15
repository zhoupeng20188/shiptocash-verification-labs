# Astro image path verification lab

Two local static builds of the same tiny Astro project, run under two `base` settings, to observe exactly where Astro writes optimized images and what URLs it puts in the built HTML.

This lab exists to support [Astro Images Work Locally but 404 in Production](https://shiptocash.com/deploy/astro-images-not-loading-after-deploy/). It is a synthetic teaching project run locally. There is no deploy to Vercel or Cloudflare, no provider account, and no production incident. Claims about those platforms in the article are documented from their docs and linked issues, not measured here.

## What it verifies

| # | Check | Why it matters |
|---|---|---|
| 1 | `<Image />` emits a hashed `.webp` under `/_astro/` | Proves images are resolved at build time, not looked up at runtime |
| 2 | `await getImage().src` for `og:image` matches the `<Image>` src | The OG path uses the same pipeline |
| 3 | A `public/` file referenced as a literal string is emitted verbatim | `base` is **not** applied to it |
| 4 | With `base: '/blog/'`, pipeline images are auto-prefixed | You must not add `base` yourself |
| 5 | With `base: '/blog/'`, the public string is **still** `/public-sample.jpg` | This is the subpath-deploy 404 trap |
| 6 | The image hash differs between the two builds | Never hardcode a hashed URL from another build |

## Versions

This lab pins **Astro 5.18.2** and **Node 22.23.4** (repository `.nvmrc`) to match the article's measurements. The website's dependencies are separate; a passing run applies to these versions and scenarios only.

```sh
npm ci
npm run verify
```

`package-lock.json` is committed and pins Astro 5.18.2, so `npm ci` installs the exact dependency tree. `verify` builds twice with `LAB_BASE=/` and `LAB_BASE=/blog/`, reads the emitted `dist/index.html` and `dist/_astro/` files, writes `runs/latest.json` with environment, source hashes and every observed path, and exits nonzero on any failed check.

To update the committed snapshot after a passing run:

```sh
npm run evidence:capture
```

`evidence/reference-run.json` is a recorded historical run and does not change when you rerun. `evidence/LAB-FINDINGS.md` is the human-readable note taken during the original investigation.

## Reproduce one scenario manually

```sh
LAB_BASE=/blog/ npm run build
grep -oE '(src|content)="[^"]*"' dist/index.html
find dist -name '*.webp'
```

Compare with `LAB_BASE=/`. The `<Image>` and `og:image` values gain `/blog/`; the `public/` string does not.

## Boundaries

- No live deploy, no Vercel image service, no Cloudflare image resizing or compile mode. Those are documentation-based in the article.
- `getImage()` is `async` in Astro 5; the page awaits it. Removing `await` yields an empty `og:image` content attribute — a separate failure mode from a 404.
- The source image is a deliberately small 64 kB JPEG. Optimized output is ~10 kB. Exact hashes are version- and config-specific.
- `image()` content-collection helper is out of scope: it did not resolve through the original temporary symlinked setup, and the article points to official docs for that path instead.

## Related guide

- [Astro Images Work Locally but 404 in Production](https://shiptocash.com/deploy/astro-images-not-loading-after-deploy/)
