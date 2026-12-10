import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

// Authenticity follow-up (the 12-10 re-review, out-of-scope note 1): the CI workflow cached and installed with yarn
// (`cache: 'yarn'`, `yarn install --frozen-lockfile`) while the repo tracks only package-lock.json, so on GitHub the job
// would fail at setup and the unit-test step, with the cross-repo drift guards in it, would never run. These checks keep
// the workflow on the package manager whose lock file the repo has, and keep the test step from passing on zero tests.
// Comment lines dropped: only what runs is checked.
const ci = fs.readFileSync('.github/workflows/ci.yml', 'utf8').split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');

test('CI caches and installs with npm, the lock file the repo tracks', () => {
  assert.ok(fs.existsSync('package-lock.json'), 'package-lock.json is the tracked lock file');
  assert.ok(!fs.existsSync('yarn.lock') && !fs.existsSync('pnpm-lock.yaml'), 'one lock file only');
  assert.match(ci, /^\s*cache: 'npm'$/m);
  assert.match(ci, /^\s*- run: npm ci$/m);
  assert.doesNotMatch(ci, /\byarn\b/);
  // the Docker image builds from the same lock file
  assert.match(fs.readFileSync('Dockerfile', 'utf8'), /COPY package\.json package-lock\.json \.\/\nRUN npm ci/);
});

test('CI runs every unit test and fails when none ran or any failed', () => {
  const step = ci.slice(ci.indexOf('- name: Unit tests'), ci.indexOf('- name: Vite build'));
  assert.match(step, /shell: bash/, 'bash on GitHub runs with -e and pipefail');
  assert.match(step, /node --test /, 'node --test with no path: every *.test.js outside node_modules');
  assert.match(step, /grep -Eq '\^# pass \[1-9\]'/, 'at least one test passed');
  assert.match(step, /grep -q '\^# fail 0\$'/, 'no test failed');
  assert.ok(ci.indexOf('- name: Unit tests') < ci.indexOf('- name: Vite build'), 'the tests run before the build');
});
