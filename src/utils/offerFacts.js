// What a listing says beside its price and its promises (`says` of GET /v1/services), in lines for people. All of it is the seller's word.
import { limitsLine } from '../offers/index.ts';
import { shown } from './visibleText.js';

const nameOf = (type, code) => { try { return new Intl.DisplayNames(['en'], { type, fallback: 'code' }).of(code); } catch { return code; } };
/** `pt-BR` as "Brazilian Portuguese". */
export const languageName = (code) => nameOf('language', code);

/** What the page of listings can be searched by. `pt` finds `pt-BR` too. */
export const LANGUAGES = ['en', 'es', 'pt', 'fr', 'de', 'it', 'nl', 'pl', 'cs', 'sv', 'uk', 'ru', 'el', 'tr', 'ar', 'he', 'hi', 'bn', 'id', 'vi', 'th', 'zh', 'ja', 'ko'];

const and = new Intl.ListFormat('en', { type: 'conjunction' });

function machineLine({ gpu, count = 1, vramGb, cpu, cores, ramGb, diskGb, region }) {
  const parts = [
    gpu && `${count > 1 ? `${count} × ` : ''}${shown(gpu)}${vramGb ? ` with ${vramGb} GB${count > 1 ? ' each' : ''}` : ''}`,
    cpu && shown(cpu), cores && `${cores} ${cores === 1 ? 'core' : 'cores'}`, ramGb && `${ramGb} GB of memory`, diskGb && `${diskGb} GB of disk`, region && `in ${nameOf('region', region)}`,
  ].filter(Boolean);
  return parts.length > 0 ? `The computer, as the seller says it: ${parts.join(', ')}.` : null;
}

/** The limits of a model. A listing in the older form has them in `rateLimits`; beside an offer nobody reads those. */
function limitsOf({ says, rateLimits }) {
  if (says) return says.limits;
  return Object.fromEntries(Object.entries(rateLimits ?? {}).filter(([, n]) => Number.isSafeInteger(n) && n > 0));
}

/** The languages, the computer, and for a model its limits, or that none are promised. A buyer reads pause, tokens and second try among the promises. */
export function factsOf(service) {
  const { says, serviceType } = service;
  return [
    says?.speaks?.length > 0 && `Speaks ${and.format(says.speaks.map(languageName))}.`,
    says?.machine && machineLine(says.machine),
    serviceType === 'api-endpoint' && limitsLine(limitsOf(service)),
  ].filter(Boolean);
}

/** A SovGuard that runs at the seller. Null: they don't say that they have one. */
export const sellersSovguard = ({ says }) => (says?.sovguard === 'own' ? "The seller says that a SovGuard of their own checks what comes in. Junction41 can't see whether it does." : null);
