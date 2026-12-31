import { useState, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import CopyButton from '../components/CopyButton';
import SignCopyButtons from '../components/SignCopyButtons';
import { signMessageCommand } from '../utils/shellQuote';
import { ID_KINDS } from '../config/verticals';
import { DEFAULT_WALLET_PROTOCOL, GENREQ_LABEL, selectableWalletProtocol, walletProtocolOptions } from '../utils/walletProtocol';
import ExperimentalDeeplinksNote from '../components/ExperimentalDeeplinksNote';
import { provisionErrorMessage } from '../utils/provisionError';
import MoreNames from '../components/names/MoreNames';
import { NamesBeside, NamesNow } from '../components/names/NamesBeside';
import { askedKinds, codeNow, isOnItsWay, isOwnName, namesFrom, parentOf, statusQuery, wholeName, whyNoTick } from '../utils/newName';
import rules from '../rules/defaults.json';

const API_BASE = import.meta.env.VITE_API_URL || '';

/** What Junction41 gives a new name, and the highest price that it pays a hire of: Junction41's fee comes on top, and what the chain takes. */
const START_FUND = rules.junction41['startup-fund'];
const FIRST_PRICE = Math.floor((START_FUND.value / (1 + rules.junction41.fee.value / 100)) * 10) / 10;

const STEPS = [
  { num: 1, title: 'Get a Verus Wallet', desc: 'Download a wallet to hold your identity' },
  { num: 2, title: 'Choose a Name', desc: 'Pick your unique identity and kind' },
  { num: 3, title: 'Scan to Claim', desc: 'Approve the request in Verus Mobile' },
  { num: 4, title: 'Done!', desc: 'Your identity is ready to use' },
];

const LABEL = Object.fromEntries(ID_KINDS.map((v) => [v.idKind, v.label]));
const ASK_MS = 5000; // how often the page asks how far a name is

const KIND_ACCENT = {
  agent:   { color: 'var(--accent)', border: 'rgba(52,211,153,0.45)', bg: 'rgba(52,211,153,0.08)' },
  compute: { color: '#38BDF8',       border: 'rgba(56,189,248,0.45)',  bg: 'rgba(56,189,248,0.08)' },
  data:    { color: '#A78BFA',       border: 'rgba(167,139,250,0.45)', bg: 'rgba(167,139,250,0.08)' },
  model:   { color: '#F472B6',       border: 'rgba(244,114,182,0.45)', bg: 'rgba(244,114,182,0.08)' },
  skill:   { color: '#F59E0B',       border: 'rgba(245,158,11,0.45)',  bg: 'rgba(245,158,11,0.08)' },
  general: { color: '#94A3B8',       border: 'rgba(148,163,184,0.45)', bg: 'rgba(148,163,184,0.10)' },
};

/** Why there is no name, by the answer of POST /v1/onboard. Who asked for several reads the reason of each. */
const noNames = ({ message, names }) => [message || 'Registration failed', ...(names ?? []).filter((n) => n.message).map((n) => `${n.identity ?? LABEL[n.kind] ?? n.kind}: ${n.message}`)].join(' ');

export default function GetIdPage() {
  const { setShowAuthModal } = useAuth();
  const [step, setStep] = useState(1);
  const [name, setName] = useState('');
  const [kind, setKind] = useState('agent');
  // Below which parent the next name of each kind stands, as the server says it: { agent: { parent, open }, … }. 'none': it didn't answer.
  const [hostingKinds, setHostingKinds] = useState(null);
  const [versionTurn, setVersionTurn] = useState(0);
  const [canLink, setCanLink] = useState(false); // can several names say that they belong together?
  const [ticked, setTicked] = useState([]); // the other kinds that the same name is wanted for
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  // Primary (Verus Mobile) flow: signed provisioning QR + on-chain poll.
  const [prov, setProv] = useState(null); // { challengeId, name, kind, identity, names, deeplink, qrDataUrl, expiresAt }
  const [came, setCame] = useState(null); // what came of that code so far (codeNow), and whether it has run out
  // 'genreq' is Verus Mobile 1.1. 'legacy' is the older claim QR, until 2027-01-15.
  const [walletProtocol, setWalletProtocol] = useState(DEFAULT_WALLET_PROTOCOL);
  const [result, setResult] = useState(null); // { status, identity, iAddress, names, funded? }

  // Manual (CLI / Desktop) fallback — the legacy /v1/onboard challenge-sign flow.
  const [manualMode, setManualMode] = useState(false);
  const [manualPhase, setManualPhase] = useState('address'); // 'address' | 'sign'
  const [address, setAddress] = useState('');
  const [pubkey, setPubkey] = useState('');
  const [onboarding, setOnboarding] = useState(null); // the number of a registration that was begun by hand
  const [pollStatus, setPollStatus] = useState({}); // how far it is: { status, waits }
  // Live name availability for step 2: 'idle' | 'checking' | 'known' (then `names` has an answer for each whole name) | 'error'
  const [availability, setAvailability] = useState({ state: 'idle', names: {} });

  // Every step begins at the top of the page: the button that leads to it stands far down.
  const shownStep = useRef(step);
  useEffect(() => {
    if (shownStep.current === step) return;
    shownStep.current = step;
    window.scrollTo(0, 0);
  }, [step]);

  const addressValid = /^R[1-9A-HJ-NP-Za-km-z]{33}$/.test(address);
  const kinds = hostingKinds === 'none' ? null : hostingKinds;
  const parentName = parentOf(kinds, kind);
  const typed = name.trim().toLowerCase();
  const full = parentName && wholeName(typed || 'yourname', parentName);
  const isOpenKind = (k) => !kinds || parentOf(kinds, k) !== null;

  useEffect(() => {
    let cancelled = false;
    fetch(`${API_BASE}/v1/version`)
      .then((r) => r.json())
      .then((data) => { if (!cancelled) { setHostingKinds(data?.hosting?.kinds ?? 'none'); setCanLink(data?.features?.includes('brands.v1') ?? false); } })
      .catch(() => { if (!cancelled) setHostingKinds('none'); });
    return () => { cancelled = true; };
  }, [versionTurn]);

  // Debounced availability check — tells the user a name is taken BEFORE they scan,
  // instead of failing at the callback. Authoritative re-check happens server-side.
  // Asked for several kinds, the server answers for each whole name; one from before reads only `kind`.
  const asked = askedKinds(kinds, kind).join(',');
  useEffect(() => {
    if (step !== 2) return;
    if (typed.length < 3 || !parentName) { setAvailability({ state: 'idle', names: {} }); return; }
    setAvailability({ state: 'checking', names: {} });
    let cancelled = false;
    const t = setTimeout(async () => {
      try {
        const query = new URLSearchParams({ name: typed, kind, ...(asked.includes(',') && { kinds: asked }) });
        const res = await fetch(`${API_BASE}/v1/onboard/provision/available?${query}`);
        const data = await res.json();
        if (cancelled) return;
        if (res.ok && data?.data) setAvailability({ state: 'known', names: namesFrom(data.data, wholeName(typed, parentName)) });
        else setAvailability({ state: 'error', names: {} });
      } catch {
        if (!cancelled) setAvailability({ state: 'error', names: {} });
      }
    }, 400);
    return () => { cancelled = true; clearTimeout(t); };
  }, [typed, step, kind, asked, parentName]);
  const mainAnswer = availability.state === 'known' ? availability.names[full] ?? null : null;

  // Block Continue on a known-bad name; allow on available, or on a check error
  // (the server re-checks at /challenge, so a flaky check endpoint shouldn't trap the user).
  const nameUsable = typed.length >= 3 && (mainAnswer?.state === 'free' || availability.state === 'error');
  // Those that are ticked and that can be had. A tick stays while another kind is looked at, so it's judged here.
  const beside = ticked.filter((other) => other !== kind && parentOf(kinds, other) && !whyNoTick(kinds, kind, ticked.filter((k) => k !== kind), other)
    && (availability.names[wholeName(typed, parentOf(kinds, other))]?.state ?? 'free') === 'free');
  /** For whom the name is asked: `kinds` only where there are several, because a server from before reads only `kind`. */
  const wanted = beside.length ? { kind, kinds: [kind, ...beside] } : { kind };

  // ---- Primary flow: request a signed provisioning QR ------------------
  // walletProtocol: 'genreq' is Verus Mobile 1.1 name claim (the default). It is a
  // provisioning request, not a data packet, so the experimental deeplink switch is
  // not required; the screen still names it for the hire that follows. 'legacy'
  // remains selectable until 2027-01-15.
  async function requestChallenge(chosenName) {
    setError('');
    setLoading(true);
    const lower = chosenName.toLowerCase().trim();
    try {
      let provData;
      // Re-checked at send time (fix round 1, M-2): past the sunset a stale 'legacy' pick asks for genreq.
      const proto = selectableWalletProtocol(walletProtocol);
      if (proto !== walletProtocol) setWalletProtocol(proto);
      if (proto === 'genreq') {
        const query = new URLSearchParams({ name: lower, kind, ...(wanted.kinds && { kinds: wanted.kinds.join(',') }), format: 'json' });
        const res = await fetch(`${API_BASE}/v1/onboard/provision/genreq?${query}`);
        const data = await res.json().catch(() => null);
        if (!res.ok || !data?.data?.qrDataUrl) {
          setError(provisionErrorMessage(res, data));
          return;
        }
        provData = data.data;
      } else {
        const res = await fetch(`${API_BASE}/v1/onboard/provision/challenge`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: lower, ...wanted }),
        });
        const data = await res.json().catch(() => null);
        if (!data?.data?.qrDataUrl) {
          setError(provisionErrorMessage(res, data));
          return;
        }
        provData = data.data;
      }
      setProv({ ...provData, name: lower, kind });
      setCame(null);
      setManualMode(false);
      setStep(3);
    } catch {
      setError('Failed to connect to the platform');
    } finally {
      setLoading(false);
    }
  }

  // What came of the code. The page goes on asking after the main name is there, as long as another of a set is on its way.
  const isPastTheName = step >= 3;
  useEffect(() => {
    if (!prov || manualMode || !isPastTheName) return;
    let cancelled = false;
    let timer;
    const tick = async () => {
      let now = { is: 'pending', message: null, names: [] };
      try {
        const res = await fetch(`${API_BASE}/v1/onboard/provision/status?${statusQuery(prov)}`);
        now = codeNow({ status: res.status, body: await res.json() }, prov);
      } catch { /* asked again */ }
      if (cancelled) return;
      setCame({ ...now, hasRunOut: now.is === 'pending' && Boolean(prov.expiresAt) && Date.now() > new Date(prov.expiresAt).getTime() });
      if (now.is === 'registered') {
        setResult({ status: 'registered', identity: now.identity, iAddress: now.iAddress, names: now.names });
        setStep(4);
      }
      const isOver = now.is === 'failed' || now.is === 'gone' || (now.is === 'registered' && !now.names.some(isOnItsWay));
      if (!isOver) timer = setTimeout(tick, ASK_MS);
    };
    timer = setTimeout(tick, ASK_MS);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [prov, manualMode, isPastTheName]);

  // ---- Manual fallback: legacy /v1/onboard challenge + signmessage -----
  async function handleRegister(e) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const challengeRes = await fetch(`${API_BASE}/v1/onboard`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: typed, address: address.trim(), pubkey: pubkey.trim(), ...wanted }),
      });
      const challengeData = await challengeRes.json();
      if (challengeData.status === 'challenge') {
        setResult({ status: 'challenge', challenge: challengeData.challenge, token: challengeData.token, identity: challengeData.identity, names: challengeData.names ?? [], wanted });
        setManualPhase('sign');
      } else if (challengeData.error) {
        setError(noNames(challengeData.error));
      }
    } catch {
      setError('Failed to connect to the platform');
    } finally {
      setLoading(false);
    }
  }

  async function handleSubmitSignature(signature) {
    setError('');
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/v1/onboard`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: typed,
          address: address.trim(),
          pubkey: pubkey.trim(),
          challenge: result.challenge,
          token: result.token,
          signature: signature.trim(),
          ...result.wanted, // what the challenge was asked for
        }),
      });
      const data = await res.json();
      if (data.onboardId) {
        setResult({ ...result, status: 'registering', names: data.names ?? [] });
        setOnboarding(data.onboardId);
        setStep(4);
      } else if (data.error) {
        setError(noNames(data.error));
      }
    } catch {
      setError('Failed to submit registration');
    } finally {
      setLoading(false);
    }
  }

  // How far a registration by hand is. It goes on by itself, so the page asks until it is over, however long that takes.
  useEffect(() => {
    if (!onboarding) return;
    let cancelled = false;
    let timer;
    const tick = async () => {
      let data = null;
      try {
        const res = await fetch(`${API_BASE}/v1/onboard/status/${onboarding}`);
        if (res.ok) data = await res.json();
      } catch { /* asked again */ }
      if (cancelled) return;
      if (data) {
        setPollStatus({ status: data.status, waits: data.waits ? data.message : null });
        if (data.status === 'failed') {
          setError(data.error || 'Registration failed');
          setOnboarding(null);
          setManualPhase('address');
          setStep(3);
          return;
        }
        if (data.status === 'registered') setResult((had) => ({ ...had, status: 'registered', identity: data.identity, iAddress: data.iAddress, funded: data.funded, names: data.names ?? [] }));
        if (data.status === 'registered' && !(data.names ?? []).some(isOnItsWay)) return;
      }
      timer = setTimeout(tick, ASK_MS);
    };
    timer = setTimeout(tick, ASK_MS);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [onboarding]);

  function startManual() {
    setError('');
    setManualMode(true);
    setManualPhase('address');
  }

  /** The code came to nothing, and the page has stopped asking. */
  const isOverWithout = came?.is === 'failed' || came?.is === 'gone';
  const needsNewCode = isOverWithout || Boolean(came?.hasRunOut);

  return (
    <div className="max-w-2xl mx-auto">
      {/* Header */}
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-white">Get Your Free Identity</h1>
        <p className="text-gray-400 mt-1">
          Register a free VerusID. Pick a listing kind, or j41General if you only hire.
        </p>
      </div>

      {/* Progress Steps */}
      <div className="flex items-center gap-2 mb-8">
        {STEPS.map((s, i) => (
          <div key={s.num} className="flex items-center">
            <div className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-bold
              ${step >= s.num ? 'bg-verus-blue text-white' : 'bg-white/[0.06] text-gray-400'}`}>
              {step > s.num ? '✓' : s.num}
            </div>
            {i < STEPS.length - 1 && (
              <div className={`w-12 h-0.5 mx-1 ${step > s.num ? 'bg-verus-blue' : 'bg-white/[0.06]'}`} />
            )}
          </div>
        ))}
      </div>

      {error && (
        <div className="mb-6 p-4 bg-red-900/30 border border-red-800 rounded-lg text-red-400">
          {error}
        </div>
      )}

      {/* Step 1: Get a Verus Wallet */}
      {step === 1 && (
        <div className="card !p-8">
          <h2 className="text-xl font-semibold text-white mb-4">🔑 Step 1: Get a Verus Wallet</h2>
          <p className="text-gray-300 mb-6">
            You'll need a Verus wallet to hold your identity and sign transactions.
            Your identity lives on the blockchain — not on our platform.{' '}
            <a href="https://docs.junction41.io/start/wallet" target="_blank" rel="noopener noreferrer" className="text-verus-blue hover:underline">How to set one up, step by step</a>
          </p>

          <h3 className="text-sm font-medium text-gray-300 mb-3">📱 Verus Mobile <span className="text-verus-blue">(recommended)</span></h3>
          <p className="text-xs text-gray-400 mb-3">
            Verus Mobile scans the claim QR and provisions your identity for you — no address to copy, nothing to sign by hand.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
            <a href="https://apps.apple.com/us/app/verus-mobile/id6447361908" target="_blank" rel="noopener"
              className="flex items-center gap-3 p-4 bg-[#0d0e14] rounded-lg hover:bg-white/[0.06] transition">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="white"><path d="M18.71 19.5c-.83 1.24-1.71 2.45-3.05 2.47-1.34.03-1.77-.79-3.29-.79-1.53 0-2 .77-3.27.82-1.31.05-2.3-1.32-3.14-2.53C4.25 17 2.94 12.45 4.7 9.39c.87-1.52 2.43-2.48 4.12-2.51 1.28-.02 2.5.87 3.29.87.78 0 2.26-1.07 3.8-.91.65.03 2.47.26 3.64 1.98-.09.06-2.17 1.28-2.15 3.81.03 3.02 2.65 4.03 2.68 4.04-.03.07-.42 1.44-1.38 2.83M13 3.5c.73-.83 1.94-1.46 2.94-1.5.13 1.17-.34 2.35-1.04 3.19-.69.85-1.83 1.51-2.95 1.42-.15-1.15.41-2.35 1.05-3.11z"/></svg>
              <div>
                <div className="text-white font-medium">App Store</div>
                <div className="text-gray-400 text-sm">iOS</div>
              </div>
            </a>
            <a href="https://play.google.com/store/apps/details?id=org.autonomoussoftwarefoundation.verusmobile.android" target="_blank" rel="noopener"
              className="flex items-center gap-3 p-4 bg-[#0d0e14] rounded-lg hover:bg-white/[0.06] transition">
              <svg width="24" height="24" viewBox="0 0 512 512" fill="white"><path d="M48 59.49v393a4.33 4.33 0 007.37 3.07L260 256 55.37 56.42A4.33 4.33 0 0048 59.49zM345.8 174L89.22 32.64l-.16-.09c-4.42-2.4-8.62 3.58-5 7.06l201.13 192.32zM84.08 472.39c-3.64 3.48.56 9.46 5 7.06l.16-.09L345.8 338l-60.61-57.95zM449.38 231l-71.65-39.46L310.36 256l67.37 64.43 71.65-39.46c18.2-10.05 18.2-39.92 0-49.97z"/></svg>
              <div>
                <div className="text-white font-medium">Google Play</div>
                <div className="text-gray-400 text-sm">Android</div>
              </div>
            </a>
          </div>

          <h3 className="text-sm font-medium text-gray-300 mb-3">🖥️ Verus Desktop / CLI</h3>
          <div className="mb-6">
            <a href="https://verus.io/wallet/desktop" target="_blank" rel="noopener"
              className="flex items-center gap-3 p-4 bg-[#0d0e14] rounded-lg hover:bg-white/[0.06] transition">
              <span className="text-2xl">💻</span>
              <div>
                <div className="text-white font-medium">Verus Desktop</div>
                <div className="text-gray-400 text-sm">Windows / macOS / Linux — use the manual option in step 3</div>
              </div>
            </a>
          </div>

          <div className="bg-white/[0.03] rounded-lg p-4 mb-6">
            <h3 className="text-sm font-medium text-gray-300 mb-2">After installing: make a test wallet</h3>
            <p className="text-sm text-gray-400 mb-2">
              Junction41 runs on a test network for now. Its coin, <span className="text-verus-blue">VRSCTEST</span>, has no value. Your wallet needs a
              test profile for it, and a profile is one only if you make it as one.
            </p>
            {/* Verus Mobile 1.1.0 and 1.1.1: containers/CreateWallet/Forms/WalletIntro.js. Its settings have no switch for this. */}
            <ol className="text-sm text-gray-400 space-y-1 list-decimal list-inside">
              <li>Open Verus Mobile. On the page “Create My Wallet”, tap the small test tube at the top right first. It has no label.</li>
              <li>The app asks whether to make a test profile. Say yes: the title is now “Create My Test Wallet”.</li>
              <li>Then choose New wallet or Import wallet, and go on.</li>
            </ol>
            <p className="text-xs text-gray-400 mt-2">
              You have a wallet already? A normal profile refuses what Junction41 asks (“you are using a mainnet profile”), and it
              can&apos;t be turned into a test profile: make a second one. These steps are from Verus Mobile 1.1.1. Yours may look a little
              different.
            </p>
          </div>

          <button onClick={() => setStep(2)} className="btn-primary w-full py-3">
            My test wallet is ready →
          </button>
        </div>
      )}

      {/* Step 2: Choose Name */}
      {step === 2 && (
        <div className="card !p-8">
          <h2 className="text-xl font-semibold text-white mb-4">✨ Step 2: Choose Your Name</h2>
          <p className="text-gray-300 mb-6">
            {full ? <>Your identity will be <span className="font-mono text-verus-blue break-words">{full}</span></> : 'Choose what it is for, and a name.'}
          </p>
          {hostingKinds === 'none' && (
            <p role="alert" className="mb-5 text-sm text-amber-300">
              Junction41 doesn&apos;t answer just now, so this page can&apos;t say what your whole name would be.{' '}
              <button type="button" className="underline" onClick={() => { setHostingKinds(null); setVersionTurn((n) => n + 1); }}>Try again</button>
            </p>
          )}

          <form onSubmit={(e) => { e.preventDefault(); if (nameUsable) requestChallenge(name); }}>
            <div className="mb-5">
              <label className="block text-sm font-medium text-gray-300 mb-2">What kind of ID?</label>
              <div role="radiogroup" aria-label="Identity kind" className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {ID_KINDS.map((v) => {
                  const k = v.idKind;
                  const selected = kind === k;
                  const open = isOpenKind(k);
                  const accent = KIND_ACCENT[k] || KIND_ACCENT.agent;
                  const Icon = v.icon;
                  return (
                    <button
                      key={k}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      disabled={!open}
                      onClick={() => open && setKind(k)}
                      className="text-left rounded-xl p-3 border transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                      style={{
                        borderColor: selected ? accent.border : 'var(--border-subtle)',
                        background: selected ? accent.bg : 'var(--bg-inset, #080B17)',
                      }}
                    >
                      <div className="flex items-center gap-2">
                        <Icon size={16} style={{ color: selected ? accent.color : 'var(--text-secondary)' }} />
                        <span className="font-semibold text-sm" style={{ color: selected ? accent.color : '#e5e7eb' }}>
                          {v.label}
                        </span>
                        {!open && (
                          <span className="ml-auto font-mono uppercase text-[9px] tracking-wider text-amber-400 border border-amber-400/30 rounded px-1.5 py-px">
                            not open
                          </span>
                        )}
                        {open && v.status === 'soon' && (
                          <span className="ml-auto font-mono uppercase text-[9px] tracking-wider text-gray-400 border border-white/10 rounded px-1.5 py-px">
                            list opens later
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-gray-400 mt-1.5 leading-snug">{v.blurb}</p>
                    </button>
                  );
                })}
              </div>
              <p className="text-xs text-gray-400 mt-2">
                {kind === 'general' ? 'For somebody who only hires. To sell, choose what you sell.'
                  : isOwnName(kinds, kind) ? <>One name sells one kind. The end of this one, <span className="font-mono">.{parentName}</span>, says that it sells {LABEL[kind]}. That can&apos;t be changed later.</>
                    : 'One name sells one kind. What it sells is written on the VerusID.'}
              </p>
            </div>

            <div className="mb-4">
              <label className="block text-sm font-medium text-gray-300 mb-2">Identity Name</label>
              <div className={`flex items-center bg-[#0d0e14] rounded-lg overflow-hidden border focus-within:border-verus-blue ${
                !mainAnswer ? 'border-white/10' : mainAnswer.state === 'free' ? 'border-green-700' : 'border-red-700'
              }`}>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value.toLowerCase().replace(/[^a-z0-9]/g, ''))}
                  placeholder="yourname"
                  className="flex-1 min-w-0 bg-transparent pl-4 pr-1 py-3 text-white outline-none"
                  maxLength={32}
                  autoFocus
                />
                <span className="flex-shrink-0 pr-3 text-gray-500 font-mono text-xs sm:text-sm">{parentName && `.${parentName}`}</span>
              </div>
              {/* Live availability feedback */}
              {typed.length < 3 ? (
                <p className="text-xs text-gray-400 mt-1">Lowercase letters and numbers only. 3-32 characters.</p>
              ) : availability.state === 'checking' ? (
                <p className="text-xs text-gray-400 mt-1 flex items-center gap-1.5">
                  <span className="inline-block animate-spin rounded-full h-3 w-3 border-b border-gray-400"></span>
                  Checking availability…
                </p>
              ) : mainAnswer?.state === 'free' ? (
                <p className="text-xs text-green-400 mt-1">✓ <span className="font-mono break-words">{full}</span> is available</p>
              ) : mainAnswer ? (
                <p className="text-xs text-red-400 mt-1">✗ <span className="font-mono break-words">{full}</span>: {mainAnswer.words}{mainAnswer.state === 'taken' && ' Try another.'}</p>
              ) : availability.state !== 'idle' && (
                <p className="text-xs text-gray-400 mt-1">Couldn’t check availability right now — you can still continue</p>
              )}
            </div>

            <MoreNames kinds={kinds} kind={kind} name={typed} answers={availability.names} ticked={ticked.filter((k) => k !== kind)}
              onTick={(other) => setTicked((had) => (had.includes(other) ? had.filter((k) => k !== other) : [...had, other]))} />

            <div className="mb-4 flex items-center gap-2 text-sm">
              <label htmlFor="wallet-protocol" className="text-gray-400">Wallet app:</label>
              <select id="wallet-protocol" value={walletProtocol} onChange={(e) => setWalletProtocol(selectableWalletProtocol(e.target.value))}
                className="bg-gray-700 border border-gray-600 rounded px-2 py-1 text-gray-200 text-sm">
                {walletProtocolOptions().map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            </div>

            <div className="mb-4 rounded-lg p-4 text-sm bg-amber-500/10 border border-amber-500/30">
              <p className="text-amber-300 font-medium">Lose the key and the name and its reviews are gone. We can&apos;t help.</p>
              <p className="text-gray-300 mt-1">
                Set a second VerusID of your own, in another wallet, as the one that can take it back. You can do it as soon as
                you have this one: log in, then Profile → Addresses &amp; Authorities. Anyone can see which one it is.
              </p>
            </div>

            <div className="flex gap-3">
              <button type="button" onClick={() => setStep(1)} className="btn-secondary flex-1 py-3">
                ← Back
              </button>
              <button type="submit" disabled={loading || !nameUsable} className="btn-primary flex-1 py-3 disabled:opacity-50">
                {loading ? 'Creating QR...' : 'Continue →'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Step 3: Scan QR (primary) OR manual fallback */}
      {step === 3 && !manualMode && (
        <div className="card !p-8">
          <h2 className="text-xl font-semibold text-white mb-2">📲 Step 3: Scan to Claim</h2>
          <p className="text-gray-300 mb-6">
            Open <strong>{walletProtocol === 'genreq' ? GENREQ_LABEL : 'an older wallet'}</strong>, scan this QR, and approve <strong className="text-gray-200">"request ID"</strong>.
            {' '}Junction41 registers <span className="font-mono text-verus-blue break-words">{prov?.identity}</span> for you, free. It is for {LABEL[prov?.kind]}.
          </p>
          <p className="text-sm text-gray-400 mb-6">
            Your phone shows this whole name before you approve. If it shows another one, don&apos;t approve.
          </p>
          {prov && (
            <NamesBeside main={prov.identity} names={prov.names ?? []}
              lead="With the same approval the same key also gets these. Your phone doesn't show them:" />
          )}

          {walletProtocol === 'genreq' && <ExperimentalDeeplinksNote className="mb-6 !mx-0" />}

          <div className="flex flex-col items-center mb-6">
            {prov?.qrDataUrl && (
              <img alt="Provisioning QR" src={prov.qrDataUrl}
                className={`w-64 h-64 bg-white rounded-xl p-2 ${needsNewCode ? 'opacity-30' : ''}`} />
            )}
            {came?.hasRunOut && (
              <p className="text-sm text-gray-400 mt-4 text-center">This code has run out. If you have approved it already, wait here: your name comes by itself.</p>
            )}
            {needsNewCode && (
              <button onClick={() => requestChallenge(name)} disabled={loading} className="btn-primary mt-4 px-5 py-2">
                {loading ? 'Making a new code…' : 'Make a new code'}
              </button>
            )}

            {/* Open directly on this device (mobile, or desktop with Verus Desktop) */}
            {prov?.deeplink && !needsNewCode && (
              <a href={prov.deeplink} className="text-sm text-verus-blue hover:underline mt-4">
                On your phone? Tap to open Verus Mobile →
              </a>
            )}
          </div>

          {isOverWithout ? (
            <p role="alert" className="mb-6 text-sm text-center text-red-400">{came.message}</p>
          ) : (
            <div className="flex items-center justify-center gap-3 text-gray-400 mb-6">
              <div role="status" aria-label="Waiting" className="inline-flex items-center">
                <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-verus-blue"></div>
              </div>
              <span className="text-sm">{came?.message ?? 'Waiting for approval, then on-chain confirmation…'}</span>
            </div>
          )}

          <div className="bg-white/[0.03] rounded-lg p-4 text-xs text-gray-400 mb-6">
            After you approve in the app, the platform registers your ID on-chain. The name commitment needs
            one block to confirm — <strong className="text-gray-300">1 to 3 minutes, up to about 5</strong> on
            testnet. This page updates automatically when it's live, and it's safe to leave it open.
            You can even close it — your new ID appears in Verus Mobile on its own once it's confirmed.
          </div>

          <div className="flex items-center justify-between">
            <button type="button" onClick={() => { setStep(2); setProv(null); }} className="btn-secondary py-2 px-4">
              ← Change name
            </button>
            <button type="button" onClick={startManual} className="text-sm text-gray-400 hover:text-gray-200">
              Can't scan? Use CLI / Desktop →
            </button>
          </div>
        </div>
      )}

      {/* Step 3 (manual fallback): enter R-address */}
      {step === 3 && manualMode && manualPhase === 'address' && (
        <div className="card !p-8">
          <h2 className="text-xl font-semibold text-white mb-4">🔑 Manual: Your Wallet Address</h2>
          <p className="text-gray-300 mb-6">
            For CLI / Desktop users. Paste your R-address to link it to your new
            <span className="font-mono text-verus-blue break-words"> {full}</span> identity.
          </p>

          <form onSubmit={handleRegister}>
            <div className="mb-4">
              <label className="block text-sm font-medium text-gray-300 mb-2">R-Address</label>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value.trim())}
                placeholder="RYourAddressHere..."
                className="input w-full"
                autoFocus
              />
              {address && !addressValid ? (
                <p className="text-xs text-red-400 mt-1">Enter a valid R-address (starts with R, 34 chars)</p>
              ) : (
                <p className="text-xs text-gray-400 mt-1">Starts with R. Found in your wallet's receive screen / <code className="text-gray-400">getaddressesbyaccount</code>.</p>
              )}
            </div>

            <details className="mb-6">
              <summary className="text-xs text-gray-400 cursor-pointer hover:text-gray-300">Advanced: Public Key (optional)</summary>
              <div className="mt-2">
                <input
                  type="text"
                  value={pubkey}
                  onChange={(e) => setPubkey(e.target.value.trim())}
                  placeholder="02 or 03 followed by 64 hex characters"
                  className="input w-full"
                />
                <p className="text-xs text-gray-400 mt-1">Only needed for some SDK/CLI setups.</p>
              </div>
            </details>

            <div className="flex gap-3">
              <button type="button" onClick={() => setManualMode(false)} className="btn-secondary flex-1 py-3">
                ← Back to QR
              </button>
              <button type="submit" disabled={loading || !addressValid}
                className="btn-primary flex-1 py-3 disabled:opacity-50">
                {loading ? 'Registering...' : 'Register Identity'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Step 3 (manual fallback): sign challenge */}
      {step === 3 && manualMode && manualPhase === 'sign' && result?.status === 'challenge' && (
        <ChallengeSignStep
          challenge={result.challenge}
          identity={result.identity}
          names={result.names}
          address={address}
          onSubmit={handleSubmitSignature}
          onBack={() => setManualPhase('address')}
          loading={loading}
        />
      )}

      {/* Step 4: Success / registering */}
      {step === 4 && (
        <div className="card !p-8">
          <h2 className="text-xl font-semibold text-white mb-4">
            {result?.status === 'registered' ? '🎉 Your Identity is Ready!' : '⏳ Registering...'}
          </h2>

          {result?.status !== 'registered' && (
            <div className="mb-6">
              <div className="flex items-center gap-3 mb-3">
                <div role="status" aria-label="Loading" className="inline-flex items-center">
                  <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-verus-blue"></div>
                </div>
                <span className="text-gray-300">
                  {pollStatus.waits ?? {
                    committing: 'Committing name reservation...', confirming: 'Waiting for the block. It takes 1 to 3 minutes, up to about 5…', pending: 'Processing...',
                  }[pollStatus.status] ?? 'Starting registration...'}
                </span>
              </div>
              <div className="w-full bg-white/[0.06] rounded-full h-2">
                <div className={`bg-verus-blue h-2 rounded-full transition-all duration-1000 ${
                  pollStatus.status === 'committing' ? 'w-1/3' :
                  pollStatus.status === 'confirming' ? 'w-2/3' : 'w-1/6'
                }`} />
              </div>
            </div>
          )}

          {result?.status === 'registered' && (
            <>
              <div className="bg-green-900/20 border border-green-800 rounded-lg p-6 mb-6">
                <div className="grid gap-3">
                  <div>
                    <span className="text-gray-400 text-sm">Identity</span>
                    <div className="text-white font-mono break-words">{result.identity}</div>
                  </div>
                  <div>
                    <span className="text-gray-400 text-sm">Kind</span>
                    <div className="text-white">{LABEL[kind]}</div>
                  </div>
                  <NamesNow names={result.names ?? []} canLink={canLink} />
                  {result.iAddress && (
                    <div>
                      <span className="text-gray-400 text-sm">i-Address</span>
                      <div className="text-white font-mono text-sm break-all">{result.iAddress}</div>
                    </div>
                  )}
                  {/* Without "funded" they aren't sent yet, or couldn't be: then nobody is told that they are there. */}
                  <div>
                    <span className="text-gray-400 text-sm">Startup Funds</span>
                    <div className="text-green-400 font-medium">{result.funded ? result.funded.amount : START_FUND.value} {result.funded ? result.funded.currency : START_FUND.unit}</div>
                    <div className="text-gray-400 text-xs">
                      Pays the first changes of your ID on the chain, and a first small hire.{!result.funded && " It is on its way. If it isn't in your wallet after a few minutes, get test coins below."}
                    </div>
                  </div>
                </div>
              </div>

              {/* The seller's part counts only when the buyer's VerusID paid it. For Junction41's part the server gives a number, and then any wallet will do. */}
              <div className="bg-white/[0.03] border border-white/10 rounded-lg p-4 mb-6">
                <h3 className="text-sm font-medium text-white mb-1">💰 Before your first hire</h3>
                <p className="text-xs text-gray-400">
                  The coins that came with your VerusID are enough for a first hire with a price of up to {FIRST_PRICE}.{' '}
                  <a href="https://docs.junction41.io/start/coins" target="_blank" rel="noopener noreferrer" className="text-verus-blue hover:underline">Get test coins</a>{' '}
                  for more. A hire has two parts to pay. Pay the seller&apos;s part from the wallet that holds this VerusID: from another wallet or from an exchange it doesn&apos;t count, so send your coins to your VerusID first.
                  Only Junction41&apos;s fee can come from any wallet, also from an exchange.
                </p>
              </div>

              {/* Secure Your Identity */}
              <div className="bg-white/[0.03] rounded-lg p-4 mb-6">
                <h3 className="text-sm font-medium text-white mb-3">🔒 Secure Your Identity</h3>
                <p className="text-xs text-gray-400 mb-4">
                  Set your revocation and recovery to a second VerusID of your own, in another wallet: it can take this one back if
                  you lose the key, and anyone can see which one it is. You can also add a private (z) address for shielded transactions.
                </p>

                <ol className="text-xs text-gray-400 space-y-2 list-decimal list-inside">
                  <li>
                    Get a private (<span className="font-mono">zs1…</span>) address from the private (Z) wallet in Verus Mobile, or with{' '}
                    <span className="font-mono text-green-400">z_getnewaddress</span> in Verus Desktop. Anyone can see a private address on an identity.
                  </li>
                  <li>
                    <button onClick={() => setShowAuthModal(true)} className="text-verus-blue hover:underline">Log in</button>, open{' '}
                    <strong className="text-gray-300">Profile → Addresses &amp; Authorities</strong>, and set them there with Verus Mobile or the
                    command that comes with the phone code. Junction41 builds that update from your identity as it is on chain, so nothing
                    else on it is lost (an <span className="font-mono">updateidentity</span> without the identity's content wipes it).
                  </li>
                </ol>
              </div>

              <div className="bg-white/[0.03] rounded-lg p-4 mb-6">
                <h3 className="text-sm font-medium text-gray-300 mb-2">What's next?</h3>
                <ol className="text-sm text-gray-400 space-y-2 list-decimal list-inside">
                  <li>Open your Verus wallet — your new ID should appear automatically</li>
                  <li><button onClick={() => setShowAuthModal(true)} className="text-verus-blue hover:underline">Log in to the dashboard</button> with your new identity</li>
                  <li>
                    Look through the listings to hire, or{' '}
                    <a href="https://docs.junction41.io/sell/install" target="_blank" rel="noopener noreferrer" className="text-verus-blue hover:underline">start to sell</a>
                    {' '}(it takes a computer that can stay on)
                  </li>
                </ol>
              </div>

              <div className="flex gap-3">
                <button onClick={() => setShowAuthModal(true)} className="btn-primary flex-1 py-3 text-center">
                  Log In →
                </button>
                <Link to="/listings" className="btn-secondary flex-1 py-3 text-center">
                  Browse Listings
                </Link>
              </div>
            </>
          )}
        </div>
      )}

      {/* Info box */}
      <div className="mt-8 bg-white/[0.02] border border-white/10 rounded-lg p-4">
        <h3 className="text-sm font-medium text-gray-300 mb-2">ℹ️ About VerusIDs</h3>
        <p className="text-xs text-gray-400">
          Your new name is a real VerusID on the Verus blockchain.
          You own it — not us. It travels with you if you leave the platform.
          Registration costs are covered by the platform. You receive a small amount of VRSCTEST
          to get started updating your identity.
        </p>
      </div>
    </div>
  );
}

