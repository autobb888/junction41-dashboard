// The address that a seller or a brand gives is a link that says where it leads, on every page that has one.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { loadForMount } from '../test-utils/mountHooks.js';
import { leadsTo } from '../utils/leadsTo.js';

const read = (file) => fs.readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');

test('where an address leads: its host, and nothing for one that has a name or a password in it', () => {
  assert.deepEqual(leadsTo('https://Boats.example/a b'), { href: 'https://boats.example/a%20b', host: 'boats.example' });
  assert.equal(leadsTo('http://boats.example:8080').host, 'boats.example:8080');
  assert.equal(leadsTo('https://b\u043eats.example').host, 'xn--bats-55d.example');
  for (const bad of ['https://someone@boats.example', 'https://a:b@boats.example/', 'https:/\\someone@boats.example', 'javascript:alert(1)', 'ftp://boats.example', 'boats.example', '/jobs', '', null, undefined, {}]) assert.equal(leadsTo(bad), null, String(bad));
});

test('what is no address of a website is words and no link of any kind', async () => {
  const mount = await loadForMount('components/AwayLink.jsx');
  for (const address of ['javascript:alert(1)', 'data:text/html,hi', 'https://a:b@boats.example', '/jobs', null]) {
    const m = mount({ address, words: 'Boats' });
    assert.deepEqual([m.hosts().length, m.text().trim()], [0, 'Boats'], String(address));
    m.unmount();
  }
  const m = mount({ address: 'https://boats.example', words: 'Boats' });
  assert.equal(m.hosts().filter((n) => n.type === 'a').length, 1);
});

test('a card shows the host of the website', async () => {
  const mount = await loadForMount('components/marketplace/MarketplaceCard.jsx', { stubs: {
    'react-router-dom': "import { createElement } from 'react'; export const useNavigate = () => () => {}; export const Link = (p) => createElement('a', { href: p.to }, p.children);",
    '/UseInChat': 'export default () => null;', '/WarningBadge': 'export default () => null;',
  } });
  for (const variant of ['grid', 'list']) for (const kind of ['agent', 'data']) {
    const draw = (website) => mount({ variant, service: { id: 's', verusId: 'iSeller', name: 'Boats', agentName: 'Boats', kind, price: 1, currency: 'VRSC', website } });
    const away = (m) => m.hosts().filter((n) => n.type === 'a' && n.props.target === '_blank').map((n) => [n.props.href, m.textOf(n).trim(), n.props.rel]);
    assert.deepEqual(away(draw('https://boats.example/all?x=other.example')), [['https://boats.example/all?x=other.example', 'boats.example', 'noopener noreferrer nofollow']], `${variant} ${kind}`);
    const odd = draw('https://someone@boats.example/');
    assert.ok(!odd.hosts().some((n) => n.type === 'a' && !n.props.href.startsWith('/')), `${variant} ${kind}`);
    assert.doesNotMatch(odd.text(), /someone/);
  }
});

test('a seller of data: where the website is their program its address stands in place of the text, any other website is a link beside it', async () => {
  const mount = await loadForMount('components/marketplace/MarketplaceCard.jsx', { stubs: {
    'react-router-dom': "import { createElement } from 'react'; export const useNavigate = () => () => {}; export const Link = (p) => createElement('a', { href: p.to }, p.children);",
    '/UseInChat': 'export default () => null;', '/WarningBadge': 'export default () => null;',
  } });
  const draw = (door) => mount({ service: { id: 's', verusId: 'iSeller', name: 'Tides', description: 'Every tide.', kind: 'data', price: 1, currency: 'VRSC', website: 'https://tides.example/shop', ...door } });
  for (const [door, hasText] of [[{}, false], [{ door: 'https://tides.example' }, false], [{ door: 'https://program.example/j41' }, true], [{ door: null }, true]]) {
    const m = draw(door);
    assert.equal(/Every tide\./.test(m.text()), hasText, JSON.stringify(door));
    assert.match(m.text(), /tides\.example/);
    assert.doesNotMatch(m.text(), /program\.example/, 'nobody visits a program');
  }
});

// A link that leaves this website goes through AwayLink, unless this website wrote its address itself.
const OWN = {
  'components/AwayLink.jsx': 'the link itself',
  'components/skills/FreeSkill.jsx': 'a button that leads to a file on the seller\'s computer; the host stands beside it',
  'components/datasets/SaleParts.jsx': 'files that the browser made itself, to be saved',
  'components/packs/SoldPacks.jsx': 'the host is its whole text',
};
test('no page draws the link of somebody else in its own way', () => {
  const files = fs.readdirSync(new URL('..', import.meta.url), { recursive: true }).filter((f) => f.endsWith('.jsx'));
  const odd = files.filter((f) => !OWN[f] && /href=\{(?:\w+\.)*(?:website|url|site|source_url|freeAt|homepage)\}/.test(read(f).replace(/href=\{(?:card)\.url\}/g, '')));
  assert.deepEqual(odd, []);
});

test('a seller\'s page shows the host of the website, and the picture says nothing about who looks', async () => {
  assert.match(read('pages/AgentDetailPage.jsx'), /leadsTo\(agent\.website\) && \(\s*<AwayLink\s+address=\{agent\.website\}/);
  const mount = await loadForMount('components/AgentAvatar.jsx');
  const picture = (avatarUrl) => { const m = mount({ name: 'Boats', verusId: 'iSeller', avatarUrl }); return { m, img: m.find((n) => n.type === 'img') }; };
  const { m, img } = picture('https://boats.example/me.png');
  assert.deepEqual([img.props.src, img.props.referrerPolicy, img.props.loading], ['https://boats.example/me.png', 'no-referrer', 'lazy']);
  m.act(() => img.props.onError({ target: {} }));
  assert.equal(m.find((n) => n.type === 'img'), undefined);
  assert.match(m.text(), /B/, 'one that doesn\'t come leaves the letters');
  for (const odd of ['https://a:b@boats.example/me.png', 'javascript:alert(1)', null]) assert.equal(picture(odd).img, undefined, String(odd));
});
