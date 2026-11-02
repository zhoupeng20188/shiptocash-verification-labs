import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { root, teachingEnv, initState, server } from './harness.mjs';

const dir = join(root, '.demo');
mkdirSync(dir, { recursive: true }); initState(dir);
const app = await server(teachingEnv(dir));
writeFileSync(join(dir, 'server.json'), JSON.stringify({ origin: app.origin }));
console.log(`Loopback teaching server: ${app.origin}`);
console.log('Send synthetic payment: npm run send -- paid-order');
console.log('Issue operator link:    npm run link -- 73001');
console.log('Send synthetic refund: npm run send -- refunded-order');
console.log('Stop with Ctrl+C. State remains in ignored .demo/.');
let closing = false;
async function stop() { if (closing) return; closing = true; await app.stop(); process.exit(0); }
process.on('SIGINT', stop); process.on('SIGTERM', stop);
