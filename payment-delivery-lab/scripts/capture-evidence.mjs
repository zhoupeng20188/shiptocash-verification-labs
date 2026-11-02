import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { root } from './harness.mjs';
import { sha256 } from '../src/lib/signatures.mjs';

const raw = readFileSync(join(root, 'runs/latest.json'), 'utf8');
const run = JSON.parse(raw);
if (!run.totalChecks || run.failed !== 0 || run.passed !== run.totalChecks) throw new Error('Cannot publish a failed or empty run');
if (/\/Users\/|\/home\/|\/private\/var\/|loopback-webhook-fixture-key|loopback-download-fixture-key/.test(raw)) throw new Error('Evidence contains local paths or fixture credentials');
for (const entry of run.sourceManifest) {
  if (sha256(readFileSync(join(root,entry.path))) !== entry.sha256) throw new Error(`Source changed after run: ${entry.path}`);
}
writeFileSync(join(root, 'evidence/reference-run.json'), raw);
writeFileSync(join(root, 'evidence/reference-output.txt'), readFileSync(join(root, 'runs/latest.txt')));
console.log(`Captured ${run.passed} checks from ${run.generatedAt}; source digest ${run.sourceDigest}`);
