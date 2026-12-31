// Test-only: the page of a sealed hire in the swam manager with the real worker, a made-up server, seller and phone. Use with node:test:
//   const p = hirePage(); beforeEach(p.start); afterEach(p.stop);
import { dataSeller } from './dataSeller.js';
import { hireSeller } from './hireSeller.js';
import { hireServer, tinyLocks } from './hireServer.js';
import { hireTab, verusLib } from './hireTab.js';
import { idOf, wallet } from './phone.js';
import { STUBS, swamRig } from './swamRig.js';
import { tinyIdb } from './tinyIdb.js';

export const PERSON = idOf('a buyer');
export const ORDER = 'Translate the marmalade contract into Portuguese.';
const settle = async () => { for (let i = 0; i < 160; i++) await new Promise((r) => { setTimeout(r, 0); }); };

export function hirePage() {
  const rig = swamRig();
  const all = (test) => p.m.hosts().filter(test);
  const p = {
    rig, settle, STUBS, m: null, server: null, seller: null, hire: null, idb: null, locks: null,
    async start() {
      rig.start(Date.parse('2026-12-28T12:00:00Z'));
      p.seller = await hireSeller('a seller', { now: () => Math.floor(Date.now() / 1000) });
      p.server = hireServer({ person: PERSON, now: () => Date.now(), listings: { svc1: p.seller } });
      rig.server = p.server;
      [p.idb, p.locks] = [tinyIdb(), tinyLocks()];
      globalThis.__me = { verusId: PERSON, identityName: 'mia' };
    },
    stop: rig.stop,
    async restart() { rig.stop(); await p.start(); },
    /** The worker of one tab in this browser, or in the browser `box`. */
    async tab(box = p.idb) {
      const { ask } = await hireTab({ idb: box, locks: box === p.idb ? p.locks : tinyLocks(), now: () => Date.now() });
      globalThis.__askHires = ask;
      return ask;
    },
    async scan(name = 'the wallet') {
      const [requestId, request] = [...p.server.requests].at(-1);
      p.server.answer(requestId, wallet(await verusLib(), name).answer({ ...request, requestId }));
    },
    /** The key of this month, in this browser. */
    async withKey() {
      const ask = await p.tab();
      await ask('askKey', {});
      await p.scan();
      await ask('key', {});
      return ask;
    },
    async signed(ask, { ref }) {
      await p.server.phoneSigns('a buyer');
      const { jobId } = await ask('orderAt', { ref });
      p.hire = p.server.hires.get(jobId);
      await p.page();
    },
    /** An order that the phone signed, and its page. `helpers`: the two sums of its listing, and the buyer allows them unless `allows` is false. `kind`: 'computer' for a rented one, `text`: the order's words. */
    async ordered({ helpers, allows = true, kind, text = ORDER } = {}) {
      if (helpers || kind) p.server.listings.svc1 = p.seller = await hireSeller('a seller', { now: () => Math.floor(Date.now() / 1000), helpers, kind });
      const ask = await p.withKey();
      const which = { serviceId: 'svc1', seller: p.seller.id };
      await p.signed(ask, await ask('order', { ...which, draft: { text, day: '', time: '', helpers: helpers && allows ? helpers : null }, deadline: null, seen: await ask('seller', which) }));
    },
    /** The same for data or a skill of dataSeller.js: all of it, or what `question` asks for. */
    async bought(datasetId, question = { buy: 'whole' }) {
      p.server.listings.svc1 = p.seller = await dataSeller('a seller', { now: () => Math.floor(Date.now() / 1000) });
      const ask = await p.withKey();
      const which = { serviceId: 'svc1', seller: p.seller.id, item: { datasetId, isSkill: datasetId === 'tidy-notes', edition: p.seller.page(datasetId).edition }, question };
      await p.signed(ask, await ask('orderSale', { ...which, draft: { datasetId }, seen: await ask('salePrice', which) }));
    },
    /** And one that the seller took and that is paid. */
    async running(how) {
      await p.ordered(how);
      await p.seller.takes(p.hire);
      p.hire.paid();
      await p.news();
    },
    view: async () => (await (await p.server.fetch(`/v1/jobs/${p.hire.id}`)).json()).data,
    async page(box) {
      await p.tab(box);
      p.m = await rig.show([await p.view()]);
      await settle();
    },
    /** The page hears from Junction41 that something changed. */
    async news() {
      globalThis.__swam.setJob(await p.view());
      await settle();
    },
    async later(ms) { rig.clock.advance(ms); await settle(); },
    text: () => p.m.text().replace(/\s+/g, ' '),
    all,
    button: (name) => all((n) => n.type === 'button' && (p.m.textOf(n).trim() === name || n.props['aria-label'] === name)).at(-1),
    async press(name) {
      const it = p.button(name);
      if (!it) throw new Error(`no button "${name}": ${p.text()}`);
      if (it.props.disabled) throw new Error(`"${name}" is off`);
      p.m.click(it);
      await settle();
    },
    async type(words, node = p.m.box()) { p.m.act(() => node.props.onChange({ target: { value: words } })); await settle(); },
    /** The field with this label. */
    field(label) {
      const its = all((n) => n.type === 'label' && p.m.textOf(n).trim() === label).at(-1);
      return its && all((n) => n.props.id === its.props.htmlFor)[0];
    },
    codes: () => all((n) => n.props['data-qr']).map((n) => n.props['data-qr']),
    asked: (part) => rig.calls.filter((c) => c.url.includes(part)),
    alarms: () => all((n) => n.props.className === 'alarms').map((n) => p.m.textOf(n)).join(' '),
  };
  return p;
}
