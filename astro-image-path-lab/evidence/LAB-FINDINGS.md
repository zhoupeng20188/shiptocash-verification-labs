# Astro image path lab — 2026-12-15
Env: Astro 5.18.2, sharp, static output, site=https://example.com, symlinked node_modules.
Source: src/assets/sample.jpg (64kB), public/public-sample.jpg.

## Build A: base='/'
- <Image src={import}> -> src="/_astro/sample.BuxhAcim_Z1RLTbv.webp"
- await getImage().src (og:image) -> "/_astro/sample.BuxhAcim_Z1RLTbv.webp"
- public string path -> src="/public-sample.jpg"
- Disk: dist/_astro/sample.BuxhAcim_Z1RLTbv.webp (10kB), dist/public-sample.jpg

## Build B: base='/blog/'
- <Image> -> src="/blog/_astro/sample.BuxhAcim_24jMWG.webp"  (AUTO base prefix)
- await getImage().src -> "/blog/_astro/sample.BuxhAcim_24jMWG.webp"
- public string path -> src="/public-sample.jpg"  (NO base prefix — gotcha!)
- Disk: dist/_astro/sample.BuxhAcim_24jMWG.webp, dist/public-sample.jpg

## Verified findings
1. Optimized images are emitted at BUILD time into dist/_astro/<name>.<hash>.webp; hash changes with base.
2. Astro auto-prepends `base` to <Image> and getImage().src output.
3. Public assets referenced as a literal string are NOT prefixed with `base` — break on subpath deploys.
4. getImage() is ASYNC — forgetting await yields an empty og:image content attribute.

## Not tested locally (documentation-based only)
- Vercel adapter imageService: true (SO #76588673, docs vercel integration)
- CF imageService 'cloudflare' needs zone image resizing; 'passthrough' keeps originals (GitHub adapters #161/#164)
- CF compile mode cleaning unregistered raw image.src -> og:image/sitemap 404 (single blog, zengliangyi.com)
