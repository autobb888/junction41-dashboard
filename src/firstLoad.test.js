// What a first visit has to load before it shows anything: the start of the website, and the page at that address. The windows, the
// chat, codes to scan, data and its worker come when they are used. Everything that is imported at once counts, however deep it stands.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import process from 'node:process';
import fs from 'node:fs';
import { gzipSync } from 'node:zlib';
import esbuild from 'esbuild';

// `most`: a bound of ours in bytes, to notice when something large comes back in. The page of before had 620 kB in one piece.
const PAGES = {
  front: { file: 'src/pages/LandingPage.jsx', most: 190_000 },
  list: { file: 'src/pages/MarketplacePage.jsx', most: 200_000 },
  listing: { file: 'src/pages/AgentDetailPage.jsx', most: 235_000 },
};
const LATER = [
  'node_modules/recharts/', 'node_modules/react-markdown/', 'node_modules/react-qr-code/', 'node_modules/socket.io-client/',
  'src/components/AuthModal.jsx', 'src/components/HireModal.jsx', 'src/components/ApiEndpointPanel.jsx', 'src/components/Readers.jsx', 'src/components/datasets/DatasetHire.jsx', 'src/components/Chat.jsx', 'src/components/JobActions.jsx',
  'src/swam/SwamShell.jsx', 'src/sovdata/verusGlue.js', 'src/sovdata/workerCore.js', 'src/sovdata/openSale.js', 'src/pages/AdminDashboard.jsx', 'src/pages/DashboardPage.jsx',
];

const { metafile, outputFiles } = await esbuild.build({
  entryPoints: ['src/main.jsx', ...Object.values(PAGES).map(({ file }) => file)],
  bundle: true, splitting: true, format: 'esm', minify: true, write: false, metafile: true, outdir: 'out', jsx: 'automatic', logLevel: 'silent',
  loader: { '.js': 'jsx', '.wasm': 'file' }, external: ['*.css'],
  define: { 'import.meta.env': '{"VITE_API_URL":""}', 'process.env.NODE_ENV': '"production"' },
});

/** The files that `from` loads at once, by what it imports. */
function atOnce(list, from, found = new Set()) {
  if (found.has(from) || !list[from]) return found;
  found.add(from);
  for (const { path: next, kind } of list[from].imports) if (kind === 'import-statement') atOnce(list, next, found);
  return found;
}
const start = atOnce(metafile.inputs, 'src/main.jsx');

for (const [name, { file, most }] of Object.entries(PAGES)) {
  test(`the ${name}: its page isn't in the start, and the two load nothing that is only used later`, () => {
    assert.ok(start.size > 10 && !start.has(file), 'each page comes by itself');
    const all = [...start, ...atOnce(metafile.inputs, file)];
    assert.ok(all.length > start.size);
    assert.deepEqual(LATER.filter((one) => all.some((loaded) => loaded.includes(one))), []);
  });

  test(`the ${name}: less than ${most / 1000} kB of code, as it goes over the line`, () => {
    const outputOf = (entry) => Object.keys(metafile.outputs).find((out) => metafile.outputs[out].entryPoint === entry);
    const files = new Set([...atOnce(metafile.outputs, outputOf('src/main.jsx')), ...atOnce(metafile.outputs, outputOf(file))]);
    const bytes = outputFiles.filter((out) => files.has(path.relative(process.cwd(), out.path))).reduce((sum, out) => sum + gzipSync(out.contents).length, 0);
    assert.ok(bytes > 50_000 && bytes < most, `${bytes} bytes`);
  });
}

// The files have names of their own in each version, and a deploy takes the old ones away. A page that a browser kept from before
// would ask for files that are gone.
test('a browser asks for index.html anew each time, and the files that it names stay kept', () => {
  const conf = fs.readFileSync('nginx.conf', 'utf8');
  const [, page] = conf.match(/\n {4}location \/ \{([^}]*index\.html;[^}]*)\}/);
  assert.match(page, /^\s*expires -1;/m);
  assert.doesNotMatch(page, /add_header/, 'with one of its own it would lose the content rules above');
  assert.match(conf, /location \/assets\/ \{[^}]*expires 1y;/);
});
