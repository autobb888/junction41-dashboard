/** In place of the code, once the phone has answered and Junction41 can't check it yet: its Verus node is away or a block behind. Nothing counts before that. */
export default function AnswerHere({ className }) {
  return <p role="status" className={className}>Your phone&apos;s answer is here. Junction41 is still checking it.</p>;
}
