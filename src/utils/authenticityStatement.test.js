// Task 9: the "add statement" flow. The server builds the statement message (POST
// /v1/me/authenticity/statements/message); the dashboard only shows it, has it signed, and posts the signature with
// the server's own text and timestamp. It never builds or sends a message of its own.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  requestStatementMessage, submitStatement, statementSubmitBody, statementOutcome, isPreparedExpired,
  signCommand, cleanSignature, SIGNING_WINDOW_SECONDS,
} from './authenticityStatement.js';

const SERVER_MSG = 'Junction41 Authenticity Statement\n===\nIdentity: iMe\nStatement: server normalized text\nTimestamp: 1765000000\n\nfooter';
const prepared = {
  message: SERVER_MSG, timestamp: 1765000000, text: 'server normalized text',
  target: { kind: 'warning', id: 'w1', ruleId: 'R5_fresh' }, note: 'public and permanent',
};
const res = (status, body) => ({ status, ok: status >= 200 && status < 300, json: async () => body, headers: { get: () => null } });

test('the message comes from the server: POST {target, text} to the message route', async () => {
  const calls = [];
  const fetchFn = async (url, opts) => { calls.push({ url, opts }); return res(200, { data: prepared }); };
  const r = await requestStatementMessage(fetchFn, { target: 'w1', text: '  my   words ' });
  assert.equal(r.ok, true);
  assert.deepEqual(r.prepared, prepared);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, '/v1/me/authenticity/statements/message');
  assert.equal(calls[0].opts.method, 'POST');
  assert.deepEqual(JSON.parse(calls[0].opts.body), { target: 'w1', text: '  my   words ' });
});

test('submit sends the server text and timestamp, the signature, and never a message', async () => {
  const body = statementSubmitBody('w1', prepared, '  AW1Bsig  ');
  assert.deepEqual(Object.keys(body).sort(), ['signature', 'target', 'text', 'timestamp']);
  assert.equal(body.text, prepared.text, 'the server-normalized text, not what the user typed');
  assert.equal(body.timestamp, prepared.timestamp, "the server's timestamp, not the client clock");
  assert.equal(body.signature, 'AW1Bsig');
  const calls = [];
  const fetchFn = async (url, opts) => { calls.push({ url, opts }); return res(201, { data: { id: 'st1' } }); };
  const r = await submitStatement(fetchFn, 'w1', prepared, 'AW1Bsig');
  assert.equal(r.ok, true);
  assert.equal(calls[0].url, '/v1/me/authenticity/statements');
  const sent = JSON.parse(calls[0].opts.body);
  assert.equal('message' in sent, false);
  assert.doesNotMatch(calls[0].opts.body, /Junction41 Authenticity Statement/, 'no message text travels with the signature');
});

test('the sign command signs the server message verbatim (only quotes escaped, as every signmessage builder does)', () => {
  const cmd = signCommand('me@', 'a "quoted"\nline');
  assert.equal(cmd, 'signmessage "me@" "a \\"quoted\\"\nline"');
  assert.ok(signCommand('me@', SERVER_MSG).includes(SERVER_MSG));
});

test('the dashboard source never builds a statement message', () => {
  for (const f of ['src/utils/authenticityStatement.js', 'src/components/MyAuthenticityPanel.jsx']) {
    const src = fs.readFileSync(f, 'utf8');
    assert.doesNotMatch(src, /Authenticity Statement|Statement-SHA256|Identity: \$\{|Timestamp: \$\{/, f);
  }
});

test('signing window: a message close to 10 minutes old must be fetched again', () => {
  assert.equal(SIGNING_WINDOW_SECONDS, 600);
  assert.equal(isPreparedExpired(prepared, prepared.timestamp + 60), false);
  assert.equal(isPreparedExpired(prepared, prepared.timestamp + 539), false);
  assert.equal(isPreparedExpired(prepared, prepared.timestamp + 540), true);
  assert.equal(isPreparedExpired(null, 0), true);
});

test('outcomes: 401 keeps the session and asks to sign again; 409s and 400s are told apart', () => {
  const o = (status, code, message = 'server says') => statementOutcome(status, { error: { code, message } });
  assert.equal(o(401, 'INVALID_SIGNATURE').kind, 'resign');
  assert.match(o(401, 'INVALID_SIGNATURE').message, /did not verify/);
  assert.equal(o(409, 'TARGET_CLOSED').kind, 'closed');
  assert.equal(o(409, 'STATEMENT_EXISTS').kind, 'exists');
  assert.equal(o(409, 'EVIDENCE_CHANGED').kind, 'refetch');
  assert.equal(o(400, 'INVALID_TIMESTAMP').kind, 'refetch');
  assert.equal(o(400, 'VALIDATION', 'text must not be empty').kind, 'invalid');
  assert.equal(o(400, 'VALIDATION', 'text must not be empty').message, 'text must not be empty');
  assert.equal(o(404, 'NOT_FOUND').kind, 'closed');
  assert.equal(o(503, 'VERIFICATION_UNAVAILABLE').kind, 'unavailable');
  assert.equal(statementOutcome(500, null).kind, 'error');
});

test('a refused message request carries its outcome', async () => {
  const r = await requestStatementMessage(async () => res(409, { error: { code: 'TARGET_CLOSED', message: 'closed' } }), { target: 'w1', text: 'x' });
  assert.equal(r.ok, false);
  assert.equal(r.outcome.kind, 'closed');
  const n = await requestStatementMessage(async () => { throw new TypeError('offline'); }, { target: 'w1', text: 'x' });
  assert.equal(n.outcome.kind, 'error');
});

test('a pasted JSON signature is reduced to its signature', () => {
  assert.equal(cleanSignature('{"signature":"AW1Bx","hash":"h"}'), 'AW1Bx');
  assert.equal(cleanSignature(' AW1Bx '), 'AW1Bx');
  assert.equal(cleanSignature('{not json'), '{not json');
});
