// The states of an order in which something went wrong with a payment. Each is drawn as a person sees it: the badge, the
// card, the buttons, the payment that opens by itself and whatever else the job page says, for the buyer and for the
// seller. Then come the rules that hold for all of them: no two things on the page may contradict each other about money.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { fakeStorage } from '../test-utils/fakeStorage.js';
import { installFakeTimers, loadForMount } from '../test-utils/mountHooks.js';
import { codeOf } from '../test-utils/payCodes.js';
import { at, EVERY_STAGE, FEE_TX, NOW, OTHER_TX, PAID, saleJob, seen, SELLER_TX } from '../test-utils/saleJobs.js';
import { projectFromJob } from '../swam/project.js';
import { shortTime } from '../utils/date.js';
import { EXTRA_PAYMENT_MESSAGE } from '../utils/legPay.js';

const none = 'export default function Stub() { return null; }';
const STUBS = {
  'react-router-dom': `
    import { createElement } from 'react';
    const search = [new URLSearchParams(), () => {}];
    export function Navigate() { return null; }
    export function useParams() { return { id: 'j-sale' }; }
    export function useSearchParams() { return search; }
    export function Link(p) { return createElement('a', { href: p.to }, p.children); }`,
  'context/AuthContext': 'export function useAuth() { return { user: globalThis.__viewer }; }',
  'react-qr-code': "import { createElement } from 'react'; export default function QRCode(p) { return createElement('svg', { 'data-qr': p.value }); }",
  '/ReviewModal': none, '/DisputeTimeline': none, '/Chat': none, '/AuthenticityCard': none, '/DeletionAttestationView': none, '/ResolvedId': none,
  '/WorkspacePanel': none, '/GpuRentalAccess': none, '/AlertBanner': none, '/StrongLanguage': none, '/DisputeModal': none, '/DeliveryPanel': none,
  '/CompletePhoneSign': none, './CopyButton': none, './ExtensionPayGate': none, './SignCopyButtons': none,
  'lucide-react': ['AlertTriangle', 'Terminal', 'Lock', 'LockOpen'].map((n) => none.replace('default function Stub', `function ${n}`)).join('\n'),
};

let server, mounted, clock, load;
beforeEach(async () => {
  mounted = [];
  globalThis.window = { location: { origin: 'http://x', href: 'http://x/' }, scrollTo() {} };
  globalThis.document = { addEventListener() {}, removeEventListener() {}, visibilityState: 'visible', body: { style: {} } };
  globalThis.sessionStorage = fakeStorage();
  clock = installFakeTimers(NOW);
  globalThis.fetch = async (url) => {
    const path = String(url).replace(/^.*(?=\/v1)/, '');
    const data = path === '/v1/jobs/j-sale' ? server : path.includes('/payment-qr') ? codeOf(server, path) : null;
    return { ok: data !== null, status: data ? 200 : 404, headers: { get: () => null }, json: async () => ({ data }), clone() { return this; } };
  };
  load ??= await loadForMount('pages/JobDetailPage.jsx', { stubs: STUBS });
});
afterEach(() => { for (const m of mounted) if (m.mounted) m.unmount(); clock.restore(); });
const flush = async () => { for (let i = 0; i < 12; i++) await new Promise((r) => setTimeout(r, 0)); };

const CHOICES = /^(Pay\b|Cancel$|Confirm |Dispute$|View Dispute$|Respond )/;
/** The page as this person sees it: what it is called, the card's sentences and its notes about money, the buttons, and whether a code stands there to be paid. */
async function drawn(job, viewer) {
  globalThis.__viewer = { verusId: viewer, identityName: 'x' };
  server = job;
  const m = load({});
  mounted.push(m);
  await flush();
  const all = (is) => { const found = []; m.find((n) => { if (is(n)) found.push(m.textOf(n).replace(/\s+/g, ' ').trim()); return false; }); return found; };
  const words = m.find((n) => n.props.className === 'sale-words');
  return {
    title: all((n) => String(n.props.className).includes('badge whitespace-nowrap'))[0],
    says: m.textOf(words).replace(/\s+/g, ' ').trim(),
    money: all((n) => n.props.className === 'sale-money').join(' '),
    buttons: all((n) => n.type === 'button').filter((name) => CHOICES.test(name)),
    code: Boolean(m.find((n) => n.props?.['data-qr'])),
    page: m.text().replace(/\s+/g, ' '),
  };
}

