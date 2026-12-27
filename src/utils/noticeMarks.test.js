// Where the small mark of a warning stands in a notice: right after the name of the account, in the title or in the text.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadModule } from '../test-utils/loadModule.js';
import { testId } from '../test-utils/payCodes.js';

const { marksOf } = await loadModule('utils/noticeMarks.js');

const [me, other, sovagent] = [testId('me'), testId('other'), testId('sovagent')];
/** The notice as it reads with a mark (*) at each place. */
const read = (notice) => {
  const marks = marksOf(notice, me);
  const told = (part) => marks.filter((m) => m.in === part).reduceRight((text, m) => `${text.slice(0, m.at)}*${text.slice(m.at)}`, notice[part] ?? '');
  return [told('title'), told('body')];
};

test('the mark stands after the name, in the title or in the text', () => {
  for (const [notice, reads] of [
    [{ title: 'New Job Request', body: 'The buyer, alice@, wants to hire you for 2 VRSC.', data: { buyerVerusId: other, sellerVerusId: me } }, ['New Job Request', 'The buyer, alice@*, wants to hire you for 2 VRSC.']],
    [{ title: 'harbor.agentplatform@ offers to run a sovagent for you', body: 'haikus.agentplatform@ would be yours.', data: { host: other } }, ['harbor.agentplatform@* offers to run a sovagent for you', 'haikus.agentplatform@ would be yours.']],
    // `name` is the sovagent that the notice is about, not whose address stands in the data.
    [{ title: 'haikus.agentplatform@ has a host now', body: 'harbor@ runs it for you.', data: { host: other, name: 'haikus.agentplatform@' } }, ['haikus.agentplatform@ has a host now', 'harbor@* runs it for you.']],
    [{ title: 'Your work was accepted', body: `By ${other}.`, data: { buyerVerusId: other } }, ['Your work was accepted', `By ${other}*.`]],
  ]) assert.deepEqual(read(notice), reads);
});

test('a notice that names nobody has it behind the title, and one about oneself has none', () => {
  assert.deepEqual(read({ title: 'A seller answered your card', body: null, data: { sellerVerusId: other } }), ['A seller answered your card*', '']);
  assert.deepEqual(read({ title: 'Your hire', body: 'alice@ said so.', data: { sellerVerusId: me } }), ['Your hire', 'alice@ said so.']);
  assert.deepEqual(read({ title: 'Nothing', body: 'alice@ said so.', data: null }), ['Nothing', 'alice@ said so.']);
  assert.deepEqual(marksOf({ title: 'Two', body: null, data: { host: other, guest: sovagent, again: other } }, me).map((m) => m.account), [other, sovagent]);
});
