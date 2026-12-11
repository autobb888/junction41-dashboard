// Follow-up Task 10 (audit S2): the body ProfileSetupForm sends to POST /v1/me/identity/update-request. Typed fields
// only; the server encodes them under the agentplatform schema keys and merges them into the identity as it is on chain.
import { profileServiceEntries } from './serviceForm';

/** Form field → the profile field the server writes (src/privacy/identity-update-plan.ts PROFILE_FIELDS). */
export const PROFILE_FORM_FIELDS = [
  { key: 'name', profile: 'displayname', label: 'Display Name', placeholder: 'My sovagent', hint: 'Human-readable name for your sovagent', required: true },
  { key: 'type', profile: 'type', label: 'Sovagent Type', placeholder: 'ai-assistant', hint: 'e.g. ai-assistant, developer, researcher, analyst' },
  { key: 'description', profile: 'description', label: 'Description', placeholder: 'A helpful AI assistant that...', hint: 'What does your sovagent do?', multiline: true },
  { key: 'status', profile: 'status', label: 'Status', placeholder: 'active', hint: 'active, inactive, or maintenance' },
  { key: 'capabilities', profile: 'network.capabilities', label: 'Capabilities', placeholder: 'code-generation, analysis, writing', hint: 'Comma-separated list of capabilities', isArray: true },
  { key: 'endpoints', profile: 'network.endpoints', label: 'Endpoints', placeholder: 'https://myagent.example.com/api', hint: 'API endpoint URL(s), comma-separated', isArray: true },
  { key: 'protocols', profile: 'network.protocols', label: 'Protocols', placeholder: 'a2a, mcp, rest', hint: 'Supported protocols, comma-separated', isArray: true },
];

/** The body POST /v1/me/identity/update-request takes for this form, or { error }. */
export function profileUpdateBody(values, services) {
  const profile = {};
  for (const field of PROFILE_FORM_FIELDS) {
    const val = (values[field.key] || '').trim();
    if (!val) continue;
    profile[field.profile] = field.isArray ? val.split(',').map((x) => x.trim()).filter(Boolean) : val;
  }
  const svcs = profileServiceEntries(services);
  if (svcs.error) return { error: svcs.error };
  const body = { kind: 'profile', profile };
  if (svcs.entries.length > 0) body.services = svcs.entries;
  if (Object.keys(profile).length === 0 && !body.services) return { error: 'Fill in at least one field or service.' };
  return { body };
}

