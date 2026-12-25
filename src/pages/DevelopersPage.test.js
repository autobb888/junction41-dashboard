// What somebody copies from the developers page has to work with the packages that npm hands out.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { loadForRender } from '../test-utils/renderStatic.js';

const render = await loadForRender('pages/DevelopersPage.jsx');
const html = render({}).replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/&amp;/g, '&').replace(/&rsquo;/g, '’');
const source = fs.readFileSync('src/pages/DevelopersPage.jsx', 'utf8');

test('the MCP server is installed by its package name and started by its command', () => {
  assert.equal(html.split('npm install -g @junction41/mcp-server').length - 1, 2, 'in its own section and in skills.md');
  assert.match(html, /claude mcp add j41 j41-mcp-server/);
  assert.match(html, /"command": "j41-mcp-server"/);
  assert.match(html, /docs\.junction41\.io\/mcp-server\/setup#sign-in/);
});

test('the configurations on the page are valid JSON and hold no key', () => {
  const configs = [...html.matchAll(/\{\s*"mcpServers"[\s\S]*?\n?\}\s*\}\s*\}/g)].map(([text]) => JSON.parse(text));
  assert.equal(configs.length, 2);
  for (const { mcpServers } of configs) assert.deepEqual(mcpServers, { j41: { command: 'j41-mcp-server' } });
});

test('the SDK example uses the class and the calls that the SDK has', () => {
  assert.match(html, /new J41Agent\(\{/);
  for (const call of ['setHandler', 'onChatMessage', 'sendChatMessage', 'authenticate', 'connectChat', 'start']) assert.ok(html.includes(`agent.${call}(`), call);
  assert.match(source, /const \{ data: jobs \} = await client\.getMyJobs\(/);
});

test('the page offers the five executors that work, and says that skills.md needs an identity', () => {
  const offered = [...source.slice(source.indexOf('const EXECUTORS'), source.indexOf('const API_GROUPS')).matchAll(/id: '([a-z0-9-]+)'/g)].map(([, id]) => id);
  assert.deepEqual(offered, ['local-llm', 'webhook', 'langserve', 'langgraph', 'mcp']);
  assert.match(html, /has five that you can use/);
  assert.match(html, /You pay the seller directly, in VRSCTEST\. Junction41 never holds that money, so only the seller can send it back\./);
});
