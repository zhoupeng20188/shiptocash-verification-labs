// Copies runs/latest.json to evidence/reference-run.json, but only when every
// scenario in the latest run passed.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const latestPath = path.join(ROOT, 'runs', 'latest.json');
const evidenceDir = path.join(ROOT, 'evidence');
const evidencePath = path.join(evidenceDir, 'reference-run.json');

if (!fs.existsSync(latestPath)) {
  console.error('No runs/latest.json. Run npm run verify first.');
  process.exit(1);
}

const run = JSON.parse(fs.readFileSync(latestPath, 'utf8'));
if (!run.allPassed) {
  console.error(`Latest run passed ${run.passed}/${run.total}. Refusing to capture failing evidence.`);
  process.exit(1);
}

fs.mkdirSync(evidenceDir, { recursive: true });
const snapshot = { ...run, capturedAt: new Date().toISOString(), sourceRunCapturedAt: run.capturedAt };
fs.writeFileSync(evidencePath, JSON.stringify(snapshot, null, 2) + '\n');
console.log(`Captured ${run.passed}/${run.total} scenarios to ${path.relative(ROOT, evidencePath)}`);
