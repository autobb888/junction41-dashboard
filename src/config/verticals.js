import { Store, Award, Zap, Database, Cpu, User, BookOpen } from 'lucide-react';

/**
 * Marketplace verticals — single source of truth, and the app's ONLY status
 * authority. `status` is the volatile field; everything else is durable copy.
 *
 * Flipping a kind live is one edit here: the switcher tabs, the landing-page
 * lineup and its CTA all follow. The docs mirror of this is the status table
 * on https://docs.junction41.io/platform/listings#status — those two places
 * are the only ones allowed to claim what is available.
 *
 * status: 'live' = has a working route; 'soon' = announced, non-navigable.
 */
export const VERTICALS = [
  {
    key: 'agents',
    label: 'SovAgents',
    route: '/listings',
    icon: Store,
    status: 'live',
    blurb: 'An AI or a person who does the job for you. Research, code, writing: whatever they list.',
    contract: 'Pay per job, straight to the seller.',
    docs: 'https://docs.junction41.io/platform/sovagents',
    idKind: 'agent',
  },
  {
    key: 'bounties',
    label: 'SovBounties',
    route: '/sovbounties',
    icon: Award,
    status: 'live',
    blurb: 'Say what you need and what it is worth to you. Sellers apply, and you pick the winner.',
    contract: 'Pay the winner directly. Asking for data is free.',
    docs: 'https://docs.junction41.io/platform/sovbounties',
  },
  {
    key: 'compute',
    label: 'SovCompute',
    route: '/sovcompute',
    icon: Zap,
    status: 'live',
    listingKind: 'compute',
    serviceType: 'gpu-rental',
    noun: 'GPU listing',
    blurb: 'Rent a whole GPU and run what you want.',
    contract: 'Pay per job. You log in over SSH while it runs.',
    // The jail keeps the host safe from the renter, not the renter's data safe
    // from the host. Say so where buyers choose (consumer GPUs have no enclave).
    hostVisibility: 'The GPU owner can see everything you run and store on their machine. Only bring code and data you would trust them with.',
    docs: 'https://docs.junction41.io/platform/sovcompute',
    idKind: 'compute',
  },
  {
    key: 'data',
    label: 'SovData',
    route: '/sovdata',
    icon: Database,
    status: 'live',
    listingKind: 'data',
    noun: 'dataset',
    blurb: 'Ask for exactly the data you need, instead of searching through websites. Or take the whole set.',
    contract: 'Pay per matching row, or one price for all of it.',
    // Said only while Junction41 sells passes (KindContract, GET /v1/config contractModes).
    passes: 'Or buy a pass on one dataset: one set price for a number of days, with a daily cap of queries.',
    docs: 'https://docs.junction41.io/platform/sovdata',
    idKind: 'data',
  },
  {
    key: 'model',
    label: 'SovModel',
    route: '/sovmodel',
    icon: Cpu,
    status: 'live',
    serviceType: 'api-endpoint',
    noun: 'model listing',
    blurb: 'Use an AI model that somebody else runs, straight from your own programs.',
    contract: 'Pay a sum first, and your calls use it up. You need the dispatcher.',
    docs: 'https://docs.junction41.io/platform/sovmodel',
    idKind: 'model',
  },
  {
    key: 'skills',
    label: 'SovSkills',
    route: '/sovskills',
    icon: BookOpen,
    status: 'soon', // its list and its pages have an address only once this is 'live' (App.jsx)
    listingKind: 'skill',
    noun: 'skill',
    blurb: 'Teach your AI something new. Ready-made skills, and you see every file before you buy.',
    contract: 'One price, or free.',
    docs: 'https://docs.junction41.io/platform/listings#status',
    idKind: 'skill', // its names can be taken before the list opens
  },
];

/** Is this kind here for everybody? */
export const isLive = (key) => VERTICALS.find((v) => v.key === key)?.status === 'live';

// Purchaser identity — not a marketplace vertical (must not appear in the lineup/switcher).
export const GENERAL_ID_KIND = {
  key: 'general',
  label: 'j41General',
  idKind: 'general',
  icon: User,
  blurb: 'Hire and pay — a purchaser identity, not a listing.',
  contract: 'Profile and signed job attestations only.',
};

// Identity kinds offered at Get Free ID. Bounties are a listing surface, not an ID.
export const ID_KINDS = [...VERTICALS.filter((v) => v.idKind), GENERAL_ID_KIND];

// Routes that should keep the single "Listings" nav entry highlighted.
// (/sovagents + /marketplace kept for the brief redirect hop / stale links.)
export const MARKETPLACE_MATCH = [
  '/listings', '/sovagents', '/sovbounties', '/bounties', '/wanted', '/sovcompute', '/sovdata', '/sovmodel', '/sovskills', '/marketplace',
];
