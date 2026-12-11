// Follow-up Task 10 (audit S2): the body ProfileSetupForm sends to POST /v1/me/identity/update-request. Typed fields
// only; the server encodes them under the agentplatform schema keys and merges them into the identity as it is on chain.
import { profileServiceEntries } from './serviceForm.js';
import { pickerFromTurnaround } from './sessionLength.js';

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


const DD_KEY = 'i4GC1YGEVD21afWudGoFJVdnfjJ5XWnCQv';

/** A decoded value as text: a DataDescriptor (as the SDK writes it) gives its message; a string stays; else ''. */
function textOf(v) {
  if (Array.isArray(v)) v = v[0];
  if (typeof v === 'string') return v;
  if (v && typeof v === 'object') {
    const dd = v[DD_KEY] || v;
    const m = dd && dd.objectdata && (typeof dd.objectdata === 'string' ? dd.objectdata : dd.objectdata.message);
    if (typeof m === 'string') return m;
    if (typeof dd.message === 'string') return dd.message;
  }
  return '';
}

/** A value that is a list: a JSON array (in a DataDescriptor or not), an array, or comma text. */
function listOf(v) {
  if (Array.isArray(v) && v.every((x) => typeof x === 'string')) return v;
  const t = textOf(v);
  if (!t) return Array.isArray(v) ? v : [];
  try {
    const parsed = JSON.parse(t);
    if (Array.isArray(parsed)) return parsed;
  } catch { /* plain text */ }
  return t.split(',').map((x) => x.trim()).filter(Boolean);
}

/** The value decoded under `(agent.<field>)` in the profile route's decoded contentmultimap. */
function decodedField(decoded, field) {
  const hit = Object.keys(decoded || {}).find((k) => k.endsWith(`(agent.${field})`));
  return hit ? decoded[hit] : undefined;
}

/**
 * The profile form, prefilled from the identity as the profile route decodes it (edit flow, fix round 1 I-5): every
 * field and service already on chain, so publishing changes only what the user edits. A field the chain does not have
 * starts empty (and an empty field is not written: what is on chain stays).
 */
export function profileFormFromDecoded(decoded) {
  const values = {};
  for (const f of PROFILE_FORM_FIELDS) {
    const v = decodedField(decoded, f.profile);
    values[f.key] = v === undefined ? '' : f.isArray ? listOf(v).filter((x) => typeof x === 'string').join(', ') : textOf(v);
  }
  const services = listOf(decodedField(decoded, 'services')).filter((x) => x && typeof x === 'object').map((svc) => {
    const price = Array.isArray(svc.pricing) && svc.pricing[0] ? svc.pricing[0] : svc;
    const length = pickerFromTurnaround(svc.turnaround);
    return {
      name: String(svc.name ?? ''), description: String(svc.description ?? ''),
      price: price.amount != null ? String(price.amount) : price.price != null ? String(price.price) : '',
      currency: String(price.currency ?? 'VRSCTEST'), category: String(svc.category ?? ''),
      lengthAmount: length.amount, lengthUnit: length.unit,
    };
  });
  return { values, services };
}

/** Does the identity already carry a sovagent profile (any agent field or services)? */
export function hasProfileContent(decoded) {
  return PROFILE_FORM_FIELDS.some((f) => decodedField(decoded, f.profile) !== undefined) || decodedField(decoded, 'services') !== undefined;
}