const t = (minutes) => shortTime(at(minutes));
const UNTIL = t(40 + 24 * 60 - 5);
const KEPT = t(7 * 24 * 60 - 5);
const DEAD = { status: 'failed', failureReason: 'PAYMENT_DOUBLE_SPENT' };
const FEE = { platformFeeTxid: FEE_TX, platformFeeVerified: true, hireDead: true, part: 'seller' }; // the fee is here, the seller's part died
const NO_MORE = 'Junction41 takes no payment for this order any more.';
const REPAID = { txid: null, verified: false, ...FEE };
const NEVER = 'it was spent on something else, or the network never took it.';
const JUST = 'Just paid? Wait a minute: it shows up here.';
const SUPPORT = 'Ask support what becomes of it: order j-sale.';
const twice = (paymentConfirmed) => ({ paidTwice: [{ txid: OTHER_TX, part: 'seller', legId: 'hire2:x', amount: 0.0214, status: 'owed', refundTxid: null, paymentConfirmed, message: 'm' }] });
const stray = (legs = ['hire:j-sale'], reason = 'ambiguous') => ({ paymentAmbiguities: [{ txid: OTHER_TX, legs, reason }] });
const STRAY = `A payment arrived, and Junction41 can't tell which order it was for. Ask support, with this transaction.`;
const WAIT = `${STRAY} Don't pay again before support has answered. Transaction ${OTHER_TX}`;
const little = { payment: { underpaid: [{ txid: OTHER_TX, part: 'seller', amount: 0.01, message: 'Too little, to the buyer.', sellerMessage: 'Too little, to the seller.' }] } };
const QUEUE = "it is in your dispatcher's refund list. Send it from there (j41-dispatcher refunds approve), not by hand.";
const SECOND = `The buyer paid you twice by mistake. Once the second payment of 0.0214 VRSCTEST is confirmed, ${QUEUE}`;

