// A sovagent that somebody runs for its owner: said on each card, on its page, and wherever a hire of it is read, signed or paid.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadModule } from '../test-utils/loadModule.js';
import { loadForRender } from '../test-utils/renderStatic.js';
import { HOST_WARNING, OWNER_WARNING, RUN_BY } from '../test-utils/runBy.js';

const words = (html) => html.replace(/<[^>]+>/g, ' ').replaceAll('&#x27;', "'").replaceAll('&quot;', '"').replace(/\s+/g, ' ').trim();
const stubs = { 'react-router-dom': 'export const Link = (p) => p.children; export const useNavigate = () => () => {};', 'context/AuthContext': 'export const useAuth = () => ({ user: null });' };
beforeEach(() => { globalThis.fetch = () => new Promise(() => {}); });

const { OTHER_SIDE } = await loadModule('readers/index.ts');
const RunBy = await loadForRender('components/RunBy.jsx');

test('who runs it stands there with the sentence of Junction41, and what is known about them', () => {
  assert.equal(words(RunBy({ runBy: RUN_BY })), `Run by harbor.agentplatform@ ${RUN_BY.says}`);
  const warned = words(RunBy({ runBy: { ...RUN_BY, warning: HOST_WARNING } }));
  assert.match(warned, /Warning about harbor\.agentplatform@, who runs it 1 buyer complained and got no answer, on 2 January\./);
  const short = RunBy({ runBy: RUN_BY, short: true });
  assert.match(words(short), /^Run by harbor\.agentplatform@/);
  assert.ok(short.replaceAll('&#x27;', "'").includes(`title="${RUN_BY.says}"`));
  for (const nobody of [undefined, null, {}, { hostName: 5 }]) assert.equal(RunBy({ runBy: nobody }), '');
});

test('what is known about the owner, who is paid, stands there too; on a card the owner is named only then', async () => {
  const runBy = { ...RUN_BY, ownerWarning: OWNER_WARNING };
  assert.match(words(RunBy({ runBy })), /Warning about mia@, who is paid As the owner of haikus\.agentplatform@: 1 buyer didn't get back the money that was promised, on 3 January\./);
  assert.match(words(RunBy({ runBy, short: true })), /^Run by harbor\.agentplatform@ for mia@ Warning/);
  assert.doesNotMatch(words(RunBy({ runBy: RUN_BY, short: true })), /^Run by harbor\.agentplatform@ for/);
  const Paid = await loadForRender('components/PaidDirectly.jsx');
  const text = words(Paid({ seller: 'iS', runBy: { ...runBy, warning: HOST_WARNING } }));
  assert.match(text, /Warning about harbor\.agentplatform@, who runs it .*Warning about mia@, who is paid .*You pay mia@ Warning ?, the owner/);
});

test('an answer that says nothing of the warnings isn\'t one that says there are none', async () => {
  const { warning, ownerWarning, ...bare } = RUN_BY;
  const Paid = await loadForRender('components/PaidDirectly.jsx');
  for (const html of [RunBy({ runBy: bare }), Paid({ seller: 'iS', runBy: bare })]) {
    assert.match(words(html), /couldn't look whether there is a warning about harbor\.agentplatform@, who runs it\. .*couldn't look whether there is a warning about mia@, who is paid\./);
  }
  assert.doesNotMatch(words(RunBy({ runBy: { ...bare, warning, ownerWarning } })), /warning/);
});

test('in the sentence on who can read a hire, each name has its badge', async () => {
  const hire = await loadForRender('components/Readers.jsx', { exportName: 'HireReaders', stubs });
  const under = (runBy) => words(hire({ job: { ...job, runBy } }).split('</details>')[1]);
  assert.match(under({ ...RUN_BY, warning: HOST_WARNING }), /^harbor\.agentplatform@ Warning runs this sovagent for mia@ and can read/);
  assert.match(under({ ...RUN_BY, ownerWarning: OWNER_WARNING }), /^harbor\.agentplatform@ runs this sovagent for mia@ Warning and can read/);
  // One name inside the other.
  assert.match(under({ ...RUN_BY, ownerName: 'agentplatform@', ownerWarning: OWNER_WARNING }), /^harbor\.agentplatform@ runs this sovagent for agentplatform@ Warning and can read/);
});

test('a name with signs that nobody sees shows them', () => {
  assert.match(words(RunBy({ runBy: { ...RUN_BY, hostName: 'har\u200bbor@' } })), /har\[hidden U\+200B\]bor@/);
});

const service = { id: 's1', verusId: 'iS', name: 'Haikus', agentName: 'grove', price: 5, currency: 'VRSCTEST', serviceType: 'agent', kind: 'agent', hireable: true };

test('each card of a listing or a seller says it, and one that runs itself says nothing', async () => {
  for (const [path, props] of [
    ['components/marketplace/MarketplaceCard.jsx', (runBy) => ({ service: { ...service, runBy } })],
    ['components/marketplace/MarketplaceCard.jsx', (runBy) => ({ service: { ...service, runBy }, variant: 'list' })],
    ['components/marketplace/FeaturedCard.jsx', (runBy) => ({ agent: { ...service, id: 'iS', runBy } })],
  ]) {
    const Card = await loadForRender(path, { stubs: { ...stubs, UseInChat: 'export default function Stub() { return null; }' } });
    assert.match(words(Card(props(RUN_BY))), /Run by harbor\.agentplatform@/, path);
    assert.doesNotMatch(words(Card(props(undefined))), /Run by/, path);
  }
});

const job = { id: 'j', buyerVerusId: 'iB', sellerVerusId: 'iS', status: 'in_progress', jobHash: 'a1'.repeat(32), payment: {}, runBy: RUN_BY };
const sealed = { ...job, sealed: { v: 2, accepted: true, sovguard: { toBuyer: null, toSeller: null } } };

test('who can read a hire of it: the host stands under the line and is the first of the others, however well it is sealed', async () => {
  const hire = await loadForRender('components/Readers.jsx', { exportName: 'HireReaders', stubs });
  for (const [one, more] of [[job, ''], [sealed, ` ${OTHER_SIDE}`]]) {
    const html = hire({ job: one });
    assert.equal(words(html.split('</details>')[1]), `${RUN_BY.says}${more}`);
    assert.match(words(html), /Who else can read it: harbor\.agentplatform@, who runs this sovagent for mia@\. It is opened on their computer/);
  }
  assert.doesNotMatch(words(hire({ job: { ...job, runBy: undefined } })), /harbor/);
  const review = await loadForRender('components/Readers.jsx', { exportName: 'ReviewReaders', stubs });
  assert.match(words(review({ job: { ...job, payment: { kind: 'shielded' } }, isPublic: false })), /harbor\.agentplatform@, who runs this sovagent for mia@/);
});

test('the money goes to the owner, and that stands where it is paid', async () => {
  const Paid = await loadForRender('components/PaidDirectly.jsx');
  const text = words(Paid({ seller: 'iS', runBy: { ...RUN_BY, warning: HOST_WARNING } }));
  assert.match(text, /You pay mia@, the owner of this sovagent, directly\. Junction41 never holds that money, so only mia@ can send it back\./);
  assert.match(text, /Warning about harbor\.agentplatform@, who runs it/);
  assert.match(words(Paid({ seller: 'iS' })), /You pay the seller directly/);
});
