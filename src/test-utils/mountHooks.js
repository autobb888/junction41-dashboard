// Test-only: mount a dashboard component with working hooks and no DOM, then drive it (read its
// text, click a button, type into an input, fire timers, re-render with new props).
//
// renderStatic.js covers what a component renders for given props; it runs no effects and attaches
// no handlers. React's own reconciler needs a DOM, and there is none here (no jsdom). So this is a
// small stand-in, not React: esbuild bundles the component with `react` and `react/jsx-runtime`
// replaced by a stub. The harness calls function components itself and keeps each one's hook slots
// (useState, useRef, useMemo, useCallback, useId, useContext) by its position in the tree. Effects
// run after each render in React's order (layout effects before the rest, a child's before its parent's, cleanups
// before new effects), and every cleanup runs on unmount. setState re-renders synchronously, batched inside act(). It is enough for the small
// components it is used on.
import esbuild from 'esbuild';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const SRC_DIR = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

const REACT_STUB = `
const H = () => globalThis.__mountHooks;
export const Fragment = Symbol.for('mountHooks.fragment');
export const StrictMode = Fragment;
function el(type, props, key) { return { $$mh: true, type, props: props || {}, key: key ?? null }; }
export function createElement(type, config, ...children) {
  const props = { ...(config || {}) };
  const key = props.key; delete props.key; delete props.ref;
  if (children.length === 1) props.children = children[0];
  else if (children.length > 1) props.children = children;
  return el(type, props, key);
}
export const jsx = (type, props, key) => el(type, props, key);
export const jsxs = jsx;
export const jsxDEV = jsx;
export const useState = (i) => H().useState(i);
export const useEffect = (f, d) => H().useEffect(f, d);
export const useLayoutEffect = (f, d) => H().useLayoutEffect(f, d);
export const useRef = (v) => H().useRef(v);
export const useMemo = (f, d) => H().useMemo(f, d);
export const useCallback = (f, d) => H().useMemo(() => f, d);
export const useContext = (c) => H().useContext(c);
export const useId = () => H().useId();
export function useSyncExternalStore(subscribe, read) {
  const [, draw] = useState(0);
  useEffect(() => subscribe(() => draw((n) => n + 1)), [subscribe]);
  return read();
}
export function createContext(def) { const c = { $$context: true, _default: def }; c.Provider = { $$provider: c }; return c; }
export const forwardRef = (render) => function ForwardRef(props) { return render(props, null); };
export const memo = (c) => c;
// Class components: only drawn (no lifecycle), and an error boundary draws what it shows instead of what threw.
export class Component { constructor(props) { this.props = props; this.state = {}; } setState() {} }
Component.prototype.isReactComponent = {};
export const PureComponent = Component;
export const startTransition = (fn) => fn();
// A part that comes later: what it throws while it is on its way is caught by the Suspense around it (Mounted.expand).
export const Suspense = Symbol.for('mountHooks.suspense');
export function lazy(load) {
  let made, failed, coming;
  return function Lazy(props) {
    if (made) return el(made, props);
    if (failed) throw failed.error;
    coming ??= load().then((module) => { made = module.default; }, (error) => { failed = { error }; });
    throw { $$waits: coming };
  };
}
const kids = (c) => (Array.isArray(c) ? c.flat(Infinity) : c == null ? [] : [c]);
export const Children = { forEach: (c, f) => kids(c).forEach(f), map: (c, f) => kids(c).map(f), toArray: (c) => kids(c).filter((x) => x != null && typeof x !== 'boolean'), count: (c) => kids(c).length };
export const isValidElement = (x) => Boolean(x && x.$$mh);
export const cloneElement = (e, props) => ({ ...e, props: { ...e.props, ...props } });
export default { Children, Component, PureComponent, startTransition, Suspense, lazy, Fragment, StrictMode, createElement, useState, useEffect, useLayoutEffect, useRef, useMemo, useCallback, useContext, useId, useSyncExternalStore, createContext, forwardRef, memo, isValidElement, cloneElement };
`;

const FRAGMENT = Symbol.for('mountHooks.fragment');
const SUSPENSE = Symbol.for('mountHooks.suspense');

function depsChanged(prev, next) {
  if (!prev || !next) return true;
  if (prev.length !== next.length) return true;
  return next.some((d, i) => !Object.is(d, prev[i]));
}

/**
 * The focus, for a test that asks for it (`mount(props, { focus: true })`). Every drawn element gets a stand-in, known by its
 * place in the tree, that `ref` points to. As in a browser the focus falls to document.body when its element goes, is
 * disabled or hidden, and Tab goes to the next one that takes it, also out of the component.
 */
