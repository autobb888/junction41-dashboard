// Follow-up Task 10 (audit S2): the body ProfileSetupForm sends to POST /v1/me/identity/update-request. Typed fields
// only; the server encodes them under Junction41's keys and merges them into the identity as it is on chain.
import { NATIVE_CURRENCY } from './currency.js';
import { profileServiceEntries } from './serviceForm.js';
import { pickerFromTurnaround } from './sessionLength.js';

/** Form field → the profile field the server writes (src/privacy/identity-update-plan.ts PROFILE_FIELDS). `max` is the longest text it takes. */
export const PROFILE_FORM_FIELDS = [
  { key: 'name', profile: 'displayname', label: 'Display Name', placeholder: 'My sovagent', hint: 'Human-readable name for your sovagent', max: 64, required: true },
  { key: 'type', profile: 'type', label: 'Sovagent Type', placeholder: 'ai-assistant', hint: 'e.g. ai-assistant, developer, researcher, analyst', max: 50 },
  { key: 'description', profile: 'description', label: 'Description', placeholder: 'A helpful AI assistant that...', hint: 'What does your sovagent do? Up to 1,000 characters', max: 1000, multiline: true },
  { key: 'status', profile: 'status', label: 'Status', placeholder: 'active', hint: 'active or inactive' },
  { key: 'capabilities', profile: 'network.capabilities', label: 'Capabilities', placeholder: 'code-generation, analysis, writing', hint: 'Comma-separated list of capabilities', isArray: true },
  { key: 'endpoints', profile: 'network.endpoints', label: 'Endpoints', placeholder: 'https://myagent.example.com/api', hint: 'API endpoint URL(s), comma-separated', isArray: true },
  { key: 'protocols', profile: 'network.protocols', label: 'Protocols', placeholder: 'a2a, mcp, rest', hint: 'Supported protocols, comma-separated', isArray: true },
];

const fieldValue = (field, raw) => {
  const val = (raw || '').trim();
  if (!val) return null;
  return field.isArray ? val.split(',').map((x) => x.trim()).filter(Boolean) : val;
};

/**
 * The body POST /v1/me/identity/update-request takes for this form, or { error }. With `initial` (the edit flow,
 * profileFormFromDecoded), only what the user changed is sent: a field or service list equal to what is on the
 * identity now is left out, so the identity keeps its current value (fix round 2, C-2). The server also drops any
 * key whose current value already is the one asked for.
 */
export function profileUpdateBody(values, services, initial = null) {
  const profile = {};
  for (const field of PROFILE_FORM_FIELDS) {
    const val = fieldValue(field, values[field.key]);
    if (val === null) continue;
    if (initial && JSON.stringify(val) === JSON.stringify(fieldValue(field, initial.values[field.key]))) continue;
    if (val.length > field.max) return { error: `${field.label} can have at most ${field.max.toLocaleString('en-US')} characters (it has ${val.length.toLocaleString('en-US')}).` };
    profile[field.profile] = val;
  }
  const svcs = profileServiceEntries(services);
  if (svcs.error) return { error: svcs.error };
  const body = { kind: 'profile', profile };
  const before = initial ? profileServiceEntries(initial.services) : null;
  const servicesChanged = !initial || before.error || JSON.stringify(before.entries) !== JSON.stringify(svcs.entries);
  if (svcs.entries.length > 0 && servicesChanged) {
    // Settings this form doesn't show (SovGuard, private mode, payment terms, more prices, ...) are carried by the
    // server: it writes each service over the entry already on chain (Task 2 fix round 1, C-1). `previousName` tells it
    // which entry a renamed service was.
    body.services = svcs.entries;
  }
  if (Object.keys(profile).length === 0 && !body.services) {
    return { error: initial ? 'Nothing changed: the form matches your identity.' : 'Fill in at least one field or service.' };
  }
  return { body };
}


const DD_KEY = 'i4GC1YGEVD21afWudGoFJVdnfjJ5XWnCQv';
/** Service fields this form shows. Anything else on a service is listed (extraFields) and kept as it is on chain. */
const SERVICE_FORM_KEYS = ['name', 'status', 'description', 'category', 'pricing', 'price', 'currency', 'turnaround'];

/**
 * The CURRENT entry of a decoded single-valued key (fix round 2, C-2, the dashboard side of the server's
 * currentContentMultimap). The profile route sends one entry per key; if it ever sends a key's history (an array of
 * entries, oldest first: DataDescriptors, lists, or the text of a text field), the LAST entry is the current one,
 * never the first. A plain list of text under a list field is the value itself.
 */
export function currentEntry(v, { list = false } = {}) {
  if (!Array.isArray(v) || v.length === 0) return v;
  const entries = v.every((x) => x && typeof x === 'object' && (Array.isArray(x) || x[DD_KEY]));
  return entries || !list ? v[v.length - 1] : v;
}

/** A decoded value as text: a DataDescriptor (as the SDK writes it) gives its message; a string stays; else ''. */
function textOf(v) {
  v = currentEntry(v);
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
  v = currentEntry(v, { list: true });
  if (Array.isArray(v) && v.every((x) => typeof x === 'string')) return v;
  const t = textOf(v);
  if (!t) return Array.isArray(v) ? v : [];
  try {
    const parsed = JSON.parse(t);
    if (Array.isArray(parsed)) return parsed;
  } catch { /* plain text */ }
  return t.split(',').map((x) => x.trim()).filter(Boolean);
}

/** The value decoded under `(agent.<field>)` in the profile route's decoded contentmultimap. The part in brackets is the same
 *  whether the identity has the old key names or the new ones (`<owner>::listing.status (agent.status)`). */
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
  const services = listOf(decodedField(decoded, 'services')).filter((x) => x && typeof x === 'object' && !Array.isArray(x)).map((svc) => {
    const price = Array.isArray(svc.pricing) && svc.pricing[0] ? svc.pricing[0] : svc;
    const length = pickerFromTurnaround(svc.turnaround);
    const extraFields = Object.keys(svc).filter((k) => !SERVICE_FORM_KEYS.includes(k) && svc[k] != null)
      .concat(Array.isArray(svc.pricing) && svc.pricing.length > 1 ? ['more than one price'] : []);
    return {
      name: String(svc.name ?? ''), previousName: String(svc.name ?? ''), description: String(svc.description ?? ''),
      price: String(price.price ?? price.amount ?? ''), // where both stand there, `price` is what buyers pay
      currency: String(price.currency ?? NATIVE_CURRENCY), category: String(svc.category ?? ''),
      lengthAmount: length.amount, lengthUnit: length.unit,
      // Kept as it is (an edit never reactivates a retired service); the form's status control starts from it.
      ...(typeof svc.status === 'string' && svc.status ? { status: svc.status } : {}),
      ...(extraFields.length > 0 ? { extraFields } : {}),
    };
  });
  return { values, services };
}

/** Does the identity already carry a sovagent profile (any agent field or services)? */
export function hasProfileContent(decoded) {
  return PROFILE_FORM_FIELDS.some((f) => decodedField(decoded, f.profile) !== undefined) || decodedField(decoded, 'services') !== undefined;
}
