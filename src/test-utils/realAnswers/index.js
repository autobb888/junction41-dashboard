// Test-only: what Junction41 really answered to GET /v1/services/:id, taken from a chain of its own (three daemons, no network). Each file is one whole answer.
import fs from 'node:fs';

const answer = (name) => JSON.parse(fs.readFileSync(new URL(`./${name}.json`, import.meta.url), 'utf8'));
export const [agent, compute, model, data, skill] = ['agent', 'compute', 'model', 'data', 'skill'].map(answer);

/** The listing in one of them, as a server says it that takes sealed orders for this kind too. `why`: the code why nobody can hire it now. */
export const sealedNow = ({ data }, why = null) => ({ ...structuredClone(data), sealedOnly: true, takesSealedOrders: why === null, hireable: why === null, hireBlockedReason: why });
