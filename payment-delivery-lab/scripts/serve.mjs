import { config } from '../src/lib/config.mjs';
config();
if (process.env.HOST && process.env.HOST !== '127.0.0.1') throw new Error('This fixture only binds to 127.0.0.1');
process.env.HOST = '127.0.0.1';
await import('../dist/server/entry.mjs');
