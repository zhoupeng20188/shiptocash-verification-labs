import { config } from './config.mjs';
import { hmac, matchesHex, sha256 } from './signatures.mjs';
import { applyEvent } from './orders.mjs';

const json = (status, body) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
const numericId = (value) => /^(0|[1-9][0-9]*)$/.test(String(value)) && ['string', 'number'].includes(typeof value);

function validate(payload, cfg) {
  const a = payload?.data?.attributes;
  const event = payload?.meta?.event_name;
  if (!['order_created', 'order_refunded'].includes(event)) return { ignored: 'unsupported_event' };
  if (payload?.data?.type !== 'orders' || !a || typeof a.test_mode !== 'boolean') throw new Error('Invalid order envelope');
  if (a.test_mode) return { ignored: 'test_mode' };
  const item = a.first_order_item;
  if (!numericId(payload.data.id) || !numericId(a.store_id) || !numericId(item?.product_id)) throw new Error('Invalid identifiers');
  if (String(a.store_id) !== cfg.store || String(item.product_id) !== cfg.product) throw new Error('Unexpected store or product');
  // Bounded fixture: exactly one product, full payment or full refund. No partial refunds.
  if (event === 'order_created' && (a.status !== 'paid' || a.refunded !== false || a.refunded_amount !== 0)) throw new Error('Order is not a paid grant');
  if (event === 'order_refunded' && (a.status !== 'refunded' || a.refunded !== true)) throw new Error('Not a full refund');
  if (typeof a.updated_at !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(a.updated_at)
    || !Number.isFinite(Date.parse(a.updated_at)) || new Date(a.updated_at).toISOString() !== a.updated_at) throw new Error('Invalid update time');
  return { id: String(payload.data.id), store: cfg.store, product: cfg.product, updatedAt: a.updated_at, event };
}

export async function receiveWebhook(request) {
  const cfg = config();
  const raw = Buffer.from(await request.arrayBuffer());
  if (raw.length > 65536) return json(413, { error: 'body_too_large' });
  if (!matchesHex(hmac(cfg.webhookKey, raw), request.headers.get('x-signature'))) return json(401, { error: 'invalid_signature' });
  let order;
  try {
    const payload = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(raw));
    order = validate(payload, cfg);
  } catch { return json(422, { error: 'invalid_order' }); }
  if (order.ignored) return json(200, { outcome: `ignored_${order.ignored}` });
  try {
    const outcome = applyEvent(cfg.stateDir, order, sha256(raw));
    return json(200, { outcome });
  } catch {
    // Acknowledge only after the transaction commits. Provider retry can recover.
    return json(503, { error: 'persistence_failed' });
  }
}