class Focus {
  constructor(mounted) {
    this.mounted = mounted;
    this.places = new WeakMap(); // host → its place
    this.elements = new Map(); // place → its stand-in
    this.refs = new Set();
    this.scrolled = []; // the places that were scrolled into view
    globalThis.document.getElementById = (id) => [...this.elements.values()].find(({ host }) => host.props.id === id) ?? null;
    globalThis.Node ??= { DOCUMENT_POSITION_PRECEDING: 2, DOCUMENT_POSITION_FOLLOWING: 4 };
  }

  element(at) {
    const order = () => [...this.elements.keys()];
    const el = {
      at,
      style: {},
      get tagName() { return el.host.type.toUpperCase(); },
      takesFocus: () => {
        const { type, props } = el.host;
        return this.elements.get(at) === el && !this.isDisabled(at) && !this.isHidden(at) && (/^(button|input|select|textarea|summary)$/.test(type) || 'href' in props || 'tabIndex' in props);
      },
      focus: () => { if (el.takesFocus()) this.move(el); },
      scrollIntoView: () => { this.scrolled.push(at); },
      contains: (other) => other === el || Boolean(other?.at?.startsWith(`${at}.`)),
      querySelector: (selector) => el.querySelectorAll(selector)[0] ?? null,
      compareDocumentPosition: (other) => (order().indexOf(other.at) > order().indexOf(at) ? Node.DOCUMENT_POSITION_FOLLOWING : Node.DOCUMENT_POSITION_PRECEDING),
      // Only a fold-out that is closed, as useDialog.js asks for it.
      closest: (selector) => {
        if (selector !== 'details:not([open])') throw new Error(`closest() here doesn't know ${selector}`);
        return [...this.elements.values()].filter((s) => s.contains(el) && s.host.type === 'details' && !s.host.props.open).sort((a, b) => b.at.length - a.at.length)[0] ?? null;
      },
      // Knows the selectors of useDialog.js: a type, [href] and [tabindex], with or without :enabled.
      querySelectorAll: (selector) => [...this.elements.values()].filter((s) => s !== el && el.contains(s) && selector.split(',').some((one) => {
        const { type, props } = s.host;
        const [what, enabled] = one.trim().split(/(:enabled)$/);
        return (what === type || (what === '[href]' && props.href) || (what.startsWith('[tabindex]') && props.tabIndex >= 0)) && !(enabled && this.isDisabled(s.at));
      })),
    };
    return el;
  }

  /** With onBlur and onFocus, which go up the tree in React. An element that is taken away tells nothing. */
  move(to) {
    const { document } = globalThis;
    const tell = (from, event) => [...this.elements.values()].forEach((el) => { if (el === from || el.contains(from)) el.host.props[event]?.({}); });
    if (document.activeElement?.at) tell(document.activeElement, 'onBlur');
    document.activeElement = to;
    if (to.at) tell(to, 'onFocus');
  }

  isHidden(at) {
    return [...this.elements].some(([place, { host }]) => host.props.hidden && (place === at || at.startsWith(`${place}.`)));
  }

  isDisabled(at) {
    return [...this.elements].some(([place, { host }]) => host.props.disabled && (place === at || (host.type === 'fieldset' && at.startsWith(`${place}.`))));
  }

  /** What Tab goes to, in order. */
  stops() {
    const isFolded = (el) => { const fold = el.closest('details:not([open])'); return Boolean(fold) && !(el.host.type === 'summary' && el.at.startsWith(`${fold.at}.`)); };
    return [...this.elements.values()].filter((el) => {
      const { type, props } = el.host;
      return (['button', 'input', 'select', 'textarea', 'summary'].includes(type) || props.href || props.tabIndex >= 0) && !this.isDisabled(el.at) && !isFolded(el);
    });
  }

  /** After a drawing, before its effects. */
  drawn() {
    const had = this.elements;
    this.elements = new Map();
    for (const host of this.mounted.hosts()) {
      const at = this.places.get(host);
      const el = had.get(at) ?? this.element(at);
      el.host = host;
      this.elements.set(at, el);
    }
    for (const ref of this.refs) ref.current = null;
    this.refs.clear();
    for (const el of this.elements.values()) {
      if (el.host.props.ref) { el.host.props.ref.current = el; this.refs.add(el.host.props.ref); }
      if (el.host.props.autoFocus && !had.has(el.at)) el.focus();
    }
    const { document } = globalThis;
    if (document.activeElement?.at && !document.activeElement.takesFocus()) document.activeElement = document.body;
  }

