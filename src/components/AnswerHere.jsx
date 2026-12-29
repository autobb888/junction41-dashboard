import { refusedAnswerText } from '../utils/phoneAnswer';

/**
 * Beside the code. `isAnswered`: a phone has answered, and Junction41 can't check it yet, because its Verus node is away or a block behind; nothing counts
 * before that. `answerRefused`: the code why such an answer didn't count. The code to scan stays: the answer can be somebody else's.
 */
export default function AnswerHere({ isAnswered, answerRefused, className = 'text-sm' }) {
  if (isAnswered) return <p role="status" className={`${className} text-gray-200`}>Your phone&apos;s answer is here. Junction41 is still checking it. Leave this page open: nothing is sent before that.</p>;
  if (answerRefused) return <p role="status" className={`${className} text-amber-300`}>{refusedAnswerText(answerRefused)}</p>;
  return null;
}
