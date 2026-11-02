import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { root, teachingEnv, initState, server, fixture, send } from './harness.mjs';
import { mintLink } from '../src/lib/downloads.mjs';
import { hmac, sha256 } from '../src/lib/signatures.mjs';

const astroPackage = JSON.parse(readFileSync(join(root, 'node_modules/astro/package.json'), 'utf8'));
const built = spawnSync(process.execPath, [join(root, 'node_modules/astro', astroPackage.bin.astro), 'build'], { cwd: root, encoding: 'utf8' });
if (built.status !== 0) { process.stderr.write(built.stdout + built.stderr); process.exit(1); }
const workspace = mkdtempSync(join(tmpdir(), 'shiptocash-lab-'));
const dir = join(workspace, 'state'); initState(dir);
const env = teachingEnv(dir);
const cfg = { stateDir: dir, store: '41001', product: '52001', downloadKey: env.DOWNLOAD_SECRET };
const checks = [];
let app, badApp;
const record = (id, observed) => { checks.push({ id, passed: true, observed }); console.log(`PASS ${id}: ${JSON.stringify(observed)}`); };
function database() {
  const db = new DatabaseSync(join(dir, 'orders.sqlite'), { readOnly: true });
  try { return { orders: db.prepare('SELECT * FROM orders ORDER BY id').all(), events: db.prepare('SELECT COUNT(*) AS count FROM events').get().count }; }
  finally { db.close(); }
}
const counts = () => ({ orders: database().orders.length, paid: database().orders.filter(x => x.state === 'paid').length, events: database().events });
const call = (payload, options) => send(app.origin, payload, env.WEBHOOK_SECRET, options);
async function expectReject(id, payload, expected, options) {
  const before = counts(); const result = await call(payload, options);
  assert.equal(result.status, expected); assert.deepEqual(counts(), before);
  record(id, { ...result, unchanged: true });
}
function set(payload, fn) { const copy = structuredClone(payload); fn(copy); return copy; }
async function download(url, status) {
  const response = await fetch(url, { redirect: 'manual' });
  assert.equal(response.status, status);
  return response;
}
function signed(fields, path = '/download/starter-kit.zip') {
  const sig = hmac(env.DOWNLOAD_SECRET, JSON.stringify(['download-v1', fields.order, fields.asset, fields.issued, fields.expires]));
  const u = new URL(path, app.origin);
  for (const [k,v] of Object.entries({ ...fields, sig })) u.searchParams.set(k, String(v));
  return u;
}
try {
  app = await server({ ...env, LAB_ENABLE_BROKEN_DEMO: '1' });
  const paid = fixture();
  // Bootstrap schema without granting an entitlement, via the same persistence module.
  const { getOrder } = await import('../src/lib/orders.mjs'); getOrder(dir, cfg.store, '73001');
  await expectReject('missing-signature', paid, 401, { omitSignature: true });
  await expectReject('malformed-signature', paid, 401, { signature: 'abc' });
  await expectReject('wrong-key', paid, 401, { signature: hmac('another-fixture-key', JSON.stringify(paid)) });
  await expectReject('changed-raw-body', paid, 401, { raw: JSON.stringify(paid) + ' ', signature: hmac(env.WEBHOOK_SECRET, JSON.stringify(paid)) });
  await expectReject('signed-invalid-json', paid, 422, { raw: '{not-json' });
  await expectReject('oversized-body', paid, 413, { raw: 'x'.repeat(65537) });
  await expectReject('wrong-store', set(paid, p => p.data.attributes.store_id++), 422);
  await expectReject('wrong-product', set(paid, p => p.data.attributes.first_order_item.product_id++), 422);
  await expectReject('unpaid-order', set(paid, p => p.data.attributes.status = 'pending'), 422);
  await expectReject('missing-mode', set(paid, p => delete p.data.attributes.test_mode), 422);
  await expectReject('non-boolean-mode', set(paid, p => p.data.attributes.test_mode = 'false'), 422);
  await expectReject('invalid-time', set(paid, p => p.data.attributes.updated_at = '2026-02-31T00:00:00.000Z'), 422);
  let result = await call(set(paid, p => p.data.attributes.test_mode = true));
  assert.equal(result.outcome, 'ignored_test_mode'); assert.equal(counts().orders, 0);
  record('test-order-no-production-grant', { ...result, ...counts() });
  result = await call({ meta: { event_name: 'subscription_updated' } });
  assert.equal(result.outcome, 'ignored_unsupported_event'); assert.equal(counts().events, 0);
  record('unsupported-event-no-grant', result);
  result = await call(paid); assert.equal(result.outcome, 'granted'); assert.equal(counts().paid, 1);
  record('paid-order-grants-after-commit', { ...result, ...counts() });
  result = await call(paid); assert.equal(result.outcome, 'duplicate'); assert.equal(counts().events, 1);
  record('exact-retry-idempotent', { ...result, ...counts() });
  // Different whitespace yields a different fingerprint, but not a second entitlement.
  result = await call(paid, { raw: JSON.stringify(paid, null, 2) });
  assert.equal(result.outcome, 'ignored_stale'); assert.equal(counts().paid, 1);
  record('reserialized-event-no-second-grant', { ...result, ...counts() });
  const second = set(paid, p => p.data.id = '73002');
  const concurrent = await Promise.all(Array.from({ length: 8 }, () => call(second)));
  assert.equal(concurrent.filter(x => x.outcome === 'granted').length, 1);
  assert.equal(concurrent.filter(x => x.outcome === 'duplicate').length, 7);
  assert.equal(counts().paid, 2);
  record('eight-concurrent-deliveries', { granted: 1, duplicates: 7, paid: counts().paid });
  const older = set(second, p => p.data.attributes.updated_at = '2025-12-31T00:00:00.000Z');
  result = await call(older); assert.equal(result.outcome, 'ignored_stale');
  record('older-paid-snapshot-ignored', result);
  const now = Math.floor(Date.now() / 1000);
  const beforeRestart = counts();
  await app.stop(); app = await server({ ...env, LAB_ENABLE_BROKEN_DEMO: '1' });
  assert.deepEqual(counts(), beforeRestart);
  result = await call(paid); assert.equal(result.outcome, 'duplicate');
  record('restart-retains-grants-and-deduplication', { ...result, ...counts() });
  const link = mintLink(cfg, app.origin, '73001');
  const response = await download(link, 200);
  const bytes = Buffer.from(await response.arrayBuffer());
  assert.deepEqual(bytes, readFileSync(join(root, 'private/starter-kit.zip')));
  assert.equal(response.headers.get('location'), null);
  assert.match(response.headers.get('cache-control'), /no-store/);
  assert.equal(response.headers.get('content-type'), 'application/zip');
  record('private-download-exact-bytes', { status: 200, bytes: bytes.length, sha256: sha256(bytes), redirect: false, cache: response.headers.get('cache-control') });
  await download(link, 200); record('valid-bearer-link-is-reusable', { status: 200, singleUse: false });
  await download(new URL('/private/starter-kit.zip', app.origin), 404);
  record('private-origin-not-public', { status: 404 });
  await download(new URL('/download/starter-kit.zip?success=true', app.origin), 400);
  record('success-flag-grants-nothing', { status: 400 });
  assert.throws(() => mintLink(cfg, app.origin, '99999'), /No paid entitlement/);
  record('operator-cannot-mint-unpaid-order', { rejected: true });
  const changedOrder = new URL(link); changedOrder.searchParams.set('order', '73002');
  await download(changedOrder, 401); record('changed-order-invalidates-link', { status: 401 });
  const changedExpiry = new URL(link); changedExpiry.searchParams.set('expires', String(now + 600));
  await download(changedExpiry, 401); record('changed-expiry-invalidates-link', { status: 401 });
  const changedAsset = new URL(link); changedAsset.pathname = '/download/other.zip';
  await download(changedAsset, 403); record('changed-resource-rejected', { status: 403 });
  const duplicate = new URL(link); duplicate.searchParams.append('expires', String(now + 999));
  await download(duplicate, 400); record('duplicate-parameters-rejected', { status: 400 });
  const malformed = new URL(link); malformed.searchParams.set('expires', 'Infinity');
  await download(malformed, 400); record('non-integer-expiry-rejected', { status: 400 });
  const empty = new URL(link); empty.searchParams.set('expires', '');
  await download(empty, 400); record('empty-expiry-rejected', { status: 400 });
  const expired = signed({ order: '73001', asset: 'starter-kit.zip', issued: now - 60, expires: now - 1 });
  await download(expired, 410); record('signed-expired-link-rejected', { status: 410 });
  const future = signed({ order: '73001', asset: 'starter-kit.zip', issued: now + 1000, expires: now + 1100 });
  await download(future, 400); record('future-issuance-rejected', { status: 400 });
  const long = signed({ order: '73001', asset: 'starter-kit.zip', issued: now, expires: now + 3600 });
  await download(long, 400); record('excessive-lifetime-rejected', { status: 400 });
  const broken = new URL(mintLink(cfg, app.origin, '73001', 2)); broken.pathname = '/api/broken-download';
  const redirect = await download(broken, 302);
  const publicURL = new URL(redirect.headers.get('location'), app.origin);
  assert.equal(publicURL.pathname, '/public-canary.txt');
  // Wait for this exact link, not a different pre-expired fixture, to expire.
  await new Promise(resolve => setTimeout(resolve, Math.max(0, Number(broken.searchParams.get('expires')) * 1000 - Date.now() + 30)));
  await download(broken, 410);
  const canary = await download(publicURL, 200); assert.match(await canary.text(), /PUBLIC CANARY ONLY/);
  record('public-redirect-survives-token-expiry', { initialRedirect: 302, expiredGate: 410, publicDestination: 200, privateDataUsed: false });
  result = await call(fixture('refunded-order')); assert.equal(result.outcome, 'revoked');
  await download(link, 403);
  record('refund-revokes-unexpired-link', { ...result, downloadStatus: 403 });
  const delayed = set(paid, p => p.data.attributes.updated_at = '2026-01-03T00:00:00.000Z');
  result = await call(delayed); assert.equal(result.outcome, 'ignored_revoked');
  await download(link, 403); record('paid-replay-cannot-resurrect-refund', { ...result, downloadStatus: 403 });
  const earlyRefund = set(fixture('refunded-order'), p => p.data.id = '73003');
  assert.equal((await call(earlyRefund)).outcome, 'revoked');
  result = await call(set(paid, p => p.data.id = '73003')); assert.equal(result.outcome, 'ignored_revoked');
  record('refund-before-create-tombstone', { ...result, revoked: database().orders.filter(x => x.state === 'revoked').length });
  const blocked = join(workspace, 'not-a-directory'); writeFileSync(blocked, 'storage failure fixture');
  badApp = await server(teachingEnv(blocked));
  result = await send(badApp.origin, paid, env.WEBHOOK_SECRET);
  assert.equal(result.status, 503); assert.equal(result.error, 'persistence_failed');
  record('unavailable-database-not-acknowledged', result);
  const disabled = new URL(link); disabled.host = new URL(badApp.origin).host; disabled.pathname = '/api/broken-download';
  await download(disabled, 404); record('broken-demo-disabled-by-default', { status: 404 });
  await badApp.stop(); badApp = undefined;
  rmSync(blocked); initState(blocked);
  badApp = await server(teachingEnv(blocked));
  result = await send(badApp.origin, paid, env.WEBHOOK_SECRET);
  assert.equal(result.outcome, 'granted');
  record('retry-after-storage-recovery', result);
  const link2 = mintLink(cfg, app.origin, '73002');
  rmSync(join(dir, 'private/starter-kit.zip'));
  await download(link2, 503); record('missing-private-object-fails-closed', { status: 503 });
  initState(dir);
  const ended = counts();
  await app.stop(); app = await server(env);
  const restartLink = mintLink(cfg, app.origin, '73002'); await download(restartLink, 200);
  const revokedURL = new URL(link); revokedURL.host = new URL(app.origin).host;
  await download(revokedURL, 403); assert.deepEqual(counts(), ended);
  record('restart-preserves-revocation-and-private-access', { paidOrder: 200, revokedOrder: 403, ...ended });
  const secrets = [env.WEBHOOK_SECRET, env.DOWNLOAD_SECRET];
  function walk(dir) { return readdirSync(dir, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(join(dir,e.name)) : [join(dir,e.name)]); }
  const clients = walk(join(root,'dist/client'));
  assert.ok(clients.every(p => !secrets.some(s => readFileSync(p).includes(s))));
  assert.ok(!clients.some(p => p.endsWith('starter-kit.zip')));
  record('private-artifact-and-keys-absent-from-static-output', { filesScanned: clients.length, secretMatches: 0, privateZipCopies: 0 });
  const escaped = spawnSync(process.execPath, ['scripts/serve.mjs'], { cwd: root, env: { ...env, HOST: '0.0.0.0' }, encoding: 'utf8' });
  assert.notEqual(escaped.status, 0); assert.match(escaped.stderr, /only binds/);
  record('non-loopback-startup-refused', { exitCode: escaped.status });
  const versions = Object.fromEntries(['astro','@astrojs/node'].map(n => [n, JSON.parse(readFileSync(join(root,'node_modules',n,'package.json'))).version]));
  const sources = walk(join(root,'src')).concat(walk(join(root,'scripts')), walk(join(root,'fixtures')), [join(root,'astro.config.mjs'),join(root,'package.json'),join(root,'package-lock.json'),join(root,'private/starter-kit.zip'),join(root,'public/public-canary.txt')]).sort();
  const manifest = sources.map(p => ({ path: relative(root,p).replaceAll('\\','/'), sha256: sha256(readFileSync(p)) }));
  const evidence = { schemaVersion: 1, generatedAt: new Date().toISOString(), scope: 'Synthetic local fixtures through built Astro Node HTTP endpoints; no provider API or real payments', environment: { node: process.version, platform: process.platform, arch: process.arch, packages: versions }, sourceDigest: sha256(JSON.stringify(manifest)), sourceManifest: manifest, totalChecks: checks.length, passed: checks.length, failed: 0, checks };
  const out = join(root, 'runs'); mkdirSync(out, { recursive: true });
  writeFileSync(join(out, 'latest.json'), JSON.stringify(evidence, null, 2) + '\n');
  writeFileSync(join(out, 'latest.txt'), checks.map(c => `PASS ${c.id}: ${JSON.stringify(c.observed)}`).join('\n') + `\nRESULT ${checks.length}/${checks.length} passed\n`);
  console.log(`RESULT ${checks.length}/${checks.length} passed; evidence: runs/latest.json`);
} finally {
  if (app) await app.stop(); if (badApp) await badApp.stop();
  rmSync(workspace, { recursive: true, force: true });
}
