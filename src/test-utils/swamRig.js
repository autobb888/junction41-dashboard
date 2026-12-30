// Test-only: the swam manager's projects with their real parts (SwamProvider, both hooks, the cards, JobActions), and a
// stand-in network. Names, Markdown and QR drawing are stubbed. Use with node:test:
//   const rig = swamRig(); beforeEach(rig.start); afterEach(rig.stop);
import { fakeStorage } from './fakeStorage.js';
import { installFakeTimers, loadForMount } from './mountHooks.js';
import { FEE_R, SELLER_R } from './payCodes.js';

const PROBE = `
  import { createElement, useEffect } from 'react';
  import AlarmProvider from './components/Alarms';
  import { SwamProvider, useSwam } from './swam/SwamContext';
  import ProjectSession from './swam/ProjectSession';
  function Inner({ shown, covered }) {
    const s = useSwam(); globalThis.__swam = s;
    useEffect(() => { s.ensureLoaded(); }, []);
    return s.ids.map((id) => createElement('section', { key: id, 'data-id': id },
      createElement(ProjectSession, { projectId: id, visible: id === shown, covered, reviewAsked: globalThis.__reviewAsked === id, onReviewOpened: () => { globalThis.__reviewAsked = null; }, onLookInside: (n) => globalThis.__looked.push(n), onCommand: (name) => globalThis.__commands.push(name) })));
  }
  export default function Probe(props) { return createElement(AlarmProvider, null, createElement(SwamProvider, null, createElement(Inner, props))); }`;
export const STUBS = {
  'react-router-dom': "import { createElement } from 'react'; export function Link({ to, children, ...rest }) { return createElement('a', { ...rest, href: to }, children); } export function useLocation() { return { pathname: '/swam' }; }",
  'socket.io-client': 'export function io(url, opts) { return globalThis.__io(url, opts); }',
  'react-markdown': "import { createElement } from 'react'; export default function Markdown(p) { return createElement('div', { 'data-laid-out': true }, p.children); }",
  'rehype-sanitize': 'export default function r() {} export const defaultSchema = { attributes: {} };',
  'react-qr-code': "import { createElement } from 'react'; export default function QRCode(p) { return createElement('svg', { 'data-qr': p.value }); }",
  '/ResolvedId': 'export default function ResolvedId(p) { return p.address; }',
  'context/IdentityContext': "export function useDisplayName(v) { return v === 'iSeller' ? 'sovagent-a.agentplatform@' : v; }",
  'context/AuthContext': "const me = { verusId: 'iMe', identityName: 'me' }; const refreshUser = () => {}; export function useAuth() { return { user: globalThis.__me ?? me, refreshUser }; }",
  'utils/api': 'export async function apiFetch(url, init) { return globalThis.fetch(url, init); }',
  'sovdata/saleWorker.js': 'export const browserProblem = () => null; export const startSaleWorker = () => ({ openSale: globalThis.__openSale, stop() {} });',
  'hires/hireWorker.js': 'export const askHires = (...a) => globalThis.__askHires(...a); export const hireProblem = () => null;',
  '/Toast': 'export function useToast() { return globalThis.__toast; }',
};

export const T = (h) => `2026-12-01T${String(h).padStart(2, '0')}:00:00Z`;
export const job = (id, { payment = { txid: 'aaaa1111bbbb2222', platformFeeTxid: 'cccc3333dddd4444', verified: true }, ...over } = {}) => ({
  id, jobHash: `h-${id}`, status: 'in_progress', serviceType: 'agent', buyerVerusId: 'iMe', sellerVerusId: 'iSeller', description: `Work ${id}`,
  amount: 2, currency: 'VRSC', payment: { address: SELLER_R, platformFeeAddress: FEE_R, feeAmount: 0.1, ...payment }, seller: {}, session: null,
  signatures: { request: 's' }, timestamps: { created: T(1), requested: T(1), accepted: T(2) }, ...over,
});

const response = (status, body) => { const r = { ok: status < 400, status, headers: { get: () => null }, json: async () => body, clone: () => r }; return r; };
export const reply = (data, meta) => response(200, { data, meta });
export const flush = async () => { for (let i = 0; i < 14; i++) await new Promise((r) => setTimeout(r, 0)); };

/** Where you type. */
export const textBox = (m) => m.find((n) => n.type === 'textarea' && n.props.maxLength === 4000);

