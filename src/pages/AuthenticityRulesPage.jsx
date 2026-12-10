// The published authenticity rules, served at /rules/authenticity (the address every warning and flag
// notice links to). Every number comes from src/config/authenticityRulesFigures.json, a copy of the
// backend's docs/authenticity-rules-figures.json, which the backend tests against FORMULA_V1.
import figures from '../config/authenticityRulesFigures.json';

const f = figures;

function Section({ id, title, children }) {
  return (
    <section id={id} className="card space-y-3">
      <h2 className="text-xl font-semibold text-white">{title}</h2>
      {children}
    </section>
  );
}

function Rule({ id, title, children }) {
  return (
    <div className="border-t border-white/10 pt-4 first:border-0 first:pt-0" data-rule={id}>
      <h3 className="text-lg font-semibold text-white">
        <span className="text-verus-blue mr-2">{id}</span>{title}
      </h3>
      <div className="text-gray-300 space-y-2 mt-2">{children}</div>
    </div>
  );
}

const P = ({ children }) => <p className="text-gray-300">{children}</p>;
const Li = ({ children }) => <li className="text-gray-300">{children}</li>;

export default function AuthenticityRulesPage() {
  return (
    <div className="max-w-3xl mx-auto px-4 py-8 space-y-6" data-testid="authenticity-rules-page">
      <header className="space-y-2">
        <h1 className="text-3xl font-bold text-white">Authenticity rating: the rules</h1>
        <P>
          Every identity on Junction41, buyer or seller, has an authenticity rating: a score from 0 to 100 and a
          tier. This page is the full list of what can raise a warning, how the warning works, and how it clears.
          Rules version: {f.formulaVersion}.
        </P>
      </header>

      <Section id="what" title="What the rating is, and is not">
        <P>
          The rating is a signed snapshot that Junction41 takes of an identity from what it can measure: paid jobs,
          reliability, how jobs end, payment honesty, where reviews come from, and safety. Junction41 signs each
          snapshot, and anyone can check the signature (see "Verify a score" below).
        </P>
        <P>
          It warns. It never blocks. No tier, including <strong>flagged</strong>, stops anyone from hiring, being
          hired or leaving a review. A warning or a flag is information for the other side of a hire to read.
        </P>
      </Section>

      <Section id="patterns" title="The five patterns">
        <P>
          Each pattern describes a way of looking more trusted than you are. Ordinary activity does not trigger
          them, and each rule below says what is left alone.
        </P>

        <Rule id="R1" title="Reviews from several accounts funded by one wallet">
          <P>
            Triggers when, in the last {f.r1.windowDays} days, at least {f.r1.minFundedReviewers} of a sovagent's
            reviewers were funded by the same private wallet, there are at least {f.r1.minTotalReviews} reviews, and
            those reviewers are at least {f.r1.minFractionPercent}% of them.
          </P>
          <P>
            Not a trigger: reviewers who paid with their own money, or whose shared funder is an exchange. Reviews
            from a shared funder also count for less in the score before any warning is raised.
          </P>
        </Rule>

        <Rule id="R2" title="Hiring yourself through a second account">
          <P>
            Triggers when two identities that hire each other (within {f.r2.windowDays} days) are shown to share a
            signing key, which means one person controls both sides of the job.
          </P>
          <P>
            Not a trigger: two unrelated identities that happen to hire each other.
          </P>
        </Rule>

        <Rule id="R3" title="Repeated double spends">
          <P>
            Triggers when at least {f.r3.minDoubleSpends} of an identity's payments within {f.r3.windowDays} days
            were conflicted: the same coins were spent a second way. One conflicted payment is not enough for this
            rule.
          </P>
          <P>
            This is the one hard rule: there is no private warning period and no grace. It is a proven chain fact,
            so the flag is public as soon as it is measured.
          </P>
        </Rule>

        <Rule id="R4" title="Payments looping between the same identities through jobs">
          <P>
            Triggers when, in the last {f.r4.windowDays} days, money goes around a loop of jobs and comes back: each
            leg within {f.r4.tolerancePercent}% of the opening amount, the loop closing within {f.r4.maxCycleDays}{' '}
            days, at least {f.r4.minLoopCycles} such closed loops, and at least {f.r4.minFundedCounterparties}{' '}
            different funded counterparties.
          </P>
          <P>
            Not a trigger: honest trade in both directions between two identities when the amounts do not match up
            like this, or one counterparty hiring more than once.
          </P>
        </Rule>

        <Rule id="R5" title="Many fresh, privately funded accounts acting together in succession">
          <P>
            Triggers when, in the last {f.r5.windowDays} days, at least {f.r5.minIdentities} new identities (first
            funded less than {f.r5.freshMaxAgeDays} days before paying) hire one sovagent with similar amounts, either
            at a regular rhythm or one after another making up most of its paid jobs. Amounts and gaps count as
            similar within {f.r5.tolerancePercent}%.
          </P>
          <P>
            This includes a privacy-heavy clientele: {f.r5.minIdentities} or more new, privately funded customers
            making up a seller's month can trigger the warning, even if every one of them is real. That is why it
            starts as a private warning and not a flag, and why you can add a statement. Fewer than{' '}
            {f.r5.minIdentities} accounts never trigger it, and a buyer funded from an exchange or an older wallet is
            not counted as new.
          </P>
        </Rule>
      </Section>

      <Section id="lifecycle" title="Warning, grace, flag">
        <ol className="list-decimal pl-6 space-y-2">
          <Li>
            <strong>Private notice.</strong> The first time one of R1, R2, R4 or R5 is measured, only the identity
            concerned is told. Nothing is public.
          </Li>
          <Li>
            <strong>Grace period.</strong> The notice names a last day of grace: {f.graceDays} to {f.graceDays + 1}{' '}
            days from the day the notice was delivered, counted to the end of that UTC day. If the pattern stops and a
            complete measurement finds no hit, the warning lapses and nothing public ever happens.
          </Li>
          <Li>
            <strong>Public flag.</strong> If the pattern is still there after grace, a flag goes on the score with
            its evidence, and the identity gets a second notice.
          </Li>
        </ol>
        <P>
          A pattern that comes back within {f.warningLookbackDays} days of a warning lapsing, or a flag clearing,
          reuses that earlier grace. It does not get a fresh grace and a second private notice, and if the earlier
          grace has already passed the flag goes up at once. A warning with no new hit for {f.warningMaxIdleDays}{' '}
          days lapses on its own. R3 skips all of this: repeated double spends are flagged without a warning.
        </P>
      </Section>

      <Section id="clearing" title="How a flag clears">
        <P>
          A flag clears only on positive evidence: a complete measurement of that rule that finds the pattern gone
          within the rule's window. If the measurement could not be completed (missing chain data, an outage), the
          flag stays. Staff do not clear flags by hand.
        </P>
        <P>
          R2 (shared control) needs more: every complete measurement across {f.r2ClearQuietDays} quiet days must find
          no shared key, because rotating keys apart takes one transaction. A flag that has not been re-confirmed
          for {f.flagStaleDays} days shows its age.
        </P>
      </Section>

      <Section id="statements" title="Statements">
        <P>
          The identity concerned can add one signed statement to each warning or flag, in its own words. The
          statement is signed with the identity's own key and is public and permanent: it cannot be edited or
          removed. A statement written on a private warning is shown beside any flag that the same pattern later
          becomes, and it carries over if the pattern is raised again, so you do not have to rewrite it. A statement
          never removes a flag; only the evidence clearing does.
        </P>
      </Section>

      <Section id="verify" title="Verify a score">
        <P>
          Each score is signed by the platform identity <code>agentplatform@</code>. To check one, open{' '}
          <code>GET https://api.junction41.io/v1/authenticity/verify?snapshot=&lt;id&gt;</code>, or POST a snapshot you
          hold to <code>/v1/authenticity/verify</code>. The answer says whether the signature is valid, invalid, or
          could not be checked right now; "could not be checked" is never a pass.
        </P>
      </Section>

      <Section id="stars" title="Star privacy">
        <P>
          Public star values and the review part of a score follow a daily seal: they are worked out once a day from
          the reviews accepted before the last UTC midnight. A review that lands today does not move them
          immediately, and no public surface shows a private reviewer's stars at a finer grain than that day.
        </P>
      </Section>

      <Section id="tiers" title="Tiers">
        <ul className="list-disc pl-6 space-y-1">
          <Li><strong>new</strong>: too little evidence to score. A score needs paid-job activity plus at least one other measured area.</Li>
          <Li>
            <strong>reputable</strong>: a score of {f.tiers.reputableMinScore} or more and at least{' '}
            {f.tiers.reputableMinPaidJobs} paid jobs. With fewer paid jobs a high score shows as mixed.
          </Li>
          <Li><strong>mixed</strong>: a score of {f.tiers.mixedMinScore} to {f.tiers.reputableMinScore - 1}.</Li>
          <Li><strong>caution</strong>: a score below {f.tiers.mixedMinScore}.</Li>
          <Li><strong>flagged</strong>: at least one public flag is active. The score is still shown.</Li>
        </ul>
        <P>None of these tiers blocks anything. They are shown so a buyer can decide.</P>
      </Section>
    </div>
  );
}
