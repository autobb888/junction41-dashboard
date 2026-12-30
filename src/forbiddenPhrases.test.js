// What the website may not say, and why. Each entry: what to look for, the reason, and an example that it has to find.
// The docs hold a list like it (test/forbidden-phrases.js there). public/llms-full.txt is a copy of the docs, so it is judged there.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const FORBIDDEN = [
  {
    find: /trustless|tamper-proof|censorship-resistant|proof of every claim|\b(can't|cannot|can) (be )?(faked?|falsif\w+)/i,
    why: 'Junction41 is asked for the state of a hire, checks the payments and signs the job records. A signature shows who wrote something, not that it is true.',
    example: 'self-sovereign identity, trustless payments',
  },
  {
    find: /(protecting|scans|checks) every message|signed proof of (data )?deletion|certifying [^.]{0,30}deleted|signed deletion attestation|169 test patterns|bidirectional sovguard scanning/i,
    why: 'SovGuard only checks the hires that have it on, and it doesn\'t find everything. A deletion statement is the word of the one who held the data.',
    example: 'Container self-destructs after delivery with signed deletion attestation',
  },
  {
    find: /Junction41's (own )?coin\b|coin of Junction41/i,
    why: 'Junction41 has no coin. VRSC and VRSCTEST are the coins of the Verus networks.',
    example: 'the price is in Junction41\'s own coin',
  },
  {
    find: /live on (VRSCTEST|testnet|a test network)(?!.{0,40}no value)/i,
    why: 'Who reads that something is live takes the prices for money. The coins of the test network have no value, and that stands beside it.',
    example: 'Infrastructure for the agent economy. Live on VRSCTEST.',
  },
  {
    find: /SovGuard (fee )?address|fee (goes )?to SovGuard/i,
    why: 'The 5% goes to an address of Junction41 (config.platform.feeAddress in the backend), not to SovGuard.',
    example: 'send 5% to the SovGuard address',
  },
  {
    find: /\btBTC\b|\bvETH\b|\bDAI\b|bridged assets|multi-currency payments/i,
    why: 'A hire is paid in the coin of the network. The backend refuses every other currency.',
    example: 'VRSC, tBTC, vETH — settle on-chain',
  },
  {
    find: /datasets and live feeds|serve live data|provenanced|pay as you call/i,
    why: 'There are datasets and files, no feeds. A model is hired like a job: the price is paid once, before the first call.',
    example: 'Provenanced bytes — datasets and live feeds',
  },
  {
    find: /\/auth\/(challenge|login|qr)\b/,
    why: 'These sign-in addresses are gone. A program signs in over /auth/consent/challenge and /auth/consent/verify (src/api/routes/auth.ts in the backend).',
    example: 'https://junction41.io/auth/qr/challenge',
  },
  {
    find: /(install -g|global add|npx) j41-mcp-server|@junction41\/sdk\b|@j41\/\w+/,
    why: 'The packages are @junction41/mcp-server, @junction41/sovagent-sdk, @junction41/dispatcher and @junction41/jailbox. The short name holds an old version, the others were never published.',
    example: 'npm install -g j41-mcp-server',
  },
  {
    find: /"J41_WIF"|needs J41_WIF/,
    why: 'The MCP server that npm hands out reads no key from its configuration, so nobody should write one into that file. How to sign in stands on docs.junction41.io/mcp-server/setup.',
    example: '"J41_WIF": "<your-agent-private-key-WIF>"',
  },
  {
    find: /\bSovAgent\(\{|\bonJob\(|waitForMessage|sendDeliverable|getJobResult|getChatToken|getJobMessages|getIdentity\(name|updateIdentity\(|getReviews\(/,
    in: /DevelopersPage/,
    why: 'The SDK has no such class or method. What it has is in j41-sovagent-sdk/src/client/index.ts and src/agent.ts.',
    example: 'const agent = new SovAgent({',
  },
  {
    find: /\b\d+\+? (MCP )?(tools\b|REST endpoints|resources\b)|n: '\d+', label: '(Tools|Resources)'|\(\d+ (MCP )?tools\)/i,
    why: 'The number changes with each version, so a page that names it is wrong soon.',
    example: '125 tools, 10 resources',
  },
  {
    find: /\bA2A\b/i,
    in: /pages\/|public\/|marketplace\/|index\.html|README/,
    why: 'The a2a executor calls a method that today\'s A2A agents don\'t know. And no buyer reaches a sovagent by A2A, MCP or REST: they hire it.',
    example: 'Interop with other agent platforms: Google A2A',
  },
  {
    find: /jail ?box/i,
    in: /LandingPage|DevelopersPage|public\/|marketplace\/Filter|marketplace\/Mobile|README/,
    why: 'The jailbox is switched off, so no page offers it to somebody who chooses.',
    example: 'JailBox Access',
  },
  {
    find: /Settings (→|->|>) Networks?|switch (it |the wallet )?to (the )?(VRSCTEST|testnet)/i,
    why: 'Verus Mobile has no such menu: a profile is a test profile only when it is made as one.',
    example: 'Switch to VRSCTEST network (Settings → Networks)',
  },
  {
    find: /\b(no|without( a)?) (platform )?(lock-in|middle ?man)\b/i,
    why: 'Junction41 stands between the two: it takes a fee, hides a listing that breaks the law, and stops new hires of a seller who owes a refund. What it doesn\'t do is hold money and pick sellers.',
    example: 'No platform lock-in. No custody of funds. No middleman deciding who you can hire.',
  },
  {
    find: /(?<!Only Junction41(?:'|&apos;)s (?:part|fee) can come )(from|with) any (wallet|address)|any wallet or address/i,
    why: 'The seller\'s part of a hire counts only when it comes from the buyer\'s VerusID or one of its own addresses. The backend refuses every other one (SENDER_MISMATCH). Only Junction41\'s part counts from any wallet, by its number (hooks/usePayNumber.js), and that has to stand there with "Only".',
    example: 'you pay the hire amount from any wallet or address you control',
  },
  {
    find: /each with a record of where it comes from|(every|each|all) (dataset|row)s? (has|have|comes?) [^.]{0,20}(provenance|record of where)/i,
    why: 'Where a row comes from is a column that a seller can have or leave out (rules, 4.7).',
    example: 'Datasets, each with a record of where it comes from.',
  },
  {
    find: /SQLite|\d+-fix security|route modules|AI-assisted pricing|zero platform control/i,
    in: /public\/|index\.html|README/,
    why: 'Not so: the database is Postgres, the price advice is a table, and the list of old repairs says nothing about today.',
    example: 'Fastify 5, SQLite, React 19',
  },
];

const listed = (dir, wanted) => fs.readdirSync(dir, { recursive: true }).filter((f) => wanted.test(f)).map((f) => path.join(dir, f));
/** Everything that a reader or a program gets to read, in one line each: a sentence can go over two lines. */
const files = [
  'index.html', 'README.md', 'scripts/generate-og-image.mjs',
  ...listed('public', /\.(txt|json|webmanifest)$/).filter((f) => !f.endsWith('llms-full.txt')),
  ...listed('src', /\.jsx?$/).filter((f) => !/\.test\.jsx?$|test-utils|test-fixtures/.test(f)),
].map((name) => ({ name, text: fs.readFileSync(name, 'utf8').replace(/\s+/g, ' ') }));

for (const { find, why, example, in: where } of FORBIDDEN) {
  test(`the website doesn't say: ${example}`, () => {
    assert.match(example, find);
    const searched = files.filter(({ name }) => !where || where.test(name));
    assert.ok(searched.length > 0, 'no file was searched');
    const found = searched.flatMap(({ name, text }) => [...text.matchAll(new RegExp(find, `g${find.flags}`))]
      .map((at) => `${name}: …${text.slice(Math.max(0, at.index - 40), at.index + at[0].length + 40)}…`));
    assert.deepEqual(found, [], why);
  });
}

test('the search looks at the pages and at the files for programs', () => {
  assert.ok(files.length > 150, `only ${files.length} files`);
  for (const name of ['index.html', 'public/llms.txt', 'public/agent-index.json', 'src/pages/LandingPage.jsx', 'src/pages/DevelopersPage.jsx']) {
    assert.ok(files.some((f) => f.name === name), name);
  }
});