  tab(shift) {
    const { document } = globalThis;
    const order = [...this.elements.values()];
    const here = order.indexOf(document.activeElement);
    const next = shift ? this.stops().filter((s) => order.indexOf(s) < here).at(-1) : this.stops().find((s) => order.indexOf(s) > here);
    this.move(next ?? document.body);
  }
}

class Mounted {
  constructor(Component, props, { focus = false } = {}) {
    this.focus = focus ? new Focus(this) : null;
    this.Component = Component;
    this.props = props;
    this.instances = new Map();
    this.rendering = false;
    this.batching = 0;
    this.dirty = false;
    this.tree = null;
    this.mounted = true;
    this.renders = 0;
    const self = this;
    const effect = (layout) => (fn, deps) => {
      const slot = self.slot(() => ({ deps: undefined, cleanup: null, ran: false }));
      if (!slot.ran || depsChanged(slot.deps, deps)) {
        slot.deps = deps;
        slot.ran = true;
        self.current.effects.push({ slot, fn, layout });
      }
    };
    this.api = {
      useState(init) {
        const slot = self.slot(() => {
          const s = { value: typeof init === 'function' ? init() : init };
          s.set = (v) => {
            const next = typeof v === 'function' ? v(s.value) : v;
            if (Object.is(next, s.value)) return;
            s.value = next;
            self.schedule();
          };
          return s;
        });
        return [slot.value, slot.set];
      },
      useEffect: effect(false),
      useLayoutEffect: effect(true),
      useRef(v) { return self.slot(() => ({ current: v })); },
      useMemo(fn, deps) {
        const slot = self.slot(() => ({ deps: undefined, value: undefined, ran: false }));
        if (!slot.ran || depsChanged(slot.deps, deps)) { slot.value = fn(); slot.deps = deps; slot.ran = true; }
        return slot.value;
      },
      useId() { return self.slot(() => ({ id: `:mh${Math.random().toString(36).slice(2, 8)}:` })).id; },
      useContext(c) {
        for (let i = self.contexts.length - 1; i >= 0; i--) if (self.contexts[i].ctx === c) return self.contexts[i].value;
        return c._default;
      },
    };
    this.render();
  }

  slot(make) {
    const inst = this.current;
    if (!inst) throw new Error('mountHooks: a hook was called outside a component render');
    const i = inst.index++;
    if (inst.hooks.length <= i) inst.hooks.push(make());
    return inst.hooks[i];
  }

  schedule() {
    if (!this.mounted) return;
    if (this.rendering || this.batching > 0) { this.dirty = true; return; }
    this.render();
  }

  render() {
    let guard = 0;
    do {
      if (++guard > 50) throw new Error('mountHooks: render loop (setState on every render?)');
      this.dirty = false;
      this.rendering = true;
      this.pending = [];
      this.contexts = [];
      this.visited = new Set();
      globalThis.__mountHooks = this.api;
      try {
        this.tree = this.expand({ $$mh: true, type: this.Component, props: this.props, key: null }, 'root');
      } finally {
        this.rendering = false;
      }
      this.renders++;
      this.batching++; // a state that is set while something goes is drawn after the effects of this drawing
      try {
        for (const [key, inst] of this.instances) {
          if (!this.visited.has(key)) { this.cleanupInstance(inst); this.instances.delete(key); }
        }
        this.focus?.drawn();
        for (const layout of [true, false]) {
          const due = this.pending.filter((e) => e.layout === layout);
          for (const { slot } of due) { if (typeof slot.cleanup === 'function') slot.cleanup(); slot.cleanup = null; }
          for (const { slot, fn } of due) {
            const c = fn();
            slot.cleanup = typeof c === 'function' ? c : null;
          }
          if (layout) this.onDrawn?.(); // what a test does here comes before the useEffects, as a quick press can in a browser
        }
      } finally {
        this.batching--;
      }
    } while (this.dirty && this.mounted);
  }

  cleanupInstance(inst) {
    for (const s of inst.hooks) if (s && typeof s.cleanup === 'function') { s.cleanup(); s.cleanup = null; }
  }

  /** What was drawn under `place` isn't shown after all: its effects don't run, and what it had is cleaned up. */
  forget(place, before) {
    this.pending.length = before;
    for (const gone of this.visited) if (gone.startsWith(place)) this.visited.delete(gone);
  }

