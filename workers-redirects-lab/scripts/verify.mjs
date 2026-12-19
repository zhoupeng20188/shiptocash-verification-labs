// Extracts parseRedirects() verbatim from the installed Wrangler bundle and
// records which rules survive parsing for a set of _redirects files.
//
// Scope: this tests the parser stage only. It does not start workerd, serve
// HTTP responses, or deploy to Cloudflare. Those claims come from Cloudflare's
// documentation and the linked workers-sdk issue, not from this script.

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const WRANGLER_PKG = path.join(ROOT, 'node_modules', 'wrangler', 'package.json');
const CLI_PATH = path.join(ROOT, 'node_modules', 'wrangler', 'wrangler-dist', 'cli.js');
const RUNS_DIR = path.join(ROOT, 'runs');

const START_MARKER = '// ../workers-shared/utils/configuration/constants.ts';
const END_MARKER = '// ../workers-shared/utils/configuration/types.ts';

function locate(cliPath) {
  if (!fs.existsSync(cliPath)) {
    throw new Error(`Wrangler bundle not found at ${cliPath}. Run npm ci first.`);
  }
  const source = fs.readFileSync(cliPath, 'utf8');
  const lines = source.split('\n');
  const start = lines.findIndex((line) => line.startsWith(START_MARKER));
  const end = lines.findIndex((line) => line.startsWith(END_MARKER));
  if (start < 0 || end < 0 || end <= start) {
    throw new Error('Could not find the workers-shared configuration block. Wrangler may have changed its bundle layout.');
  }
  const block = lines.slice(start, end).join('\n');
  if (!block.includes('function parseRedirects(') || !block.includes('canCreateStaticRule')) {
    throw new Error('The extracted block does not contain parseRedirects with canCreateStaticRule.');
  }
  return {
    source,
    block,
    meta: {
      cliPath: path.relative(ROOT, cliPath),
      cliSha256: crypto.createHash('sha256').update(source).digest('hex'),
      blockStartLine: start + 1,
      blockEndLine: end,
      blockCharacters: block.length,
    },
  };
}

function loadParser(cliPath) {
  const { source, block, meta } = locate(cliPath);
  const shim = [
    'const __esm = (obj) => { const keys = Object.keys(obj); for (const k of keys) obj[k](); return obj[keys[0]]; };',
    'const __name = (fn) => fn;',
    'const init_import_meta_url = () => {};',
    '',
  ].join('\n');
  const code = `${shim}\n${block}\nreturn { parseRedirects, MAX_STATIC_REDIRECT_RULES, MAX_DYNAMIC_REDIRECT_RULES };`;
  const loaded = new Function(code)();
  return {
    parseRedirects: loaded.parseRedirects,
    limits: {
      static: loaded.MAX_STATIC_REDIRECT_RULES,
      dynamic: loaded.MAX_DYNAMIC_REDIRECT_RULES,
    },
    source,
    meta,
  };
}

function exactRules(count, prefix = '/old') {
  return Array.from({ length: count }, (_, i) => `${prefix}-${i + 1} /about/ 301`);
}

function runScenario(id, title, rules, check) {
  const input = rules.join('\n') + '\n';
  const result = parser.parseRedirects(input);
  const observed = {
    validCount: result.rules.length,
    firstRule: result.rules[0] ?? null,
    lastRule: result.rules.at(-1) ?? null,
    invalid: result.invalid,
    contains: (from) => result.rules.some((rule) => rule.from === from),
  };
  const { pass, detail } = check(observed, result);
  return {
    id,
    title,
    inputLines: rules.length,
    inputPreview: rules.length <= 6 ? rules : [...rules.slice(0, 2), `... ${rules.length - 3} more ...`, rules.at(-1)],
    observed: {
      validCount: result.rules.length,
      firstRule: observed.firstRule,
      lastRule: observed.lastRule,
      checkedPathPresent: detail.path ? observed.contains(detail.path) : undefined,
      invalid: result.invalid,
    },
    expected: detail.expected,
    pass,
    explanation: detail.explanation,
  };
}

const { parseRedirects, limits, source, meta } = loadParser(CLI_PATH);
const parser = { parseRedirects };
const wranglerVersion = JSON.parse(fs.readFileSync(WRANGLER_PKG, 'utf8')).version;

const scenarios = [];
const checks = [];

function add(id, title, rules, assertions, explanation) {
  const scenario = runScenario(id, title, rules, (observed, result) => {
    const failures = assertions
      .map((a) => ({ ...a, ok: a.test(observed, result) }))
      .filter((a) => !a.ok);
    const last = observed.lastRule;
    return {
      pass: failures.length === 0,
      detail: {
        path: last ? last.from : undefined,
        expected: assertions.map((a) => a.label),
        explanation,
      },
    };
  });
  scenarios.push(scenario);
  checks.push({ id, pass: scenario.pass });
}

// 1. Baseline: a small static-first file keeps every rule.
add(
  'static-first-baseline',
  'A static-first file with a few exact and dynamic rules keeps all of them',
  ['/old /about/ 301', '/blog/* /articles/:splat 302', '/legacy/:slug /guides/:slug 301'],
  [
    { label: '3 valid rules', test: (o) => o.validCount === 3 },
    { label: 'no invalid rules', test: (o, r) => r.invalid.length === 0 },
  ],
  'Baseline: order is static first, then dynamic. All three rules parse.',
);

