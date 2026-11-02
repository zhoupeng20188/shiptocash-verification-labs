import { createHmac, timingSafeEqual, createHash } from 'node:crypto';

export const hmac = (key, bytes) => createHmac('sha256', key).update(bytes).digest('hex');
export const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
export function matchesHex(expected, received) {
  if (typeof received !== 'string' || !/^[a-f0-9]{64}$/.test(received)) return false;
  return timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(received, 'hex'));
}
