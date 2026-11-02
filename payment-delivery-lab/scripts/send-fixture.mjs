import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { root, teachingEnv, fixture, send } from './harness.mjs';

const name = process.argv[2] || 'paid-order';
if (!['paid-order','refunded-order'].includes(name)) throw new Error('Choose paid-order or refunded-order');
const dir = join(root,'.demo');
const { origin } = JSON.parse(readFileSync(join(dir,'server.json'),'utf8'));
const target = new URL(origin);
if (target.hostname !== '127.0.0.1' || target.protocol !== 'http:') throw new Error('Loopback fixture only');
console.log(JSON.stringify(await send(origin, fixture(name), teachingEnv(dir).WEBHOOK_SECRET), null, 2));
