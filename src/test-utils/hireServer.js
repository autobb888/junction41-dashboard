// Test-only: as much of Junction41's server as the worker of the hires asks. Each question is kept, so that a test can search all of them.
import { idOf, keyLink } from './phone.js';

const refusal = (status, code) => ({ status, body: { error: { code, message: `the server's words for ${code}` } } });

/** `person`: who is signed in; `now`: the clock, in ms. Give `fetch` to the worker. */
export function hireServer({ person, now }) {
  const server = {
    person, asked: [], requests: new Map(), change: {},
    /** The wallet's answer to the request `requestId`, or a word about one that didn't count. */
    answer(requestId, sealed) { server.requests.get(requestId).sealed = sealed; },
    async fetch(url, { method = 'GET', body } = {}) {
      const path = String(url);
      server.asked.push({ method, path, body: body ?? null });
      const route = `${method} ${path}`;
      const own = Object.entries(server.change).find(([start]) => route.startsWith(start))?.[1];
      const { status = 200, body: answer } = (own && await own(body && JSON.parse(body), path)) ?? handle(route, body && JSON.parse(body));
      return new Response(JSON.stringify(answer), { status });
    },
  };
  let made = 0;

  function handle(route, body) {
    if (route === 'GET /auth/session') return { body: { data: server.person ? { authenticated: true, verusId: server.person, identityName: 'a person@' } : { authenticated: false } } };
    if (!server.person) return refusal(401, 'UNAUTHORIZED');
    if (route === 'POST /v1/me/hire-key') {
      const requestId = idOf(`request ${made += 1}`);
      const expiresAt = now() + 30 * 60_000;
      const deeplink = keyLink({ requestId, person: server.person, address: body.encryptToAddressHex, number: body.number });
      server.requests.set(requestId, { person: server.person, address: body.encryptToAddressHex, number: body.number, expiresAt, deeplink });
      return { body: { challengeId: requestId, deeplink, qrDataUrl: 'data:', expiresAt, expectedSigner: server.person, derivationNumber: body.number, isTestnet: true } }; // without `data` around it
    }
    const [, method, challengeId] = route.match(/^(GET|DELETE) \/v1\/me\/hire-key\/(\w+)$/) ?? [];
    if (challengeId) {
      const request = server.requests.get(challengeId);
      const isThere = request && request.person === server.person && request.expiresAt > now();
      if (method === 'DELETE') server.requests.delete(challengeId);
      if (!isThere || method === 'DELETE') return { body: { data: { challengeId, status: 'gone' } } };
      const { sealed, lastError } = request;
      return { body: { data: { challengeId, status: sealed ? 'answered' : 'pending', expiresAt: request.expiresAt, ...(sealed && { sealed }), ...(lastError && { lastError }) } } };
    }
    return refusal(404, 'NOT_FOUND');
  }
  return server;
}

/** Web Locks for Node, which has none before version 24. */
export function tinyLocks() {
  const queues = new Map();
  return {
    request(name, work) {
      const mine = (queues.get(name) ?? Promise.resolve()).then(work);
      queues.set(name, mine.catch(() => {}));
      return mine;
    },
  };
}
