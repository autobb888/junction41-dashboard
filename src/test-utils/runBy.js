// Test-only: who runs a sovagent for its owner, as `runBy` in the answers of Junction41 has it.
import { loadModule } from './loadModule.js';
import { testId } from './payCodes.js';

const { hostedLine } = await loadModule('readers/index.ts');

export const RUN_BY = {
  host: testId('the host'), hostName: 'harbor.agentplatform@', owner: testId('the owner'), ownerName: 'mia@',
  says: hostedLine('aside', { host: 'harbor.agentplatform@', owner: 'mia@' }), warning: null,
};
export const HOST_WARNING = [{ kind: 'no_answer', times: 1, last: '2027-01-02', text: '1 buyer complained and got no answer, on 2 January', sellerSays: null }];
