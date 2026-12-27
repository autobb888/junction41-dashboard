// Test-only: every place of the site that prints the name or the address of an account, one by one (WarningBadge.places.test.js).
import fs from 'node:fs';
import path from 'node:path';
import * as espree from 'espree';

const SRC = path.join(import.meta.dirname, '..');
// What a name of an account is called in this code. `name` alone is many other things too: those stand in the test's list.
const NAME = /^(host|owner|seller|buyer|sovagent|account|who|about|full|name|iAddress|raised_by|(host|owner|seller|buyer|agent|qualified|display|identity|account|sender|reviewer|poster|applicant|onchain)Name|\w*[vV]erusId|\w*_verus_id|qualified_name|agent_name|display_name)$/;
const CALLS = /^(accountText|brandText|useDisplayName)$/;
const SILENT = /^(className|style|href|to|key|id|src|data-.*|aria-.*|title|placeholder|alt|command)$/; // attributes that are no line of text on the page
const HAS_BADGE = /<(WarningBadge|ResolvedId|HostName)\b/;

/** `[{ file, line, prints, hasBadge }]`. `prints`: the expression as it stands in the code. hasBadge: the badge stands in the same element, or in the one around it. */
export function namePlaces() {
  const files = fs.readdirSync(SRC, { recursive: true }).map((f) => f.split(path.sep).join('/')).filter((f) => f.endsWith('.jsx') && !f.startsWith('test-utils/')).sort();
  return files.flatMap((file) => placesIn(file, fs.readFileSync(path.join(SRC, file), 'utf8')));
}

export function placesIn(file, code) {
  const text = (n) => code.slice(n.range[0], n.range[1]);
  /** The names among what an expression prints. */
  const names = (n) => {
    switch (n?.type) {
      case 'Identifier': return NAME.test(n.name) ? [n.name] : [];
      case 'ChainExpression': return names(n.expression);
      case 'MemberExpression': return !n.computed && NAME.test(n.property.name) ? [text(n)] : [];
      case 'TemplateLiteral': return n.expressions.flatMap(names);
      case 'ArrayExpression': return n.elements.flatMap(names);
      case 'ConditionalExpression': return [n.consequent, n.alternate].flatMap(names);
      case 'LogicalExpression': return n.operator === '&&' ? names(n.right) : [n.left, n.right].flatMap(names);
      case 'BinaryExpression': return n.operator === '+' ? [n.left, n.right].flatMap(names) : [];
      case 'CallExpression':
        if (n.callee.type === 'Identifier') return CALLS.test(n.callee.name) ? [text(n)] : n.arguments.flatMap(names);
        return ['map', 'filter', 'some', 'find', 'flatMap'].includes(n.callee.property?.name) ? [] : names(n.callee.object);
      default: return [];
    }
  };
  // What brings the badge: the badge itself, and what this file has with it under a name of its own.
  const own = [...code.matchAll(/\bconst (\w+) = ([^;]*)/g)].map((m) => [m[1], m[2]]);
  const brings = new Set();
  const hasBadge = (piece) => HAS_BADGE.test(piece) || [...piece.matchAll(/[{<](\w+)[} ]/g)].some((m) => brings.has(m[1]));
  for (let more = true; more;) { const next = own.filter(([name, is]) => !brings.has(name) && hasBadge(is)); next.forEach(([name]) => brings.add(name)); more = next.length > 0; }
  /** The element that a name stands in and the one around it, with the fragments between them. */
  const near = (around) => { const last = around.findLastIndex((el, i) => around.slice(i).filter((e) => e.type === 'JSXElement').length === 2); return around.slice(Math.max(last, 0)); };
  const found = [];
  const add = (n, around) => { for (const prints of new Set(names(n))) found.push({ file, line: n.loc.start.line, prints, hasBadge: near(around).some((el) => hasBadge(text(el))) }); };
  const isSentence = (n) => n.type === 'TemplateLiteral' && /[A-Za-z]{2,} |, | [A-Za-z]{2,}/.test(n.quasis.map((q) => q.value.cooked).join('…'));
  const walk = (n, around) => {
    if (Array.isArray(n)) { n.forEach((x) => walk(x, around)); return; }
    if (typeof n?.type !== 'string') return;
    if (n.type === 'JSXAttribute') { // what a component is given it prints itself, and that is a place of its own; only a whole sentence is one here
      if (!SILENT.test(text(n.name)) && n.value?.type === 'JSXExpressionContainer') walk(n.value.expression, around);
      return;
    }
    if (n.type === 'JSXExpressionContainer') add(n.expression, around);
    else if (isSentence(n)) add(n, around);
    const isElement = n.type === 'JSXElement' || n.type === 'JSXFragment';
    for (const [k, v] of Object.entries(n)) if (k !== 'loc' && k !== 'range' && v && typeof v === 'object') walk(v, isElement ? [...around, n] : around);
  };
  walk(espree.parse(code, { ecmaVersion: 'latest', sourceType: 'module', ecmaFeatures: { jsx: true }, range: true, loc: true }), []);
  const once = new Map(found.map((p) => [`${p.line} ${p.prints}`, p]));
  return [...once.values()];
}
