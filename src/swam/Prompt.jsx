import { useContext, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import AttachedListing from '../components/chat/AttachedListing';
import StagedFile from '../components/chat/StagedFile';
import { useAttach } from '../context/AttachContext';
import { PausedContext } from '../context/PausedContext';
import { ACCEPTED_FILES, useStagedFile } from '../hooks/useStagedFile';
import { listingKey, listingMessage } from '../utils/listing';
import { MOST } from '../utils/ruleNumbers';
import { matchCommands } from './commands';

const NONE = [];

function Commands({ id, found, at, onRun }) {
  const chosen = useRef(null);
  useEffect(() => { chosen.current?.scrollIntoView({ block: 'nearest' }); }, [at]);
  return (
    <div className="swam-commands" id={id} role="listbox" aria-label="Commands">
      {found.map((c, i) => (
        // Pressing one must not take the cursor out of the text first: that would close the list.
        <button key={c.name} ref={i === at ? chosen : null} id={`${id}-${c.name}`} type="button" role="option" aria-selected={i === at} onMouseDown={(e) => e.preventDefault()} onClick={() => onRun(c)}>
          <b>{`/${c.name}`}</b> <span>{c.says}</span>
        </button>
      ))}
    </div>
  );
}

/**
 * Where you type to the open project: text of several lines, one file, and listings (AttachContext), which need your
 * words because those say what the listing is for. "/" offers `commands`; text that is no command is a message.
 * `children` go at the end of the line under it. With a `note` nothing can be written: it stands where the text box would.
 */
export default function Prompt({ chat, disabled, draft, onDraft, placeholder, commands, onCommand, note = null, children }) {
  const { jobId, connected, uploading } = chat;
  const { staged, choose, drop, send } = useStagedFile(chat);
  const textRef = useRef(null);
  const fileRef = useRef(null);
  const buttonRef = useRef(null);
  const attach = useAttach();
  const listings = attach?.listings(jobId) ?? NONE;
  const [attachOpen, setAttachOpen] = useState(false);
  const [listed, setListed] = useState(false); // opened with the button, whatever is in the text box
  const [left, setLeft] = useState(null); // the text Escape was pressed on
  const [pick, setPick] = useState({ of: null, at: 0 });
  const listId = useId();

  const found = listed ? commands : disabled || left === draft ? NONE : matchCommands(draft, commands);
  const at = pick.of === draft ? Math.min(pick.at, found.length - 1) : 0;
  const canSend = Boolean(draft.trim() || staged) && connected && !disabled && !uploading;

  // Back from Browse with something picked: the next thing to do is type.
  const covered = useContext(PausedContext);
  const toDescribe = covered ? 0 : listings.length;
  useEffect(() => { if (toDescribe > 0) textRef.current?.focus(); }, [toDescribe]);

  // As tall as what is in it. The stylesheet sets how far that goes.
  useLayoutEffect(() => {
    const el = textRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [draft]);

  function submit() {
    if (!canSend) return;
    if (staged) { send(); return; }
    if (!chat.send(listingMessage(draft, listings))) return;
    onDraft('');
    if (listings.length > 0) attach.clear(jobId);
  }

  const askAttach = () => (attach ? setAttachOpen((open) => !open) : fileRef.current?.click());

  function closeList() {
    setListed(false);
    setPick({ of: null, at: 0 });
  }
  function run(command) {
    (listed ? buttonRef : textRef).current?.focus();
    if (!listed) onDraft('');
    closeList();
    if (command.name === 'attach') askAttach();
    else onCommand(command.name);
  }

  function onKeyDown(e) {
    if (e.nativeEvent.isComposing) return;
    const enter = e.key === 'Enter' && !e.shiftKey;
    const move = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (found.length > 0 && move) setPick({ of: draft, at: (at + move + found.length) % found.length });
    else if (found.length > 0 && (enter || (e.key === 'Tab' && !e.shiftKey))) run(found[at]);
    else if (found.length > 0 && e.key === 'Escape') { closeList(); setLeft(draft); }
    else if (enter) submit();
    else return;
    e.preventDefault();
  }

  return (
    <form
      className="swam-prompt" onSubmit={(e) => { e.preventDefault(); submit(); }}
      onKeyDown={(e) => { if (listed && e.key === 'Escape') closeList(); }}
      onBlur={(e) => { if (listed && !e.currentTarget.contains(e.relatedTarget)) closeList(); }}
    >
      <div className="swam-box">
        {found.length > 0 && <Commands id={listId} found={found} at={at} onRun={run} />}
        {attachOpen && !disabled && (
          <div className="attach-strip" role="group" aria-label="What to attach">
            <button type="button" onClick={() => { setAttachOpen(false); fileRef.current?.click(); }}>A file</button>
            <button type="button" onClick={() => { setAttachOpen(false); attach.browse(); }}>Something from Junction41</button>
          </div>
        )}
        {listings.length > 0 && (
          <div className="attach-strip">
            {listings.map((s) => <AttachedListing key={listingKey(s)} service={s} onRemove={() => attach.remove(jobId, listingKey(s))} />)}
          </div>
        )}
        {staged && <StagedFile staged={staged} onDrop={drop} />}
        {note ? <p className="swam-note">{note}</p> : <div className="swam-line">
          <textarea
            ref={textRef} rows={1} maxLength={MOST.message} value={draft} disabled={disabled} enterKeyHint="send"
            aria-label="Message" placeholder={staged ? `Send ${staged.file.name}` : placeholder}
            aria-controls={found.length > 0 ? listId : undefined} aria-activedescendant={found.length > 0 ? `${listId}-${found[at].name}` : undefined}
            onChange={(e) => { closeList(); setLeft(null); onDraft(e.target.value); chat.notifyTyping(); }}
            onKeyDown={onKeyDown}
          />
          <button type="submit" className="swam-send" aria-label="Send" disabled={!canSend}>{uploading ? '…' : '↵'}</button>
        </div>}
      </div>
      <input ref={fileRef} type="file" accept={chat.takesAnyFile ? undefined : ACCEPTED_FILES} onChange={choose} hidden />
      <div className="swam-under">
        {!note && <button type="button" aria-label="Attach" aria-expanded={attach ? attachOpen : undefined} disabled={disabled || uploading} onClick={askAttach}>+ attach</button>}
        <button ref={buttonRef} type="button" aria-haspopup="listbox" aria-expanded={listed} onClick={() => setListed((open) => !open)}>/ commands</button>
        {children}
      </div>
    </form>
  );
}