// 2. A wildcard first consumes one dynamic slot, and 100 exact rules after it overflow.
{
  const rules = ['/blog/* /articles/:splat 302', ...exactRules(100)];
  add(
    'wildcard-first-100-exact',
    'A wildcard on line 1 followed by 100 exact rules drops the last exact rule',
    rules,
    [
      { label: '100 valid rules (1 wildcard + 99 exact)', test: (o) => o.validCount === 100 },
      { label: '/old-99 is accepted', test: (o) => o.contains('/old-99') },
      { label: '/old-100 is dropped', test: (o) => !o.contains('/old-100') },
      {
        label: 'invalid entry reports the dynamic limit and remaining lines',
        test: (o, r) => r.invalid.some((e) => e.message.includes('Maximum number of dynamic rules supported is 100')),
      },
    ],
    'The wildcard counts as dynamic rule 1 and flips canCreateStaticRule to false. Every later exact rule is counted as dynamic. Rule 101 breaks the loop.',
  );
}

// 3. The same rules, reordered static-first, all survive.
{
  const rules = [...exactRules(100), '/blog/* /articles/:splat 302'];
  add(
    'static-first-100-exact',
    'The same 100 exact rules placed before the wildcard all survive',
    rules,
    [
      { label: '101 valid rules', test: (o) => o.validCount === 101 },
      { label: '/old-100 is accepted', test: (o) => o.contains('/old-100') },
      { label: 'no invalid rules', test: (o, r) => r.invalid.length === 0 },
    ],
    'While canCreateStaticRule is still true, exact rules use the 2,000 static budget. The trailing wildcard then uses one of the 100 dynamic slots.',
  );
}

// 4. A placeholder triggers the same switch as a splat.
{
  const rules = ['/products/:slug /items/:slug 301', ...exactRules(100)];
  add(
    'placeholder-first-100-exact',
    'A placeholder on line 1 also pushes later exact rules into the dynamic budget',
    rules,
    [
      { label: '100 valid rules', test: (o) => o.validCount === 100 },
      { label: '/old-99 is accepted', test: (o) => o.contains('/old-99') },
      { label: '/old-100 is dropped', test: (o) => !o.contains('/old-100') },
      {
        label: 'invalid entry reports the dynamic limit',
        test: (o, r) => r.invalid.some((e) => e.message.includes('Maximum number of dynamic rules supported is 100')),
      },
    ],
    'Placeholders (:slug) count as dynamic rules exactly like splats (*). One placeholder on line 1 collapses the static budget for everything below it.',
  );
}

// 5. Static limit.
{
  const rules = exactRules(2001, '/p');
  add(
    'static-limit-2001',
    'A file with 2001 exact rules and no dynamic rules keeps 2000',
    rules,
    [
      { label: '2000 valid rules', test: (o) => o.validCount === 2000 },
      { label: '/p-2000 is accepted', test: (o) => o.contains('/p-2000') },
      { label: '/p-2001 is dropped', test: (o) => !o.contains('/p-2001') },
      {
        label: 'invalid entry reports the static limit of 2000',
        test: (o, r) => r.invalid.some((e) => e.message.includes('Maximum number of static rules supported is 2000')),
      },
    ],
    'The 2,000 static limit applies only while no splat or placeholder has appeared.',
  );
}

// 6. Duplicate path and unsupported status code are rejected, default status is 302.
{
  const rules = ['/dup /about/ 301', '/dup /about/ 302', '/bad /about/ 418', '/default /about/'];
  add(
    'duplicate-status-and-default',
    'Duplicate paths and unsupported status codes are ignored; an omitted status becomes 302',
    rules,
    [
      { label: '2 valid rules', test: (o) => o.validCount === 2 },
      { label: '/dup keeps the first rule with status 301', test: (o, r) => r.rules.find((x) => x.from === '/dup')?.status === 301 },
      { label: '/bad (418) is rejected', test: (o) => !o.contains('/bad') },
      { label: '/default gets status 302', test: (o, r) => r.rules.find((x) => x.from === '/default')?.status === 302 },
      { label: 'invalid entries mention duplicate and valid status codes', test: (o, r) => r.invalid.length === 2 },
    ],
    'The first rule for a path wins; a second rule for the same path is ignored. Supported codes are 200, 301, 302, 303, 307 and 308; the default is 302.',
  );
}

const run = {
  capturedAt: new Date().toISOString(),
  environment: {
    node: process.version,
    platform: `${process.platform} ${process.arch}`,
    wrangler: wranglerVersion,
    parserSource: meta,
    limits,
    wranglerCliSha256: crypto.createHash('sha256').update(source).digest('hex'),
  },
  scope: 'Parser stage only, using parseRedirects() extracted verbatim from the pinned Wrangler bundle. No workerd runtime, HTTP server, or Cloudflare deploy is started by this script.',
  scenarios,
  checks,
  passed: checks.filter((c) => c.pass).length,
  total: checks.length,
  allPassed: checks.every((c) => c.pass),
};

fs.mkdirSync(RUNS_DIR, { recursive: true });
const outPath = path.join(RUNS_DIR, 'latest.json');
fs.writeFileSync(outPath, JSON.stringify(run, null, 2) + '\n');

for (const scenario of scenarios) {
  console.log(`${scenario.pass ? 'PASS' : 'FAIL'}  ${scenario.id}  (${scenario.observed.validCount} valid, ${scenario.observed.invalid.length} invalid)`);
}
console.log(`\n${run.passed}/${run.total} scenarios passed. Evidence written to ${path.relative(ROOT, outPath)}`);
if (!run.allPassed) {
  for (const scenario of scenarios.filter((s) => !s.pass)) {
    console.error(`\n${scenario.id} failed expectations:`, JSON.stringify(scenario.expected, null, 2));
  }
  process.exit(1);
}