  expand(node, p) {
    if (node == null || typeof node === 'boolean') return null;
    if (typeof node === 'string' || typeof node === 'number') return String(node);
    if (Array.isArray(node)) {
      const keys = node.flatMap((c) => c?.key ?? []);
      if (new Set(keys).size < keys.length) throw new Error(`two siblings have one key: ${keys}`); // React mixes them up, and only says so
      return node.map((c, i) => this.expand(c, `${p}.${c && c.key != null ? c.key : i}`));
    }
    if (!node.$$mh) return null;
    const { type, props } = node;
    if (type === FRAGMENT) return this.expand(props.children, `${p}.f`);
    if (type === SUSPENSE) {
      const before = this.pending.length;
      try { return this.expand(props.children, `${p}.s`); } catch (error) {
        if (!error?.$$waits) throw error;
        error.$$waits.then(() => { if (this.mounted) this.schedule(); });
        this.forget(`${p}.s`, before);
        return this.expand(props.fallback, `${p}.w`);
      }
    }
    if (type && type.$$provider) {
      this.contexts.push({ ctx: type.$$provider, value: props.value });
      try { return this.expand(props.children, `${p}.p`); } finally { this.contexts.pop(); }
    }
    if (typeof type === 'function') {
      const key = `${p}/${type.name || 'anon'}${node.key == null ? '' : `#${node.key}`}`; // another key is another one, also of an only child
      let inst = this.instances.get(key);
      if (!inst) { inst = { hooks: [], index: 0 }; this.instances.set(key, inst); }
      this.visited.add(key);
      const prev = this.current;
      this.current = inst;
      inst.index = 0;
      inst.effects = [];
      // A class keeps its state from one drawing to the next, an error that it caught too.
      const made = type.prototype?.isReactComponent ? (inst.made ??= new type(props)) : null;
      if (made) {
        made.props = props;
        made.state = { ...made.state, ...type.getDerivedStateFromProps?.(props, made.state) };
      }
      let out;
      try { out = made ? made.render() : type(props); } finally { this.current = prev; }
      let tree;
      const before = this.pending.length;
      try { tree = this.expand(out, key); } catch (error) {
        if (!type.getDerivedStateFromError || error?.$$waits) throw error;
        this.forget(`${key}/`, before);
        this.forget(`${key}.`, before);
        made.state = { ...made.state, ...type.getDerivedStateFromError(error) };
        tree = this.expand(made.render(), key);
      }
      this.pending.push(...inst.effects); // after its children's
      return tree;
    }
    const host = { type, props: { ...props, children: this.expand(props.children, `${p}.${type}`) } };
    this.focus?.places.set(host, `${p}.${type}`);
    return host;
  }

  // ── Driving it ──────────────────────────────────────────────────────────────────────────────
  act(fn) {
    this.batching++;
    let r;
    try { r = fn(); } finally { this.batching--; }
    if (this.dirty && this.batching === 0) this.render();
    return r;
  }
  rerender(props) { this.props = props; this.render(); }
  unmount() {
    this.mounted = false;
    for (const inst of this.instances.values()) this.cleanupInstance(inst);
    this.instances.clear();
    this.tree = null;
  }

  // ── Reading it ──────────────────────────────────────────────────────────────────────────────
  hosts(node = this.tree, out = []) {
    if (Array.isArray(node)) { node.forEach((n) => this.hosts(n, out)); return out; }
    if (node && typeof node === 'object') { out.push(node); this.hosts(node.props.children, out); }
    return out;
  }
  textOf(node) {
    if (node == null) return '';
    if (typeof node === 'string') return node;
    if (Array.isArray(node)) return node.map((n) => this.textOf(n)).join(' ');
    return this.textOf(node.props.children);
  }
  /** All text in the tree, whitespace collapsed (elements joined with a space). */
  text() { return this.textOf(this.tree).replace(/\s+/g, ' ').trim(); }
  find(pred) { return this.hosts().find(pred); }
  button(match) {
    const b = this.hosts().find((n) => n.type === 'button' && (match instanceof RegExp ? match.test(this.textOf(n)) : this.textOf(n).includes(match)));
    if (!b) throw new Error(`mountHooks: no button matching ${match} in: ${this.text()}`);
    return b;
  }
  /** The control named `label`: by aria-label, by id, or by the text of a <label htmlFor> pointing at it. */
  byLabel(label) {
    const hosts = this.hosts();
    const lab = hosts.find((h) => h.type === 'label' && h.props.htmlFor && this.textOf(h).replace(/\s+/g, ' ').trim() === label);
    const n = hosts.find((h) => h.props['aria-label'] === label || h.props.id === label || (lab && h !== lab && h.props.id === lab.props.htmlFor));
    if (!n) throw new Error(`mountHooks: nothing labelled ${label}`);
    return n;
  }
  /** With { focus: true }: the element that has the focus, or null when it is none of this component. */
  focused() { return globalThis.document.activeElement?.host ?? null; }
  /** With { focus: true }: puts the focus on `node`, as Tab or a press does. */
  focusOn(node) { this.focus.elements.get(this.focus.places.get(node)).focus(); }
  click(node) {
    const on = this.focus?.elements.get(this.focus.places.get(node)) ?? { ...node.props, focus() {} };
    return this.act(() => node.props.onClick?.({ preventDefault() {}, stopPropagation() {}, target: on, currentTarget: on }));
  }
  change(node, value) {
    const target = { ...node.props, value };
    return this.act(() => node.props.onChange?.({ preventDefault() {}, stopPropagation() {}, target, currentTarget: target }));
  }
}

