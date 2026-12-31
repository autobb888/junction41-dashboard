import { ID_KINDS } from '../../config/verticals';

/** What the kinds of names are called: { agent: 'SovAgents', …, general: 'j41General' }. */
export const KIND_LABEL = Object.fromEntries(ID_KINDS.map((v) => [v.idKind, v.label]));