// [what it is, the order, the buyer's page, the seller's]. A page: its name, what it says, and (left out: none) the notes about
// money, the buttons, and whether a code is there without a press.
const STATES = [
  // 1. A payment that died: spent on something else, or never taken into a block. Junction41 takes it off the order and asks for
  // it again, and the order fails only once its data is handed over.
  ['the seller\'s part died', saleJob('sealed', { payment: FEE }),
    { title: 'Payment failed', says: `Your data is ready and stored. Your payment to the seller failed: ${NEVER} Pay it once more before ${UNTIL}. Junction41's fee is here. ${JUST}`, buttons: ['Pay the seller'] },
    { title: 'Payment failed', says: `The data is ready and stored. The buyer's payment to you failed: ${NEVER} They can pay it once more before ${UNTIL}. Junction41's fee is here. There's nothing to press.` }],
  ['the fee died', saleJob('sealed', { payment: { txid: SELLER_TX, hireDead: true, part: 'fee' } }),
    { title: 'Payment failed', says: `Your data is ready and stored. Your payment of Junction41's fee failed: ${NEVER} Pay it once more before ${UNTIL}. The payment to the seller is here. ${JUST}`, buttons: ["Pay Junction41's fee"] },
    { title: 'Payment failed', says: `The data is ready and stored. The buyer's payment of Junction41's fee failed: ${NEVER} They can pay it once more before ${UNTIL}. The payment to you is here. There's nothing to press.` }],
  ['the fee died before the seller\'s part was paid', saleJob('sealed', { payment: { hireDead: true, part: 'fee' } }),
    { title: 'Payment failed', says: `Your data is ready and stored. Your payment of Junction41's fee failed: ${NEVER} Pay both parts before ${UNTIL}. ${JUST}`, buttons: ['Pay'] },
    { title: 'Payment failed', says: `The data is ready and stored. The buyer's payment of Junction41's fee failed: ${NEVER} They can pay both parts before ${UNTIL}. There's nothing to press.` }],
  ['the fee died and is paid again: nothing is wrong any more', saleJob('sealed', { payment: { hireDead: true, part: 'fee' }, paymentsSeen: [seen('fee')] }),
    { title: 'Ready to pay', says: `Your data is ready and stored. Pay before ${t(40)}. Junction41's fee is here, with 0 of 1 confirmation. The payment to the seller is still missing. ${JUST}`, code: true },
    { title: 'Waiting for the payment', says: `The data is ready and stored. The buyer can pay until ${t(40)}, and gets the data by itself then. Junction41's fee is here, with 0 of 1 confirmation. The payment to you is still missing. There's nothing to press.` }],
  ['the whole payment died', saleJob('sealed', { payment: { hireDead: true, part: null } }),
    { title: 'Payment failed', says: `Your data is ready and stored. A payment for this order failed: ${NEVER} Pay both parts before ${UNTIL}. ${JUST}`, buttons: ['Pay'] },
    { title: 'Payment failed', says: `The data is ready and stored. A payment for this order failed: ${NEVER} They can pay both parts before ${UNTIL}. There's nothing to press.` }],
  ['the whole payment died, and the fee is paid again', saleJob('sealed', { payment: { hireDead: true, part: null }, paymentsSeen: [seen('fee')] }),
    { title: 'Payment failed', says: `Your data is ready and stored. Your payment to the seller failed: ${NEVER} Pay it once more before ${UNTIL}. Junction41's fee is here, with 0 of 1 confirmation. ${JUST}`, buttons: ['Pay the seller'] },
    { title: 'Payment failed', says: `The data is ready and stored. The buyer's payment to you failed: ${NEVER} They can pay it once more before ${UNTIL}. Junction41's fee is here, with 0 of 1 confirmation. There's nothing to press.` }],
  ['died, and paid again', saleJob('sealed', { payment: { hireDead: true, part: null }, paymentsSeen: [seen('fee'), seen('labour')] }),
    { title: 'Payment arriving', says: "Both payments are here. The data is yours once they have 1 confirmation: 0 so far. Don't pay again." },
    { title: 'Payment arriving', says: "Both payments are here. The buyer gets the data by itself once they have 1 confirmation: 0 so far. There's nothing to press." }],
  ['died, and a second payment took its place', saleJob('sealed', { payment: { ...PAID, hireDead: true, part: 'seller' } }),
    { title: 'Payment arriving', says: "Both payments are here. The data is yours once they are confirmed. Don't pay again." },
    { title: 'Payment arriving', says: "Both payments are here. The buyer gets the data by itself once they are confirmed. There's nothing to press." }],
  ['died, and it is too late to pay again', saleJob('sealed', { sale: { payUntil: null }, payment: FEE }),
    { title: 'Payment failed', says: `Your data is ready and stored. Your payment to the seller failed: ${NEVER} ${NO_MORE} What has arrived is owed back to you once it ends. Junction41's fee is here.` },
    { title: 'Payment failed', says: `The data is ready and stored. The buyer's payment to you failed: ${NEVER} ${NO_MORE} It ends by itself. Junction41's fee is here.` }],
  ['died in the extra day', saleJob('expired', { payment: FEE }),
    { title: 'Payment failed', says: `Your payment to the seller failed: ${NEVER} Pay it once more before ${t(23 * 60 - 5)}. Junction41's fee is here. ${JUST}`, buttons: ['Pay the seller'] },
    { title: 'Payment failed', says: `The buyer's payment to you failed: ${NEVER} They can pay it once more before ${t(23 * 60 - 5)}. Junction41's fee is here. There's nothing to press.` }],
  ['died after the data was released', saleJob('released', { ...DEAD, sale: { payUntil: at(60) }, payment: REPAID }),
    { title: 'Payment failed', says: `Your data is released. Your payment to the seller failed: ${NEVER} Pay it once more before ${t(60)}. Junction41's fee is here. ${JUST}`, buttons: ['Pay the seller'] },
    { title: 'Payment failed', says: `The data is released to the buyer. The buyer's payment to you failed: ${NEVER} They can pay it once more before ${t(60)}. Junction41's fee is here. There's nothing to press.` }],
  ['died after the data was released, and no invoice is given', saleJob('released', { ...DEAD, payment: REPAID }),
    { title: 'Payment failed', says: `Your data is released. Your payment to the seller failed: ${NEVER} This order can't be paid another time. ${SUPPORT} Junction41's fee is here.` },
    { title: 'Payment failed', says: `The data is released to the buyer. The buyer's payment to you failed: ${NEVER} This order can't be paid another time. ${SUPPORT} Junction41's fee is here.` }],
  ['died after the data was released, and paid again', saleJob('released', { ...DEAD, payment: REPAID, paymentsSeen: [seen('labour')] }),
    { title: 'Payment arriving', says: "Your data is released. Both payments are here. They count once they have 1 confirmation: 0 so far. Don't pay again." },
    { title: 'Payment arriving', says: "The data is released to the buyer. Both payments are here. They count once they have 1 confirmation: 0 so far. There's nothing to press." }],
  ['died, and the buyer has confirmed', saleJob('released', { status: 'completed', payment: { ...PAID, hireDead: true, part: 'seller' } }),
    { title: 'Payment failed', says: `Your data is released. Your payment to the seller failed: ${NEVER} Don't pay again. ${SUPPORT}` },
    { title: 'Payment failed', says: `The data is released to the buyer. The buyer's payment to you failed: ${NEVER} ${SUPPORT}` }],
  ['died, and there is a dispute', saleJob('released', { status: 'disputed', payment: { ...PAID, hireDead: true, part: null } }),
    { title: 'Payment failed', says: `There is a dispute about this order. A payment for this order failed: ${NEVER} Don't pay again. ${SUPPORT} The seller hasn't answered the dispute yet.`, buttons: ['View Dispute'] },
    { title: 'Payment failed', says: `There is a dispute about this order. A payment for this order failed: ${NEVER} ${SUPPORT} You haven't answered the dispute yet.`, buttons: ['Respond to Dispute'] }],
  ['died, the buyer has confirmed, and the data is deleted', saleJob('released', { status: 'completed', sale: { partsDeletedAt: at(-30) }, payment: { ...PAID, hireDead: true, part: null } }),
    { title: 'Payment failed', says: `Junction41 deleted its copy of the data on ${t(-30)}. A payment for this order failed: ${NEVER} Don't pay again. ${SUPPORT}` },
    { title: 'Payment failed', says: `Junction41 deleted its copy of the data on ${t(-30)}. A payment for this order failed: ${NEVER} ${SUPPORT}` }],
  ['died, and beside it is a payment that fits nothing', saleJob('sealed', { payment: FEE, ...stray() }),
    { title: 'Payment unclear', says: `Your data is ready and stored. Your payment to the seller failed: ${NEVER} Junction41's fee is here.`, money: WAIT, buttons: ['Pay, if support says so'] },
    { title: 'Payment failed', says: `The data is ready and stored. The buyer's payment to you failed: ${NEVER} They can pay it once more before ${UNTIL}. Junction41's fee is here. There's nothing to press.` }],
  ['died before the data was ready', saleJob('hired', { payment: { hireDead: true, part: 'fee' } }),
    { title: 'Being prepared', says: `Waiting for the seller to get your data ready. Your payment of Junction41's fee failed: ${NEVER} You pay when your data is ready. If the seller doesn't answer by ${t(23 * 60)}, the order ends by itself.`, buttons: ['Cancel'] },
    { title: 'New order', says: `Your dispatcher checks this order and gets the data ready by itself. There's nothing to press. The buyer's payment of Junction41's fee failed: ${NEVER} Without an answer by ${t(23 * 60)} the order ends by itself.` }],
  ['died before the data was ready, and the other part is here', saleJob('hired', { payment: { txid: SELLER_TX, hireDead: true, part: 'fee' } }),
    { title: 'Being prepared', says: `Waiting for the seller to get your data ready. Your payment of Junction41's fee failed: ${NEVER} The payment to the seller is here already. It counts once the data is ready, and is owed back to you if the order ends before that. The rest is paid when your data is ready. If the seller doesn't answer by ${t(23 * 60)}, the order ends by itself.`, buttons: ['Cancel'] },
    { title: 'New order', says: `Your dispatcher checks this order and gets the data ready by itself. There's nothing to press. The buyer's payment of Junction41's fee failed: ${NEVER} Without an answer by ${t(23 * 60)} the order ends by itself.` }],
  ['died, and the order is over', saleJob('closed', { payment: { txid: SELLER_TX, hireDead: true, part: 'fee' } }),
    { title: 'Ended unpaid', says: `This order wasn't paid in full in time, so it ended on ${t(-120)}, and its data is deleted.`, money: `A payment for this order failed: ${NEVER} Only what has arrived comes back to you.` },
    { title: 'Ended unpaid', says: `The buyer didn't pay in full in time, so the order ended on ${t(-120)}, and its data is deleted.`, money: `A payment for this order failed: ${NEVER} You owe the buyer only what has arrived.` }],

  // 3. A part that was paid twice, while the order goes on. The second payment isn't confirmed yet.
  ...[['hired', 'Being prepared', 'New order', ['Cancel']], ['sealed', 'Ready to pay', 'Waiting for the payment', ["Pay Junction41's fee"], true], ['expired', 'Not paid in time', 'Not paid in time', ["Pay Junction41's fee"], true], ['released', 'Ready to open', 'Released', ['Confirm with Verus Mobile', 'Confirm with a command', 'Dispute']]]
    .map(([stage, title, theirs, buttons, code]) => [`${stage}, the seller paid twice`, saleJob(stage, { payment: { txid: SELLER_TX, ...twice(false) } }),
      { title, money: `You paid the seller twice. The second payment, 0.0214 VRSCTEST, comes back to you from the seller, once your payment is confirmed and they have approved it. You don't have to do anything. Transaction ${OTHER_TX}`, buttons: code ? [] : buttons, code },
      { title: theirs, money: SECOND }]),
  ['the seller paid twice, and the order is over', saleJob('closed', { payment: { ...PAID, ...twice(true) } }),
    { title: 'Ended unpaid', money: `You paid the seller twice. The second payment, 0.0214 VRSCTEST, comes back to you from the seller, once they have approved it. You don't have to do anything. Transaction ${OTHER_TX}` },
    { title: 'Ended unpaid', money: `The buyer paid you twice by mistake. You owe the buyer the second payment of 0.0214 VRSCTEST: ${QUEUE}` }],

  // A part that isn't paid in full doesn't count, so it is asked for as before. But nobody says that no payment has been seen.
  ['too little, before the data is ready', saleJob('hired', little),
    { title: 'Being prepared', says: `Waiting for the seller to get your data ready: you pay after that. If the seller doesn't answer by ${t(23 * 60)}, the order ends by itself.`, money: `Too little, to the buyer. Transaction ${OTHER_TX}`, buttons: ['Cancel'] },
    { title: 'New order', money: `Too little, to the seller. Transaction ${OTHER_TX}` }],
  ['too little', saleJob('sealed', little),
    { title: 'Ready to pay', says: `Your data is ready and stored. Pay before ${t(40)}. ${JUST}`, money: `Too little, to the buyer. Transaction ${OTHER_TX}`, code: true },
    { title: 'Waiting for the payment', money: `Too little, to the seller. Transaction ${OTHER_TX}` }],
  ...[['declined', 'Declined', 'Declined'], ['unanswered', 'Not answered', 'Not answered'], ['cancelled', 'Cancelled', 'Cancelled']].map(([stage, title, theirs]) => [`too little, and ${stage}`, saleJob(stage, little),
    { title, money: `Too little, to the buyer. Transaction ${OTHER_TX}` },
    { title: theirs, money: `Too little, to the seller. Transaction ${OTHER_TX}` }]),

  // 4. A payment that can't be matched.
  ['unmatched, with nothing else here', saleJob('sealed', stray()),
    { title: 'Payment unclear', says: 'Your data is ready and stored.', money: WAIT, buttons: ['Pay, if support says so'] },
    { title: 'Waiting for the payment', says: `The data is ready and stored. The buyer can pay until ${t(40)}, and gets the data by itself then. There's nothing to press.` }],
  ['unmatched, with the fee here', saleJob('sealed', { ...stray(), paymentsSeen: [seen('fee')] }),
    { title: 'Payment unclear', says: "Your data is ready and stored. Junction41's fee is here, with 0 of 1 confirmation.", money: WAIT, buttons: ['Pay, if support says so'] },
    { title: 'Waiting for the payment' }],
  ['unmatched, in the extra day', saleJob('expired', { ...stray(), paymentsSeen: [seen('fee')] }),
    { title: 'Payment unclear', says: `The hour to pay is over, but you can still get your data: both payments must be confirmed by ${t(23 * 60)}. Junction41's fee is here, with 0 of 1 confirmation.`, money: WAIT, buttons: ['Pay, if support says so'] },
    { title: 'Not paid in time' }],
  ['unmatched, after one that died', saleJob('sealed', { ...DEAD, payment: FEE, ...stray() }),
    { title: 'Payment unclear', says: `Your data is ready and stored. Your payment to the seller failed: ${NEVER} Junction41's fee is here.`, money: WAIT, buttons: ['Pay, if support says so'] },
    { title: 'Payment failed' }],
  ['unmatched, before the data is ready', saleJob('hired', stray()),
    { title: 'Being prepared', says: `Waiting for the seller to get your data ready. If the seller doesn't answer by ${t(23 * 60)}, the order ends by itself.`, money: WAIT, buttons: ['Cancel'] },
    { title: 'New order' }],
  ['unmatched, and declined', saleJob('declined', stray()),
    { title: 'Declined', says: "The seller declined this order: the edition that you ordered isn't there any more. Look at the dataset again in a few minutes, and order its current edition.", money: `${STRAY} Transaction ${OTHER_TX}` },
    { title: 'Declined' }],
  ['unmatched, and both parts are here', saleJob('sealed', { ...stray(), payment: PAID }),
    { title: 'Payment arriving', money: `${STRAY} Transaction ${OTHER_TX}` },
    { title: 'Payment arriving' }],
  ['a refund of the seller that is unmatched', saleJob('declined', { ...stray(['srefund:hire:j-sale']), payment: { txid: SELLER_TX } }),
    { title: 'Declined' },
    { title: 'Declined', money: `A payment of yours arrived, and Junction41 can't tell what it was for. Don't send it again: ask support, with this transaction. Transaction ${OTHER_TX}` }],
  ['a refund after a dispute that is unmatched', saleJob('declined', { ...stray(['refund:j-sale']), payment: { txid: SELLER_TX } }),
    { title: 'Declined' },
    { title: 'Declined', money: `A payment of yours arrived, and Junction41 can't tell what it was for. Don't send it again: ask support, with this transaction. Transaction ${OTHER_TX}` }],
  ['one for a part that is paid already', saleJob('sealed', { ...stray(['hire:j-sale'], 'extra'), payment: { platformFeeTxid: FEE_TX } }),
    { title: 'Ready to pay', money: `${EXTRA_PAYMENT_MESSAGE} Transaction ${OTHER_TX}`, code: true },
    { title: 'Waiting for the payment' }],
];

