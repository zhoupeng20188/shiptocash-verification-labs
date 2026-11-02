import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { root, teachingEnv } from './harness.mjs';
import { mintLink } from '../src/lib/downloads.mjs';

const dir = join(root,'.demo');
const { origin } = JSON.parse(readFileSync(join(dir,'server.json'),'utf8'));
const target = new URL(origin);
if (target.hostname !== '127.0.0.1' || target.protocol !== 'http:') throw new Error('Loopback fixture only');
const order = process.argv[2];
if (!/^[1-9][0-9]*$/.test(order || '')) throw new Error('Usage: npm run link -- ORDER_ID');
const env = teachingEnv(dir);
console.log(mintLink({ stateDir: dir, store: env.EXPECTED_STORE_ID, product: env.EXPECTED_PRODUCT_ID, downloadKey: env.DOWNLOAD_SECRET }, origin, order));
