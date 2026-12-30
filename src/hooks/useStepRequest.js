import { useEffect, useRef, useState } from 'react';
import { askHires } from '../hires/hireWorker.js';
import { useHireFailed } from './useHireFailed';
import { usePhonePoll } from './usePhonePoll';

const NONE = { request: null, over: null, problem: null, end: null };

/**
 * A later step of a sealed hire that the phone has to approve (src/hires/steps.js).
 *
 *   request    null, { is: 'making' }, or { is: 'asked', deeplink, lines, about, words, review, outage, isSaving }
 *   problem    why the last one didn't go, an error with a code
 *   end        how it ended without anything done: { is: 'ended', isSure }, or { is: 'dropped' } once it is taken back
 *   ask(step)  { action, text, amount, askId, review }. takeBack(): nobody confirms it any more
 *
 * `found`: one that waits from before a reload, or from another tab. `onDone(action, saved, review)`: it is done. `saved`: { isSaved, code } where a
 * `review` went along with it. `onUndone(review)`: nothing came of one with a review.
 */
export function useStepRequest(jobId, { found, onDone, onUndone }) {
  const failed = useHireFailed();
  const [state, setState] = useState(NONE);
  const turn = useRef(0); // what an older turn still brings is dropped
  const isBusy = useRef(false);
  useEffect(() => () => { turn.current += 1; }, []);
  const request = state.request ?? (found && found.deeplink !== state.over ? found : null);
  const over = request?.deeplink ?? null;

  function next(at) {
    if (at.is === 'asked') {
      // Another tab can have asked for something else since. Its words come with the next look.
      setState({ ...NONE, request: { ...at, words: at.words ?? (at.deeplink === over ? request.words : null) } });
      return;
    }
    if (at.is === 'done') onDone(at.action, at.review, request?.review); // before the request goes: from then on the page may ask for a review
    else if (request?.review) onUndone?.(request.review);
    setState({ ...NONE, over, problem: at.is === 'refused' ? at : null, end: ['ended', 'dropped'].includes(at.is) ? at : null });
    if (at.is === 'refused') failed(at, jobId);
  }
  async function run(type, fields) {
    const mine = turn.current;
    try {
      const at = await askHires(type, { jobId, ...fields });
      if (turn.current === mine) next(at);
    } catch (problem) {
      if (turn.current !== mine) return;
      // The phone may be reading the code at this moment. So a look that fails takes nothing away.
      setState((was) => ({ ...(type === 'stepAt' ? was : NONE), problem }));
      failed(problem, jobId);
    }
  }

  function ask(step) {
    turn.current += 1;
    setState({ ...NONE, request: { is: 'making', action: step.action } });
    return run('step', step);
  }
  async function look() {
    if (isBusy.current) return;
    isBusy.current = true;
    await run('stepAt');
    isBusy.current = false;
  }
  async function takeBack() {
    const mine = ++turn.current;
    setState({ ...NONE, over });
    const at = await askHires('dropStep', { jobId }).catch((problem) => ({ is: 'refused', ...problem, code: problem.code }));
    if (turn.current === mine || at.is === 'done') next(at); // done: the phone was faster
  }

  usePhonePoll(request?.is === 'asked' ? request.deeplink : null, look);
  return { request, problem: state.problem, end: state.end, ask, takeBack };
}
