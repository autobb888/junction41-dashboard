// Test-only: render a dashboard component to static HTML under node:test, with no DOM.
//
// esbuild (already a Vite dependency) bundles the component together with React and
// react-dom/server, so the JSX runs exactly as written. Modules named in `stubs` are replaced
// (for example the auth context). Effects never run and event handlers are not attached: this
// tests what a component renders for given props, not interactions.
import esbuild from 'esbuild';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const SRC_DIR = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

/**
 * Load `componentPath` (relative to src/, e.g. 'components/DisputeModal.jsx') and return
 * `render(props)`, which gives the static markup of its default export.
 * `stubs` maps a path suffix (matched against the import specifier) to a module's source.
 * `exportName`: the component's name in its file, if it isn't the default one.
 */
export async function loadForRender(componentPath, { stubs = {}, exportName = 'default' } = {}) {
  const entry = `
    import { createElement } from 'react';
    import { renderToStaticMarkup } from 'react-dom/server';
    import { ${exportName} as Component } from './${componentPath}';
    export function render(props) { return renderToStaticMarkup(createElement(Component, props)); }
  `;
  const stubKeys = Object.keys(stubs);
  const result = await esbuild.build({
    stdin: { contents: entry, resolveDir: SRC_DIR, loader: 'jsx' },
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'node',
    jsx: 'automatic',
    loader: { '.js': 'jsx' },
    define: { 'import.meta.env': '{"VITE_API_URL":""}', 'process.env.NODE_ENV': '"production"' },
    // react-dom/server requires node builtins; an ESM bundle needs a real require for them.
    banner: { js: "import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);" },
    logLevel: 'silent',
    plugins: [{
      name: 'test-stubs',
      setup(build) {
        build.onResolve({ filter: /.*/ }, (args) => {
          const key = stubKeys.find((k) => args.path.endsWith(k));
          return key ? { path: key, namespace: 'test-stub' } : undefined;
        });
        build.onLoad({ filter: /.*/, namespace: 'test-stub' }, (args) => ({ contents: stubs[args.path], loader: 'js' }));
      },
    }],
  });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dash-render-'));
  const file = path.join(dir, 'bundle.mjs');
  fs.writeFileSync(file, result.outputFiles[0].text);
  try {
    const mod = await import(pathToFileURL(file).href);
    return mod.render;
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