/** An element for props such as `children` (the harness's own element shape). */
export function h(type, props, ...children) {
  const p = { ...(props || {}) };
  if (children.length === 1) p.children = children[0];
  else if (children.length > 1) p.children = children;
  return { $$mh: true, type, props: p, key: null };
}

/**
 * Load `componentPath` (relative to src/) and return `mount(props)` → a Mounted handle.
 * `mount(props, { focus: true })` follows the focus as well (see Focus).
 * `stubs` maps a path suffix (matched against the import specifier) to a module's source, as in
 * renderStatic.js. `react`, `react/jsx-runtime` and `react/jsx-dev-runtime` are always the stub.
 * To mount a hook, pass `source` in place of a path: a module (imports relative to src/) whose default export is a
 * small component that calls it.
 */
export async function loadForMount(componentPath, { stubs = {}, source = null } = {}) {
  const entry = source ?? `import Component from './${componentPath}'; export default Component;`;
  const stubKeys = Object.keys(stubs);
  const result = await esbuild.build({
    stdin: { contents: entry, resolveDir: SRC_DIR, loader: 'jsx' },
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'node',
    jsx: 'automatic',
    loader: { '.js': 'jsx' },
    define: { 'import.meta.env': '{"VITE_API_URL":"","VITE_NATIVE_CURRENCY":"VRSCTEST"}', 'process.env.NODE_ENV': '"production"' },
    logLevel: 'silent',
    plugins: [{
      name: 'mount-stubs',
      setup(build) {
        build.onResolve({ filter: /^react(\/jsx-runtime|\/jsx-dev-runtime)?$/ }, () => ({ path: 'react', namespace: 'mh-react' }));
        build.onLoad({ filter: /.*/, namespace: 'mh-react' }, () => ({ contents: REACT_STUB, loader: 'js' }));
        build.onResolve({ filter: /.*/ }, (args) => {
          const key = stubKeys.find((k) => args.path.endsWith(k));
          return key ? { path: key, namespace: 'mh-stub' } : undefined;
        });
        build.onLoad({ filter: /.*/, namespace: 'mh-stub' }, (args) => ({ contents: stubs[args.path], loader: 'js' }));
      },
    }],
  });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dash-mount-'));
  const file = path.join(dir, 'bundle.mjs');
  fs.writeFileSync(file, result.outputFiles[0].text);
  let Component;
  try {
    Component = (await import(pathToFileURL(file).href)).default;
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  return (props, options) => new Mounted(Component, props, options);
}

/**
 * Fake setInterval / clearInterval and Date.now (setTimeout and setImmediate stay real). `advance(ms)`
 * fires due intervals in time order. `restore()` puts the real ones back.
 */
export function installFakeTimers(startMs) {
  const real = { setInterval: globalThis.setInterval, clearInterval: globalThis.clearInterval, now: Date.now };
  let now = startMs;
  let nextId = 1;
  const timers = new Map();
  globalThis.setInterval = (fn, ms) => { const id = nextId++; timers.set(id, { fn, ms, at: now + ms }); return id; };
  globalThis.clearInterval = (id) => { timers.delete(id); };
  Date.now = () => now;
  return {
    get now() { return now; },
    /** The intervals running now: [{ ms }]. */
    active: () => [...timers.values()].map((t) => ({ ms: t.ms })),
    advance(ms) {
      const end = now + ms;
      for (;;) {
        let next = null;
        for (const [id, t] of timers) if (t.at <= end && (!next || t.at < next[1].at)) next = [id, t];
        if (!next) break;
        const [, t] = next;
        now = t.at;
        t.at += t.ms;
        t.fn();
      }
      now = end;
    },
    /** The browser froze the page for so long: no interval ran, and each that was due runs once when the page goes on. */
    freeze(ms) {
      now += ms;
      for (const t of [...timers.values()].filter((timer) => timer.at <= now)) {
        t.at = now + t.ms;
        t.fn();
      }
    },
    restore() {
      globalThis.setInterval = real.setInterval;
      globalThis.clearInterval = real.clearInterval;
      Date.now = real.now;
    },
  };
}