for (const [name, job, forBuyer, forSeller] of STATES) {
  test(`${name}: the badge, the card, its buttons and the banner`, async () => {
    for (const [viewer, { title, says, money = '', buttons = [], code = false }] of [['iMe', forBuyer], ['iSeller', forSeller]]) {
      const is = await drawn(job, viewer);
      assert.deepEqual({ title: is.title, says: is.says, money: is.money, buttons: is.buttons, code: is.code }, { title, says: says ?? is.says, money, buttons, code }, viewer);
    }
  });
}

const PAYS = /^Pay( the seller| Junction41's fee)?$/;
test('no two things on the page contradict each other about money', async () => {
  const seenTwice = [...STATES, ...EVERY_STAGE.map((stage) => [stage, saleJob(stage)])];
  for (const [name, job] of seenTwice) {
    const me = await drawn(job, 'iMe');
    const project = projectFromJob(job);
    const asked = me.code || me.buttons.some((b) => PAYS.test(b)) || /\bPay (it|both|before)\b/.test(me.page) || /^Pay/.test(project.needs?.label ?? '');
    if (/Don't pay again|can't be paid|takes no payment|nothing left to pay/.test(me.page)) assert.equal(asked, false, `${name}: asks for a payment, and advises against it`);
    if (asked) assert.ok(me.code || me.buttons.some((b) => PAYS.test(b)), `${name}: asks for a payment, and gives no way`);
    if (/No payment has been seen/.test(me.page)) assert.doesNotMatch(me.page, /A payment |Too little|Transaction [0-9a-f]{64}| is here/, name);
    assert.equal(project.stateName, me.title, `${name}: the list calls it the same`);
    const them = await drawn(job, 'iSeller');
    for (const { page } of [me, them]) {
      assert.doesNotMatch(page, /This job is not paid|Pay once more; it must confirm|re-payment|Payment pending/, `${name}: the banner of other work`);
      if (!/ended|declined|cancelled/i.test(page)) assert.doesNotMatch(page, /order is over|which is over/, `${name}: it goes on`);
    }
    assert.ok(!them.code && !them.buttons.some((b) => b.startsWith('Pay')), `${name}: the seller pays nothing`);
    assert.doesNotMatch(them.page, /\bPay |Don't pay/, name);
  }
});
