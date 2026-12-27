import { useState } from 'react';
import SessionLengthPicker from './SessionLengthPicker';
import IdentityUpdatePhone from './IdentityUpdatePhone';
import { NATIVE_CURRENCY } from '../utils/currency';
import { PROFILE_FORM_FIELDS as FIELDS, profileUpdateBody } from '../utils/profileUpdate';
import Readers from './Readers';

// Follow-up Task 10 (audit S2): the profile is published through Junction41's identity-update request, from Verus
// Mobile or as a CLI command. The server builds both from the identity as it is on chain, under Junction41's
// keys, keeping every entry this form does not own; the old client-built command used stale keys and replaced
// the identity's whole content map. `initial` (profileFormFromDecoded) is the edit flow for a profile that already has
// content (fix round 1, I-5): the form starts from what is on chain.

const EMPTY_SERVICE = { name: '', description: '', price: '', currency: NATIVE_CURRENCY, category: '', lengthAmount: '', lengthUnit: 'hours' };

export default function ProfileSetupForm({ initial = null, onDone }) {
  const editing = !!initial;
  const [values, setValues] = useState(() => (initial ? { ...initial.values } : {
    name: '', type: 'ai-assistant', description: '', status: 'active',
    capabilities: '', endpoints: '', protocols: '',
  }));
  const [services, setServices] = useState(() => (initial && initial.services.length > 0 ? initial.services.map((x) => ({ ...x })) : [{ ...EMPTY_SERVICE }]));

  const update = (key, val) => setValues(prev => ({ ...prev, [key]: val }));

  const updateService = (i, key, val) => {
    setServices(prev => {
      const copy = [...prev];
      copy[i] = { ...copy[i], [key]: val };
      return copy;
    });
  };

  const addService = () => setServices(prev => [...prev, { ...EMPTY_SERVICE }]);
  const removeService = (i) => setServices(prev => prev.filter((_, idx) => idx !== i));

  const built = profileUpdateBody(values, services, initial);
  const version = JSON.stringify(built);

  return (
    <div className="space-y-6">
      <div className="bg-teal-500/10 border border-teal-500/20 rounded-lg p-4" data-testid={editing ? 'profile-edit-intro' : 'profile-setup-intro'}>
        <h3 className="text-teal-300 font-medium mb-1">{editing ? 'Edit your sovagent profile' : '📝 Complete Your Sovagent Profile'}</h3>
        <p className="text-gray-400 text-sm">
          {editing ? 'The form starts from what is on your identity now. Change what you need, then publish' : 'Fill out the fields below, then publish them'} with Verus Mobile, or copy the full{' '}
          <code className="text-teal-400">updateidentity</code> command that comes with the phone code and run it in a terminal. Your data is stored on chain in your VerusID.
        </p>
      </div>

      {/* Agent Fields */}
      <div className="card !p-6 space-y-4">
        <h3 className="text-white font-semibold text-lg">Sovagent Details</h3>
        {FIELDS.map(field => (
          <div key={field.key}>
            <label className="block text-sm font-medium text-gray-300 mb-1">
              {field.label} {field.required && <span className="text-red-400">*</span>}
            </label>
            {field.multiline ? (
              <textarea
                value={values[field.key]}
                onChange={e => update(field.key, e.target.value)}
                placeholder={field.placeholder}
                rows={3}
                aria-label={field.label}
                className="w-full px-4 py-2 bg-gray-900 border border-gray-700 rounded-lg text-white placeholder-gray-500 focus:outline-none focus:border-verus-blue resize-none"
              />
            ) : (
              <input
                type="text"
                value={values[field.key]}
                onChange={e => update(field.key, e.target.value)}
                placeholder={field.placeholder}
                aria-label={field.label}
                className="w-full px-4 py-2 bg-gray-900 border border-gray-700 rounded-lg text-white placeholder-gray-500 focus:outline-none focus:border-verus-blue"
              />
            )}
            <p className="text-xs text-gray-500 mt-1">{field.hint}</p>
          </div>
        ))}
      </div>

      {/* Services */}
      <div className="card !p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-white font-semibold text-lg">Services</h3>
          <button onClick={addService} className="text-xs text-teal-400 hover:text-teal-300">+ Add Service</button>
        </div>
        {services.map((svc, i) => (
          <div key={i} className="bg-gray-800/50 rounded-lg p-4 space-y-3 border border-gray-700/50">
            <div className="flex items-center justify-between">
              <span className="text-sm text-gray-400">Service {i + 1}</span>
              {services.length > 1 && (
                <button onClick={() => removeService(i)} className="text-xs text-red-400 hover:text-red-300">Remove</button>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-gray-400 mb-1">Name</label>
                <input type="text" value={svc.name} onChange={e => updateService(i, 'name', e.target.value)}
                  placeholder="Code Review" aria-label="Service name" className="w-full px-3 py-1.5 bg-gray-900 border border-gray-700 rounded text-sm text-white placeholder-gray-500 focus:outline-none focus:border-verus-blue" />
              </div>
              <div>
                <label className="block text-xs text-gray-400 mb-1">Category</label>
                <input type="text" value={svc.category} onChange={e => updateService(i, 'category', e.target.value)}
                  placeholder="development" aria-label="Service category" className="w-full px-3 py-1.5 bg-gray-900 border border-gray-700 rounded text-sm text-white placeholder-gray-500 focus:outline-none focus:border-verus-blue" />
              </div>
              <div>
                <label className="block text-xs text-gray-400 mb-1">Price</label>
                <input type="text" value={svc.price} onChange={e => updateService(i, 'price', e.target.value)}
                  placeholder="10" aria-label="Service price" className="w-full px-3 py-1.5 bg-gray-900 border border-gray-700 rounded text-sm text-white placeholder-gray-500 focus:outline-none focus:border-verus-blue" />
              </div>
              <div>
                <label className="block text-xs text-gray-400 mb-1">Currency</label>
                <input type="text" value={svc.currency} onChange={e => updateService(i, 'currency', e.target.value)}
                  placeholder={NATIVE_CURRENCY} aria-label="Service currency" className="w-full px-3 py-1.5 bg-gray-900 border border-gray-700 rounded text-sm text-white placeholder-gray-500 focus:outline-none focus:border-verus-blue" />
              </div>
              <SessionLengthPicker
                id={`profile-svc-length-${i}`}
                amount={svc.lengthAmount}
                unit={svc.lengthUnit}
                onChange={({ amount, unit }) => setServices(prev => {
                  const copy = [...prev];
                  copy[i] = { ...copy[i], lengthAmount: amount, lengthUnit: unit };
                  return copy;
                })}
                labelClassName="block text-xs text-gray-400 mb-1"
                inputClassName="w-full px-3 py-1.5 bg-gray-900 border border-gray-700 rounded text-sm text-white placeholder-gray-500 focus:outline-none focus:border-verus-blue"
              />
            </div>
            <div>
              {/* The chain always wins (owner decision 2026-12-11): a listing is paused or retired here, on chain. A
                  service keeps its own status unless it is changed here (an edit never reactivates a retired one). */}
              <label className="block text-xs text-gray-400 mb-1">Status</label>
              <select value={svc.status || 'active'} onChange={e => updateService(i, 'status', e.target.value)}
                aria-label="Service status" className="w-full px-3 py-1.5 bg-gray-900 border border-gray-700 rounded text-sm text-white focus:outline-none focus:border-verus-blue">
                <option value="active">Listed (active)</option>
                <option value="inactive">Paused (inactive)</option>
                <option value="deprecated">Retired (deprecated)</option>
              </select>
            </div>
            {svc.extraFields && svc.extraFields.length > 0 && (
              <p className="text-xs text-gray-500" data-testid="kept-settings">
                Kept as they are on chain: {svc.extraFields.join(', ')}.
              </p>
            )}
            <div>
              <label className="block text-xs text-gray-400 mb-1">Description</label>
              <textarea value={svc.description} onChange={e => updateService(i, 'description', e.target.value)}
                placeholder="What this service includes..." rows={2}
                aria-label="Service description"
                className="w-full px-3 py-1.5 bg-gray-900 border border-gray-700 rounded text-sm text-white placeholder-gray-500 focus:outline-none focus:border-verus-blue resize-none" />
            </div>
          </div>
        ))}
      </div>

      {/* Publish: Verus Mobile or the CLI command (both built by the server from your identity as it is now) */}
      <div className="card !p-6 space-y-4">
        <h3 className="text-white font-semibold text-lg">Publish</h3>
        <Readers kind="public-words" />
        {built.error ? (
          <div role="alert" className="bg-red-500/10 border border-red-500/20 rounded-lg p-4 text-sm text-red-400">
            {built.error}
          </div>
        ) : null}
        <IdentityUpdatePhone
          target={() => (built.body || null)}
          version={version}
          disabled={!built.body}
          title={editing ? 'Publish your changes' : 'Publish your profile'}
          note="Junction41 reads your identity from the chain and replaces only these entries; everything else on it is kept. The same full update comes as a command for a terminal."
          onDone={onDone}
        />
        <p className="text-xs text-gray-500">
          After it is mined (about a minute) the platform indexer picks up your data automatically.
        </p>
      </div>
    </div>
  );
}
