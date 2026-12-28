import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import viteConfig from '../../vite.config.js';

// The browser may run WebAssembly in the two workers that hold keys and nowhere else. A worker's policy is the one its own file is
// served with, so nginx (the site) and Vite (dev and preview) each make an exception for those two files.
const WASM = "'wasm-unsafe-eval'";
const built = viteConfig({ mode: 'production' });
const fileOf = (name) => `/${built.worker.rollupOptions.output.entryFileNames({ name }).replace('[hash]', 'B-x_9zQ1')}`;
const WORKERS = { 'sovdata/sale.worker': fileOf('sale.worker'), 'hires/hire.worker': fileOf('hire.worker') };
const NO_WORKERS = ['/', '/key-test', '/assets/index-B-x_9zQ1.js', '/assets/sale-worker-B-x_9zQ1.js.map', '/x/assets/sale-worker-a.js', '/assets/other-worker-a.js', '/assets/hire-worker-a.js/x'];

const conf = fs.readFileSync(new URL('../../nginx.conf', import.meta.url), 'utf8').replace(/^\s*#.*$/gm, '');
const locations = [...conf.matchAll(/location ([^{]+) \{([^}]*)\}/g)].map(([, match, body]) => ({ match, body }));
const policyOf = (body) => body.match(/add_header Content-Security-Policy (.*) always;/)?.[1];

test('Vite names the worker files so that nginx and the headers below can tell them', () => {
  assert.deepEqual(Object.values(WORKERS), ['/assets/sale-worker-B-x_9zQ1.js', '/assets/hire-worker-B-x_9zQ1.js']);
  for (const file of Object.keys(WORKERS)) assert.ok(fs.existsSync(new URL(`../${file}.js`, import.meta.url)), file);
});

test('nginx: the two workers alone may run WebAssembly', () => {
  const worker = locations.filter(({ body }) => body.includes('wasm-unsafe-eval'));
  assert.equal(worker.length, 1);
  assert.equal(conf.split('unsafe-eval').length - 1, 1, 'once in the whole file, so not in the normal policy');
  assert.equal(
    policyOf(worker[0].body),
    `"default-src 'none'; script-src 'self' ${WASM}; connect-src 'self' https://api.junction41.io"`,
  );

  // A regex location wins over the prefix /assets/. It takes the workers' files and no other.
  const [, pattern] = worker[0].match.match(/^~ (\S+)$/);
  const matches = (url) => new RegExp(pattern).test(url);
  for (const file of Object.values(WORKERS)) assert.ok(matches(file), file);
  for (const other of NO_WORKERS) assert.ok(!matches(other), other);
});

test('nginx: a location that adds a header of its own names a policy, because it loses the one above it', () => {
  const own = locations.filter(({ body }) => body.includes('add_header'));
  assert.deepEqual(own.map(({ body }) => Boolean(policyOf(body))), own.map(() => true));
  assert.equal(policyOf(locations.find(({ match }) => match === '/assets/').body), '$csp_header');
});

test('vite dev and vite preview make the same one exception', () => {
  const policy = (mode, hook, url) => {
    const headers = {};
    const server = { middlewares: { use: (handler) => handler({ url }, { setHeader: (k, v) => { headers[k] = v; } }, () => {}) } };
    viteConfig({ mode }).plugins.flat().find(({ name }) => name === 'security-headers')[hook](server);
    return headers['Content-Security-Policy'];
  };
  const script = (csp) => csp.match(/script-src ([^;]*)/)[1];
  const inNginx = policyOf(locations.find(({ body }) => body.includes(WASM)).body).slice(1, -1);
  for (const [mode, hook, workers, normal] of [
    ['development', 'configureServer', Object.keys(WORKERS).map((file) => `/src/${file}.js?worker_file&type=module`), "'self' 'unsafe-inline'"],
    ['production', 'configurePreviewServer', Object.values(WORKERS), "'self'"],
  ]) {
    for (const worker of workers) assert.equal(policy(mode, hook, worker), inNginx, worker);
    for (const url of [...NO_WORKERS, '/src/sovdata/workerCore.js', '/src/hires/core.js', ...workers.map((worker) => `/key-test?${worker}`)]) {
      assert.equal(script(policy(mode, hook, url)), normal, url);
    }
  }
});
