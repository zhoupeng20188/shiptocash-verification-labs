import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { config } from './config.mjs';
import { hmac, matchesHex } from './signatures.mjs';
import { getOrder } from './orders.mjs';

export const ASSET = 'starter-kit.zip';
const MAX_TTL = 300;
const canonical = ({ order, asset, issued, expires }) => JSON.stringify(['download-v1', order, asset, issued, expires]);
const error = (status, code) => Response.json({ error: code }, { status, headers: { 'Cache-Control': 'no-store' } });

export function mintLink(cfg, origin, order, ttl = MAX_TTL, now = Math.floor(Date.now() / 1000)) {
  if (!Number.isInteger(ttl) || ttl < 1 || ttl > MAX_TTL) throw new Error('TTL must be 1..300 seconds');
  const row = getOrder(cfg.stateDir, cfg.store, order);
  if (row?.state !== 'paid' || row.product !== cfg.product) throw new Error('No paid entitlement');
  const fields = { order, asset: ASSET, issued: now, expires: now + ttl };
  const url = new URL(`/download/${ASSET}`, origin);
  for (const [key, value] of Object.entries(fields)) url.searchParams.set(key, String(value));
  url.searchParams.set('sig', hmac(cfg.downloadKey, canonical(fields)));
  return url.toString();
}

export function validateLink(url, requestedAsset, key, now = Math.floor(Date.now() / 1000)) {
  const p = url.searchParams;
  const names = ['order', 'asset', 'issued', 'expires', 'sig'];
  if (names.some((name) => p.getAll(name).length !== 1) || [...p.keys()].some((name) => !names.includes(name))) return { status: 400, error: 'invalid_parameters' };
  const fields = { order: p.get('order'), asset: p.get('asset'), issued: Number(p.get('issued')), expires: Number(p.get('expires')) };
  if (!/^[1-9][0-9]*$/.test(fields.order) || !['issued','expires'].every(n => /^[1-9][0-9]*$/.test(p.get(n)) && Number.isSafeInteger(fields[n]))) return { status: 400, error: 'invalid_parameters' };
  if (fields.asset !== requestedAsset || fields.asset !== ASSET) return { status: 403, error: 'wrong_resource' };
  if (!matchesHex(hmac(key, canonical(fields)), p.get('sig'))) return { status: 401, error: 'invalid_signature' };
  if (fields.expires <= now) return { status: 410, error: 'expired' };
  if (fields.issued > now || fields.expires <= fields.issued || fields.expires - fields.issued > MAX_TTL) return { status: 400, error: 'invalid_lifetime' };
  return { fields };
}

export function serveDownload(request, requestedAsset) {
  const cfg = config();
  const checked = validateLink(new URL(request.url), requestedAsset, cfg.downloadKey);
  if (checked.error) return error(checked.status, checked.error);
  try {
    const row = getOrder(cfg.stateDir, cfg.store, checked.fields.order);
    if (row?.state !== 'paid' || row.product !== cfg.product) return error(403, 'no_entitlement');
    // Deployment operator controls this directory. No user path is joined here.
    const bytes = readFileSync(join(cfg.stateDir, 'private', ASSET));
    return new Response(bytes, { headers: {
      'Content-Type': 'application/zip',
      'Content-Disposition': 'attachment; filename="starter-kit.zip"',
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
    } });
  } catch { return error(503, 'storage_unavailable'); }
}

// Deliberately unsafe teaching route: ONLY public canary bytes, never the private ZIP.
export function brokenRedirect(request) {
  const cfg = config();
  if (!cfg.brokenDemo) return error(404, 'disabled');
  const checked = validateLink(new URL(request.url), ASSET, cfg.downloadKey);
  if (checked.error) return error(checked.status, checked.error);
  return new Response(null, { status: 302, headers: { Location: '/public-canary.txt', 'Cache-Control': 'no-store' } });
}
