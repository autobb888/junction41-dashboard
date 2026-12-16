import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import viteConfig from '../../vite.config.js';

// The browser may run WebAssembly in the sale worker and nowhere else. A worker's policy is the one its own file is
// served with, so nginx (the site) and Vite (dev and preview) each make an exception for that one file.
const WASM = "'wasm-unsafe-eval'";
const built = viteConfig({ mode: 'production' });
const workerFile = `/${built.worker.rollupOptions.output.entryFileNames.replace('[hash]', 'B-x_9zQ1')}`;

const conf = fs.readFileSync(new URL('../../nginx.conf', import.meta.url), 'utf8').replace(/^\s*#.*$/gm, '');
const locations = [...conf.matchAll(/location ([^{]+) \{([^}]*)\}/g)].map(([, match, body]) => ({ match, body }));
const policyOf = (body) => body.match(/add_header Content-Security-Policy (.*) always;/)?.[1];

test('Vite names the worker file so that nginx and the headers below can tell it', () => {
  assert.equal(workerFile, '/assets/sale-worker-B-x_9zQ1.js');
});

test('nginx: the sale worker alone may run WebAssembly', () => {
  const worker = locations.filter(({ body }) => body.includes('wasm-unsafe-eval'));
  assert.equal(worker.length, 1);
  assert.equal(conf.split('unsafe-eval').length - 1, 1, 'once in the whole file, so not in the normal policy');
  assert.equal(
    policyOf(worker[0].body),
    `"default-src 'none'; script-src 'self' ${WASM}; connect-src 'self' https://api.junction41.io"`,
  );

  // A regex location wins over the prefix /assets/. It takes the worker's file and no other.
  const [, pattern] = worker[0].match.match(/^~ (\S+)$/);
  const matches = (url) => new RegExp(pattern).test(url);
  assert.ok(matches(workerFile));
  for (const other of ['/', '/key-test', '/assets/index-B-x_9zQ1.js', '/assets/sale-worker-B-x_9zQ1.js.map', '/x/assets/sale-worker-a.js']) {
    assert.ok(!matches(other), other);
  }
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
  for (const [mode, hook, worker, normal] of [
    ['development', 'configureServer', '/src/sovdata/sale.worker.js?worker_file&type=module', "'self' 'unsafe-inline'"],
    ['production', 'configurePreviewServer', workerFile, "'self'"],
  ]) {
    assert.equal(policy(mode, hook, worker), inNginx);
    for (const url of ['/', '/key-test', '/assets/index-B-x_9zQ1.js', '/src/sovdata/workerCore.js', `/key-test?${workerFile}`]) {
      assert.equal(script(policy(mode, hook, url)), normal, url);
    }
  }
});