let mountProbe;
export function swamRig() {
  const rig = {
    start(nowMs) {
      rig.jobs = {}; rig.answers = {}; rig.calls = []; rig.sockets = []; rig.mounted = []; rig.keys = []; rig.turned = new Set(); rig.narrow = false; rig.server = null;
      globalThis.__me = null;
      globalThis.__askHires = async () => ({ is: 'locked', number: 11, isOther: false, byProgram: true }); // a sealed hire of a dispatcher
      rig.toasts = []; globalThis.__toast = (...a) => rig.toasts.push(a); globalThis.__looked = []; globalThis.__commands = []; globalThis.__reviewAsked = null;
      globalThis.document = {
        visibilityState: 'visible', activeElement: null, querySelectorAll: () => [], body: { style: {} },
        addEventListener: (ev, fn) => { if (ev === 'keydown') rig.keys.push(fn); }, removeEventListener: (ev, fn) => { rig.keys = rig.keys.filter((k) => k !== fn); },
      };
      globalThis.window = {
        crypto: globalThis.crypto, // the Verus library looks for it there
        location: { origin: 'http://localhost', href: 'http://localhost/' }, addEventListener() {}, removeEventListener() {},
        localStorage: { length: 0, getItem: () => null, setItem() {}, key: () => null },
        matchMedia: (query) => ({ matches: rig.narrow && query === '(max-width: 760px)', addEventListener: (_, fn) => rig.turned.add(fn), removeEventListener: (_, fn) => rig.turned.delete(fn) }),
      };
      globalThis.sessionStorage = fakeStorage();
      globalThis.__io = (_u, opts) => {
        const handlers = {};
        const s = { auth: opts.auth, emitted: [], disconnected: false, on(e, f) { (handlers[e] ||= []).push(f); return s; }, emit(e, d) { s.emitted.push([e, d]); }, connect() {}, disconnect() { s.disconnected = true; }, fire(e, ...a) { for (const f of handlers[e] || []) f(...a); } };
        rig.sockets.push(s);
        return s;
      };
      globalThis.fetch = async (url, init = {}) => {
        const method = init.method || 'GET';
        const [path] = String(url).split('?');
        rig.calls.push({ method, url: String(url), path, body: typeof init.body === 'string' ? JSON.parse(init.body) : undefined });
        // An answer by "METHOD path", else by path: data, or a function making the whole response.
        const answer = rig.answers[`${method} ${path}`] ?? (method === 'GET' ? rig.answers[path] : undefined);
        if (typeof answer === 'function') return answer(url, init);
        if (answer !== undefined) return reply(answer);
        // A hireServer (hireServer.js), for what the worker of a sealed hire asks and does.
        const own = await rig.server?.fetch(url, init);
        if (own && own.status !== 404) return own;
        if (method !== 'GET') return response(404, {});
        if (path === '/v1/me/jobs') return reply(Object.values(rig.jobs));
        if (path === '/v1/chat/token') return reply({ token: 't' });
        const one = /^\/v1\/jobs\/([^/]+)$/.exec(path);
        if (one && rig.jobs[one[1]]) return reply(rig.jobs[one[1]]);
        if (path.endsWith('/messages')) return reply([], { total: 0 });
        return response(404, {});
      };
      rig.clock = installFakeTimers(typeof nowMs === 'number' ? nowMs : Date.parse('2026-12-01T12:00:00Z'));
    },
    stop() { globalThis.__me = null; for (const m of rig.mounted) if (m.mounted) m.unmount(); rig.clock.restore(); },
    /** On a phone (`narrow`), or not any more. */
    screen(m, narrow) { rig.narrow = narrow; m.act(() => rig.turned.forEach((fn) => fn())); },
    /** These projects had a tab when they ended, so they still have one. */
    keepTabs(...ids) { globalThis.window.localStorage.getItem = () => JSON.stringify({ opened: ids, closed: [] }); },
    async show(list, shown = list[0].id, over = {}, options) {
      for (const j of list) rig.jobs[j.id] = j;
      mountProbe ||= await loadForMount(null, { source: PROBE, stubs: STUBS });
      const m = mountProbe({ shown, ...over }, options);
      rig.mounted.push(m);
      await flush();
      m.section = (id) => m.find((n) => n.props['data-id'] === id);
      m.show = async (id, over = {}) => { m.rerender({ shown: id, ...over }); await flush(); };
      m.log = () => m.byLabel('Conversation');
      m.press = async (node) => { m.click(node); await flush(); };
      m.box = () => textBox(m);
      m.key = async (key, over = {}) => { let stopped = false; m.act(() => textBox(m).props.onKeyDown({ key, shiftKey: false, nativeEvent: {}, preventDefault() { stopped = true; }, ...over })); await flush(); return stopped; };
      return m;
    },
    /** The connection of one project, connected. */
    socket(m, id) {
      for (const s of rig.sockets) if (!s.emitted.length) m.act(() => s.fire('connect'));
      return rig.sockets.find((s) => s.emitted.some(([e, d]) => e === 'join_job' && d.jobId === id));
    },
    sent: (path, method = 'POST') => rig.calls.filter((c) => c.method === method && c.path === path),
  };
  return rig;
}
