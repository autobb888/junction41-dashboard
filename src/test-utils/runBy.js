// Test-only: who runs a sovagent for its owner, as `runBy` in the answers of Junction41 has it.
import { loadModule } from './loadModule.js';
import { testId } from './payCodes.js';

const { hostedLine } = await loadModule('readers/index.ts');

export const RUN_BY = {
  host: testId('the host'), hostName: 'harbor.agentplatform@', owner: testId('the owner'), ownerName: 'mia@',
  says: hostedLine('aside', { host: 'harbor.agentplatform@', owner: 'mia@' }), warning: null, ownerWarning: null,
};
export const HOST_WARNING = [{ kind: 'no_answer', times: 1, last: '2027-01-02', text: '1 buyer complained and got no answer, on 2 January', sellerSays: null }];
export const OWNER_WARNING = [{ kind: 'refund_unpaid', times: 1, last: '2027-01-03', text: "As the owner of haikus.agentplatform@: 1 buyer didn't get back the money that was promised, on 3 January", as: 'owner' }];
