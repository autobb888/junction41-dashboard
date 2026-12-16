// Copies the Verus library from the SDK: the WebAssembly file as it is, and its glue code, which is written for Node's
// `require`, wrapped in one function so that it can be imported. src/sovdata/pins.test.js checks both against their pins.
//
//   node scripts/make-verus-glue.mjs <path to j41-sovagent-sdk>/vendor/veruszsupport
import fs from 'node:fs';
import path from 'node:path';

const from = process.argv[2];
const to = path.join(import.meta.dirname, '..', 'src', 'sovdata');
const glue = fs.readFileSync(path.join(from, 'veruszsupport.js'), 'utf8');

fs.copyFileSync(path.join(from, 'veruszsupport_bg.wasm'), path.join(to, 'veruszsupport_bg.wasm'));
fs.writeFileSync(
  path.join(to, 'verusGlue.js'),
  `// Made by scripts/make-verus-glue.mjs: do not edit.\nexport function runGlue(exports, require, module, __dirname) {\n${glue}}\n`,
);
