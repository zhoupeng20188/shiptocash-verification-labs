import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const latest = path.join(root, 'runs', 'latest.json');

if (!fs.existsSync(latest)) {
  console.error('No runs/latest.json. Run npm run verify first.');
  process.exit(1);
}
const data = JSON.parse(fs.readFileSync(latest, 'utf8'));
if (!data.allPassed) {
  console.error('Last verify run did not pass. Refusing to capture evidence.');
  process.exit(1);
}
const dst = path.join(root, 'evidence', 'reference-run.json');
fs.copyFileSync(latest, dst);
console.log(`Captured reference-run.json (${data.checks.filter((c) => c.pass).length}/${data.checks.length} passed).`);
