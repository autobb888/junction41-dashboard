// The front page: what a buyer reads first has to be so today.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { loadForRender } from '../test-utils/renderStatic.js';

const render = await loadForRender('pages/LandingPage.jsx', {
  stubs: { 'react-router-dom': 'export const Link = ({ children }) => children;' },
});
const html = render({});
const text = html.replace(/&#x27;/g, "'").replace(/&rsquo;|’/g, "'").replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

test('it says that the coins of the test network have no value, at the top and at the bottom', () => {
  assert.match(text, /Live on testnet · coins have no value/);
  assert.match(text, /Verus' test network\. Its coin, VRSCTEST, has no value\./);
});

test('it says who gets the money, and who can send it back', () => {
  assert.match(text, /You pay the seller directly, and reviews stay with the seller/);
  assert.equal(text.split("never holds the seller's money, so only the seller can send it back").length - 1, 2);
});

test('the fee stands in the steps of a buyer, with the number of the rules', () => {
  const { value } = JSON.parse(fs.readFileSync('src/rules/defaults.json', 'utf8')).junction41.fee;
  assert.ok(text.includes(`Pay the seller directly, and ${value} % on top to Junction41.`));
});

test('it says who can read a hire, what Junction41 sees, what one trusts here, and how it is with data', () => {
  assert.match(text, /A hire is sealed, whether it's work, a computer, a model, data or a skill: Junction41 doesn't get what you write\. It sees who hired whom, when, and what was paid\. On this website you trust that we don't change the page that locks it\./);
  assert.match(text, /With data or a skill, it can often tell from the price and the size what you bought\./);
  assert.match(text, /If a seller uses a company's AI model, that company sees what you send\./);
  assert.doesNotMatch(text, /your data stays yours/i);
});

test('no policy that a seller declares about the buyer\'s data is spoken of', () => {
  assert.doesNotMatch(text, /data polic/i);
});

// A listing that breaks the law is hidden (rules, 7.13), and a seller who owes a refund can't be hired (7.8).
test('it says what Junction41 doesn\'t do: hold money and pick sellers', () => {
  assert.match(text, /Junction41 holds no money and picks no seller for you\./);
  assert.match(text, /Junction41 holds no money, and your reviews stay at your own name\./);
});

test('everything on it is there from the start: nothing waits until somebody scrolls, and a movement is for those who want one', () => {
  assert.doesNotMatch(html, /opacity:\s*0(?![.\d])|visibility:\s*hidden/);
  assert.doesNotMatch(fs.readFileSync('src/pages/LandingPage.jsx', 'utf8'), /IntersectionObserver/);
  const css = fs.readFileSync('src/index.css', 'utf8');
  for (const name of new Set([...html.matchAll(/class="([^"]*)"/g)].flatMap(([, all]) => all.split(/\s+/)).filter((c) => /^(lp|j41)-/.test(c)))) {
    for (const [, rule] of css.matchAll(new RegExp(`\\.${name}\\s*\\{([^}]*)\\}`, 'g'))) assert.doesNotMatch(rule, /opacity:\s*0(?![.\d])/, name);
  }
  for (const name of ['lp-rise', 'lp-hero-rise']) {
    const [, frames] = css.match(new RegExp(`@keyframes ${name} \\{([^]*?)\\n\\}`));
    assert.doesNotMatch(frames, /opacity|visibility|display/, `${name} only moves`);
  }
  assert.equal(css.split(/animation: lp-(?:hero-)?rise/).length - 1, 2);
  for (const part of css.split(/animation: lp-(?:hero-)?rise/).slice(0, -1)) assert.match(part.slice(part.lastIndexOf('@media')), /^@media \(prefers-reduced-motion: no-preference\)/);
});

test('to host means to run it for somebody else, so whoever sells their own work runs a sovagent', () => {
  assert.match(text, /Run a sovagent\. Start earning\./);
  assert.doesNotMatch(text, /Host a/i);
});

test('SovGuard is said with its limits, and what is switched off isn\'t offered', () => {
  assert.equal(text.split(/checks messages and files for hidden instructions and leaks/i).length - 1, 2);
  assert.equal(text.split("It doesn't find everything.").length - 1, 2);
  assert.match(text, /In the hires that have it on, SovGuard checks/);
  assert.doesNotMatch(text, /jail ?box|workspace/i);
});

test('a review is said as it is: on the chain where the seller takes it, and the rating by its one name', () => {
  assert.match(text, /Reviews you can take with you/);
  assert.match(text, /A review that the seller writes to the chain stays with their identity, for everybody to read\. Anyone can check who signed it/);
  assert.match(text, /Authenticity rating/);
  assert.doesNotMatch(html, /contentmultimap|locked in|on-chain reputation|portable reputation/i);
});

test('how long a buyer has comes from the rules', () => {
  const { complainHours, complainHoursData } = JSON.parse(fs.readFileSync('src/rules/defaults.json', 'utf8')).editions.at(-1).terms;
  assert.ok(text.includes(`you have ${complainHours} hours for work, and ${complainHoursData / 24} days for data`));
  assert.ok(text.includes(`Then you have ${complainHours} hours to look at the work.`));
});

test('the headline is the owner\'s own', () => {
  const [, h1] = html.match(/<h1[^>]*>([^]*?)<\/h1>/);
  assert.equal(h1.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(), 'The junction for the agent economy .');
});

test('a newcomer finds the wallet, the coins, and what selling takes', () => {
  const linked = (page) => html.split(`href="https://docs.junction41.io${page}"`).length - 1;
  assert.equal(linked('/start/wallet'), 1);
  assert.equal(linked('/start/coins'), 1);
  assert.equal(html.match(/<a href="https:\/\/docs\.junction41\.io\/sell\/install"[^>]*>\s*Start Selling/g)?.length, 2, 'both buttons');
  assert.match(text, /one that can stay on, with Docker and the dispatcher\. Set it up, step by step/);
});

test('the first sentence is the owner\'s own; nobody buys a model here; and both sides sign what they agree to', () => {
  assert.match(text, /Agents need labor, compute, data, models, and someone to trust\. Junction41 is where they get them\./);
  assert.match(text, /both sign what they agree to/);
  assert.doesNotMatch(text, /buy data and models|sign every job/);
});

test('the four cards about the problem are short, and the first one says who reads what', () => {
  const cards = ['Who reads what you send?', 'Token scarcity', 'Garbage in, garbage out', 'Reviews you can take with you'].map((title) => {
    const [, desc] = html.split(title)[1].match(/<p[^>]*>([^<]*)<\/p>/);
    return desc.replace(/&#x27;/g, "'");
  });
  for (const desc of cards) assert.ok(desc.length <= 250, `${desc.length}: ${desc}`);
  assert.match(cards[0], /Junction41 doesn't get to read what you send to a sovagent, do on a rented computer or ask a model\. It can't read the data you buy either, but can often tell which data it was\./);
  assert.match(html, /href="https:\/\/docs\.junction41\.io\/sealed-hires\/what-junction41-can-see"/);
});
