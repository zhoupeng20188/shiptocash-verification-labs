import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { fileURLToPath } from 'node:url';
import { mkdirSync, copyFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { once } from 'node:events';
import { hmac } from '../src/lib/signatures.mjs';

export const root = fileURLToPath(new URL('../', import.meta.url));
export const teachingEnv = (dir) => ({
  ...process.env,
  WEBHOOK_SECRET: 'loopback-webhook-fixture-key-not-a-real-secret',
  DOWNLOAD_SECRET: 'loopback-download-fixture-key-not-a-real-secret',
  EXPECTED_STORE_ID: '41001', EXPECTED_PRODUCT_ID: '52001',
  LAB_STATE_DIR: dir, HOST: '127.0.0.1',
});
export function initState(dir) {
  mkdirSync(join(dir, 'private'), { recursive: true });
  copyFileSync(join(root, 'private/starter-kit.zip'), join(dir, 'private/starter-kit.zip'));
}
export async function availablePort() {
  const socket = createServer();
  socket.listen(0, '127.0.0.1'); await once(socket, 'listening');
  const port = socket.address().port;
  await new Promise(resolve => socket.close(resolve));
  return port;
}
export async function server(env) {
  const port = await availablePort();
  let log = '';
  const child = spawn(process.execPath, ['scripts/serve.mjs'], { cwd: root, env: { ...env, PORT: String(port) }, stdio: ['ignore','pipe','pipe'] });
  child.stdout.on('data', x => log += x); child.stderr.on('data', x => log += x);
  const origin = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 200; i++) {
    if (child.exitCode !== null) throw new Error(`Server exited: ${log}`);
    try { if ((await fetch(origin)).status === 200) return { child, origin, stop: async () => {
      if (child.exitCode !== null) return;
      const exited = once(child, 'exit'); child.kill('SIGTERM');
      const timer = setTimeout(() => child.kill('SIGKILL'), 3000);
      try { await exited; } finally { clearTimeout(timer); }
    } }; } catch {}
    await new Promise(resolve => setTimeout(resolve, 25));
  }
  child.kill('SIGKILL'); throw new Error('Server readiness timed out');
}
export function fixture(name = 'paid-order') {
  return JSON.parse(readFileSync(join(root, `fixtures/${name}.json`), 'utf8'));
}
export async function send(origin, payload, key, options = {}) {
  const raw = options.raw ?? JSON.stringify(payload);
  const sig = options.signature ?? hmac(key, raw);
  const headers = { 'Content-Type': 'application/json' };
  if (!options.omitSignature) headers['X-Signature'] = sig;
  const response = await fetch(`${origin}/api/webhook`, { method: 'POST', headers, body: raw });
  const body = await response.json();
  return { status: response.status, ...body };
}