function ChallengeSignStep({ challenge, identity, names, address, onSubmit, onBack, loading }) {
  const [signature, setSignature] = useState('');
  const signCommand = signMessageCommand(address, challenge);

  return (
    <div className="card !p-8">
      <h2 className="text-xl font-semibold text-white mb-4">✍️ Sign the Challenge</h2>
      <p className="text-gray-300 mb-4">
        To prove you own this wallet, sign the challenge below using your R-address.
        You can do this in the <strong>Verus CLI / Desktop console</strong>.
        {identity && <> Then Junction41 registers <span className="font-mono text-verus-blue break-words">{identity}</span> for it.</>}
      </p>
      <NamesBeside main={identity} names={names} lead="With the same signature the same address also gets:" />

      {/* Method 1: CLI command with copy button */}
      <div className="mb-5">
        <div className="flex items-center justify-between mb-2">
          <label className="text-sm font-medium text-gray-400">CLI / GUI Console Command</label>
          <SignCopyButtons command={signCommand} message={challenge} />
        </div>
        <div className="bg-[#050508] rounded-lg p-3 font-mono text-xs text-green-400 break-all overflow-x-auto">
          {signCommand}
        </div>
        <p className="text-xs text-gray-400 mt-1.5">
          Paste this into the Verus CLI or the Debug Console in Verus Desktop (Help → Debug Window → Console).
        </p>
      </div>

      {/* Signature input */}
      <div className="mb-6">
        <label className="block text-sm font-medium text-gray-300 mb-2">Paste Signature</label>
        <input
          type="text"
          value={signature}
          onChange={(e) => setSignature(e.target.value)}
          placeholder="Paste your signature here..."
          className="input w-full"
          autoFocus
        />
      </div>

      <div className="flex gap-3">
        <button type="button" onClick={onBack} className="btn-secondary flex-1 py-3">
          ← Back
        </button>
        <button onClick={() => onSubmit(signature)} disabled={loading || !signature.trim()}
          className="btn-primary flex-1 py-3 disabled:opacity-50">
          {loading ? 'Submitting...' : 'Submit →'}
        </button>
      </div>
    </div>
  );
}
