#!/usr/bin/env node
// Fail-at-end local + CI quality gate for Point CAD / Theme CAD.
// Runs all verification steps without short-circuiting, prints a summary table,
// writes reports/check-summary.json, and appends to GITHUB_STEP_SUMMARY in CI.

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REPORTS_DIR = path.join(ROOT, 'reports');

const CHECKS = [
  {
    name: 'unit-tests',
    cmd: process.execPath,
    args: [
      '--test',
      'test/solver.test.mjs',
      'test/theme.test.mjs',
      'test/logger.test.mjs',
      'test/layout.test.mjs',
      'test/compliance.test.mjs',
      'theme-designer/test/expr.test.mjs',
      'theme-designer/test/interpolate.test.mjs',
    ],
  },
  {
    name: 'build-cli',
    cmd: process.execPath,
    args: ['scripts/build-cli.mjs'],
  },
  {
    name: 'theme-check',
    cmd: process.execPath,
    args: ['theme-designer/themecad.mjs', 'solve', 'theme-designer/ui-theme.themecad.js', '--strict', '--json'],
  },
  {
    name: 'build-docs',
    cmd: process.execPath,
    args: ['scripts/build-docs.mjs'],
  },
];

const results = [];
let allPassed = true;

for (const check of CHECKS) {
  console.log(`\n==> Running ${check.name}...`);
  const start = Date.now();
  const proc = spawnSync(check.cmd, check.args, {
    cwd: ROOT,
    stdio: 'inherit',
    env: process.env,
  });
  const durationMs = Date.now() - start;
  const ok = proc.status === 0;
  if (!ok) allPassed = false;
  results.push({
    name: check.name,
    status: ok ? 'pass' : 'fail',
    exitCode: proc.status ?? 1,
    durationMs,
  });
}

fs.mkdirSync(REPORTS_DIR, { recursive: true });
const summary = {
  generatedAt: new Date().toISOString(),
  nodeVersion: process.version,
  ok: allPassed,
  checks: results,
};
fs.writeFileSync(path.join(REPORTS_DIR, 'check-summary.json'), JSON.stringify(summary, null, 2) + '\n');

console.log('\n=== Check Summary ===');
for (const r of results) {
  const badge = r.status === 'pass' ? 'PASS' : 'FAIL';
  console.log(`  [${badge}] ${r.name.padEnd(14)} (${(r.durationMs / 1000).toFixed(2)}s)`);
}

if (process.env.GITHUB_STEP_SUMMARY) {
  const lines = [
    '### Point CAD Quality Gate Summary',
    '',
    '| Check | Status | Duration |',
    '| :--- | :---: | ---: |',
    ...results.map(
      (r) => `| \`${r.name}\` | ${r.status === 'pass' ? 'PASS' : 'FAIL'} | ${(r.durationMs / 1000).toFixed(2)}s |`
    ),
    '',
  ];
  fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, lines.join('\n'));
}

if (!allPassed) {
  for (const r of results.filter((x) => x.status !== 'pass')) {
    if (process.env.CI) {
      console.log(`::error::Quality gate "${r.name}" failed with exit code ${r.exitCode}`);
    }
  }
  process.exit(1);
}
