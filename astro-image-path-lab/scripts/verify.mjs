import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const astroBin = path.join(root, 'node_modules', 'astro', 'astro.js');
const srcFiles = [
  'astro.config.mjs',
  'src/pages/index.astro',
  'src/assets/sample.jpg',
  'public/public-sample.jpg',
];

function sha256(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(path.join(root, file))).digest('hex');
}

function buildWithBase(base) {
  const distDir = path.join(root, 'dist');
  fs.rmSync(distDir, { recursive: true, force: true });
  execFileSync(process.execPath, [astroBin, 'build'], {
    cwd: root,
    env: { ...process.env, LAB_BASE: base },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  return fs.readFileSync(path.join(distDir, 'index.html'), 'utf8');
}

// Pull the exact src/content values that Astro emitted into the built HTML.
function extractPaths(html) {
  const image = html.match(/<img src="([^"]*sample[^"]*\.webp)"/)?.[1] ?? null;
  const og = html.match(/property="og:image" content="([^"]*)"/)?.[1] ?? null;
  const publicAsset = html.match(/<img src="(\/public-sample\.jpg)"/)?.[1] ?? null;
  const hashedFile = fs
    .readdirSync(path.join(root, 'dist', '_astro'))
    .find((f) => f.endsWith('.webp')) ?? null;
  return { image, og, publicAsset, hashedFile };
}

const checks = [];
function assert(name, condition, detail) {
  checks.push({ name, pass: Boolean(condition), detail });
}

const rootHtml = extractPaths(buildWithBase('/'));
const subHtml = extractPaths(buildWithBase('/blog/'));

assert('root: <Image> emits hashed webp under /_astro/',
  /^\/_astro\/sample\.[\w-]+\.webp$/.test(rootHtml.image ?? ''), rootHtml.image);
assert('root: og:image matches <Image> src',
  rootHtml.og === rootHtml.image, `${rootHtml.og} vs ${rootHtml.image}`);
assert('root: public asset emitted verbatim',
  rootHtml.publicAsset === '/public-sample.jpg', rootHtml.publicAsset);
assert('root: hashed file exists on disk',
  rootHtml.hashedFile !== null && rootHtml.image?.includes(rootHtml.hashedFile), rootHtml.hashedFile);

assert('subpath: <Image> auto-prepends base',
  (subHtml.image ?? '').startsWith('/blog/_astro/'), subHtml.image);
assert('subpath: og:image auto-prepends base',
  (subHtml.og ?? '').startsWith('/blog/_astro/'), subHtml.og);
assert('subpath: public string keeps literal path (NO base prefix)',
  subHtml.publicAsset === '/public-sample.jpg', subHtml.publicAsset);
assert('subpath: hash differs from root build',
  rootHtml.image !== subHtml.image, `${rootHtml.image} vs ${subHtml.image}`);

const result = {
  schemaVersion: 1,
  generatedAt: new Date().toISOString(),
  scope: 'Two local static Astro builds; no deploy to Vercel or Cloudflare',
  environment: {
    node: process.version,
    platform: process.platform,
    arch: process.arch,
    astro: JSON.parse(fs.readFileSync(path.join(root, 'node_modules', 'astro', 'package.json'), 'utf8')).version,
    sharp: JSON.parse(fs.readFileSync(path.join(root, 'node_modules', 'sharp', 'package.json'), 'utf8')).version,
  },
  sourceManifest: srcFiles.map((p) => ({ path: p, sha256: sha256(p) })),
  observed: { baseRoot: rootHtml, baseSubpath: subHtml },
  checks,
  allPassed: checks.every((c) => c.pass),
};

const outDir = path.join(root, 'runs');
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'latest.json'), JSON.stringify(result, null, 2) + '\n');

for (const c of checks) {
  console.log(`${c.pass ? 'PASS' : 'FAIL'}  ${c.name}${c.detail ? `  [${c.detail}]` : ''}`);
}
console.log(`\n${checks.filter((c) => c.pass).length}/${checks.length} passed. Wrote runs/latest.json`);
if (!result.allPassed) process.exit(1);
