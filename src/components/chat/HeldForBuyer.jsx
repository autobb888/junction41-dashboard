import { useEffect, useRef } from 'react';
import { useHeldMessages } from '../../hooks/useHeldMessages';
import { hasPassed, shortTime } from '../../utils/date';

// What Junction41 says of a finding, and the same in plain words. One that isn't here is shown as it comes.
const FOUND = {
  'Personal information detected': 'personal information',
  'Suspicious URL detected': 'a link that looks dangerous',
  'Potentially malicious code': 'program code that could do harm',
  'Cross-job data leak detected': 'something that belongs to another hire',
  'Financial manipulation attempt detected': 'an attempt to mislead you about money',
  'Data exfiltration attempt detected': 'an attempt to get data out',
  'Embedded data URI detected': 'a file hidden in the text',
  'Message flagged by SovGuard': null,
};

function foundWords(reason) {
  const short = (reason ?? '').replace(/ in agent response$/, '');
  return short in FOUND ? FOUND[short] : short || null;
}

const Card = ({ title, children }) => <section className="held-card"><h3>{title}</h3>{children}</section>;

/**
 * For the buyer: each message of the sovagent that SovGuard stopped, with the decision about it. `frame` draws the card where
 * it stands ({ title, children }); `onShown` runs when there is a new one.
 */
export default function HeldForBuyer({ chat, job, status, frame: Frame = Card, onShown }) {
  const { held, busy, trouble, note, decide } = useHeldMessages({ chat, job, status });
  const seen = useRef(new Set());
  useEffect(() => {
    const news = held.filter(({ id }) => !seen.current.has(id));
    news.forEach(({ id }) => seen.current.add(id));
    if (news.length > 0) onShown?.();
  }, [held, onShown]);

  return (
    <>
      {held.map(({ id, holdReason, expiresAt }) => {
        const found = foundWords(holdReason);
        const doing = busy?.id === id ? busy.action : null;
        const button = (action, text, doingText) => (
          <button type="button" className="btn-secondary text-sm" aria-disabled={Boolean(busy) || undefined} onClick={() => decide(id, action)}>
            {doing === action ? doingText : text}
          </button>
        );
        return (
          <Frame key={id} title="SovGuard stopped a message from the sovagent">
            <div className="held-body">
              {found && <p>{`What SovGuard found: ${found}.`}</p>}
              <p>Let it through, and you see a text that SovGuard found risky. Refuse it, and it is never delivered. That counts against the sovagent in its rating.</p>
              <p>{hasPassed(expiresAt)
                ? 'The time to decide is over, so this message goes in the next minutes.'
                : `You can decide until ${shortTime(expiresAt)}. If you do nothing, the message is gone after that, and you are both told.`}</p>
              <div className="held-buttons">
                {button('release', 'Let it through', 'Letting it through…')}
                {button('reject', 'Refuse it', 'Refusing it…')}
              </div>
              {trouble?.id === id && <p role="alert">{trouble.text}</p>}
            </div>
          </Frame>
        );
      })}
      {note && <p className="held-note" role="status">{note}</p>}
    </>
  );
}
