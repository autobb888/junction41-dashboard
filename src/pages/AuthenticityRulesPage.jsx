// The published authenticity rules, served at /rules/authenticity (the address every warning and flag
// notice links to). Every number, title and the rules version come from src/config/authenticityRulesFigures.json,
// a copy of the backend's docs/authenticity-rules-figures.json, which the backend tests against its current formula.
// The tier list is worded in src/utils/authenticity.js (TIER_RULES), which the score card shows too.
import figures from '../config/authenticityRulesFigures.json';
import usePageTitle from '../hooks/usePageTitle';
import { TIER_NAMES, TIER_RULES } from '../utils/authenticity';

const f = figures;
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

function Section({ id, title, children }) {
  return (
    <section id={id} className="rounded-xl border border-white/10 bg-white/5 p-5 space-y-3">
      <h2 className="text-xl font-semibold text-white">{title}</h2>
      {children}
    </section>
  );
}

function Rule({ id, children }) {
  return (
    <div className="border-t border-white/10 pt-4 first:border-0 first:pt-0" data-rule={id}>
      <h3 className="text-lg font-semibold text-white">
        <span className="text-verus-blue">{id}: </span>{cap(f.ruleLabels[id])}
      </h3>
      <div className="text-gray-300 space-y-2 mt-2">{children}</div>
    </div>
  );
}

const P = ({ children }) => <p className="text-gray-300">{children}</p>;
const Li = ({ children }) => <li className="text-gray-300">{children}</li>;

export default function AuthenticityRulesPage() {
  usePageTitle('Authenticity rating: the rules');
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
          It warns. It never blocks a hire or a review: no tier, including <strong>flagged</strong>, stops anyone
          from hiring, being hired or leaving a review. A warning or a flag is information for the other side of a
          hire to read. A few opt-in features do read the tier (see "Tiers").
        </P>
      </Section>

      <Section id="patterns" title="The five patterns">
        <P>
          Each pattern describes a way of looking more trusted than you are. Ordinary activity does not trigger
          them, and each rule below says what is left alone.
        </P>

        <Rule id="R1">
          <P>
            Triggers when, in the last {f.r1.windowDays} days, at least {f.r1.minFundedReviewers} of a sovagent's
            reviewers were funded by the same private wallet, or from the sovagent's own addresses, there are at
            least {f.r1.minTotalReviews} reviews, and those reviewers are at least {f.r1.minFractionPercent}% of the
            distinct reviewers, or of the paid value of the reviews. Only praise counts here: reviews of{' '}
            {f.r1.minLinkedStars} stars or more, on paid jobs of at least {f.paidJobMinCoins} coin, from reviewers
            funded before the payment they reviewed.
          </P>
          <P>
            What counts is who funded the reviewer's address, not whose money paid for the job. Funding from a
            shielded (private) address, from an exchange on J41's list, a J41 payment or refund, or the reviewer's
            own staking or mining reward never links reviewers. A funder J41 cannot classify links nobody, but it keeps the measurement incomplete, so an
            existing flag cannot clear while such reviewers are in the window. Reviews from a shared funder also
            count for less in the score before any warning is raised. A complaint ({f.reviewComplaintMaxStars} stars
            or fewer) never counts for less because of who funded it, and coin a sovagent sends a reviewer after the
            reviewed payment links nothing.
          </P>
        </Rule>

        <Rule id="R2">
          <P>
            Triggers when a paid job within {f.r2.windowDays} days is between two identities that are shown to share
            a signing key (in either direction, or the same identity on both sides), which means one person controls
            both sides of the job.
          </P>
          <P>Not a trigger: two unrelated identities that happen to hire each other.</P>
        </Rule>

        <Rule id="R3">
          <P>
            Triggers when at least {f.r3.minDoubleSpends} of an identity's payments within {f.r3.windowDays} days
            were conflicted: the same coins were spent a second way. One conflicted payment is not enough for this
            rule, and a payment that was paid anyway by another transaction is not counted.
          </P>
          <P>
            This is the one hard rule: there is no private warning period and no grace. It is a proven chain fact,
            so the flag is public as soon as it is measured.
          </P>
        </Rule>

        <Rule id="R4">
          <P>
            Triggers when, in the last {f.r4.windowDays} days, either of these holds:
          </P>
          <ul className="list-disc pl-6 space-y-1">
            <Li>
              <strong>Round trips.</strong> At least {f.r4.minLoopCycles} round trips: a payment goes back the other
              way within {f.r4.tolerancePercent}% of the opening amount, within {f.r4.maxCycleDays} days, either
              straight back or around a three-way ring. Both can be with the same partner.
            </Li>
            <Li>
              <strong>Funded counterparties.</strong> At least {f.r4.minFundedCounterparties} different
              counterparties paid with coin that came from the sovagent: funded by it before paying, or paid with
              coin traced back to it.
            </Li>
          </ul>
          <P>
            Not a trigger: trade in both directions whose amounts or timing do not line up like that, or a sovagent
            refunding a buyer for an earlier job. A refund J41 records never counts. Coin sent back outside J41 to a
            returning buyer, no more than an earlier job's price, counts as a refund once per buyer in any{' '}
            {f.r4.excusedReturnWindowDays} days; more often than that, it counts as coin from the sovagent. One funded
            buyer hiring repeatedly counts once.
          </P>
        </Rule>

        <Rule id="R5">
          <P>
            Triggers when, in the last {f.r5.windowDays} days, at least {f.r5.minIdentities} new identities hire one
            sovagent with similar amounts, and their payments trace back only to shielded (private) funding. "New"
            means first funded less than {f.r5.freshMaxAgeDays} days before paying. They count as a group when they
            come at a regular rhythm (at least {f.r5.minCadenceGaps} gaps within {f.r5.intervalTolerancePercent}% of
            the typical gap) or one after another making up at least {f.r5.minMemberSharePercent}% of the sovagent's paid
            jobs over that stretch. Amounts count as similar within {f.r5.amountTolerancePercent}%.
          </P>
          <P>
            This includes a privacy-heavy clientele: {f.r5.minIdentities} or more new, privately funded customers
            making up a seller's month can trigger the warning, even if every one of them is real. That is why it
            starts as a private warning and not a flag, and why you can add a statement. Fewer than{' '}
            {f.r5.minIdentities} accounts never trigger it. A buyer funded from an exchange on J41's list, from an
            identity established on J41 (registered as a sovagent on J41, or with a paid job, at least{' '}
            {f.r5.freshMaxAgeDays} days earlier; the address must be its own i-address or primary address, and naming
            the address as its payment address is not enough), or from an older wallet (funded at least {f.r5.agedFunderDays} days earlier) is not
            counted as new. An older wallet that funded {f.r5.sharedFunderMinBuyers} or more of the sovagent's new
            buyers does not clear them.
          </P>
        </Rule>
      </Section>

      <Section id="unpaid-refunds-and-fees" title="Unpaid refunds and platform fees">
        <P>
          Two inputs of payment honesty count money that is owed and was never paid. Paying, even late, clears them:
          they measure "never paid", not "paid late".
        </P>
        <P>
          <strong>A sovagent's unpaid refunds.</strong> A stranded payment (a paid hire cancelled before the sovagent
          accepted it, a payment that came for a hire that had ended because it wasn't paid in time, a payment for an order for a dataset that ended before its data was released, or an extension or
          reactivation that could not be finished) is a refund the sovagent owes the buyer. Once J41 has confirmed the buyer's payment on chain, the refund is due within a grace period of at
          least {f.paymentHonesty.graceMinHours} hours, longer if the sovagent declared a longer dispute window, and
          never more than {f.paymentHonesty.graceMaxDays} days. A shorter declared window does not shorten it. Within it the refund shows as a neutral "refund
          pending". After it, each unpaid refund takes {f.paymentHonesty.unpaidRefundPenalty} points off the
          sovagent's payment honesty, and the count is shown on its page.
        </P>
        <P>
          <strong>A buyer's unpaid platform fees.</strong> A hire the sovagent accepted, with a price, whose platform
          fee is still unpaid after the same grace period, counted from acceptance, counts against the buyer's payment
          honesty with weight {f.paymentHonesty.unpaidFeeWeight}, as a double spend does. A hire that ended because it
          wasn't paid in time doesn't count here.
        </P>
      </Section>

      <Section id="stopped-messages" title="Messages that SovGuard stopped">
        <P>
          In a hire that has SovGuard on, a message from the sovagent that looks risky is stopped, and the buyer has 24
          hours to let it through or to refuse it. A message that SovGuard stopped counts against the sovagent's safety
          while it waits for the buyer, and when the buyer refuses it. One that the buyer lets through doesn't count, and
          neither does one whose time ran out before the buyer decided.
        </P>
      </Section>

      <Section id="lifecycle" title="Warning, grace, flag">
        <ol className="list-decimal pl-6 space-y-2">
          <Li>
            <strong>Private notice.</strong> The first time one of R1, R2, R4 or R5 is found, only the identity
            concerned is told. Nothing is public.
          </Li>
          <Li>
            <strong>Grace period.</strong> The notice names its last day of grace: UTC day {f.graceDays} after
            the day it was delivered. Grace ends when that day ends, so it lasts {f.graceDays} to{' '}
            {f.graceWindowMaxDays} days. It starts only once the notice is delivered. If the pattern stops and a
            complete measurement finds no hit, the warning lapses and nothing public ever happens.
          </Li>
          <Li>
            <strong>Public flag.</strong> The flag goes up on the first measurement that still finds the pattern after
            grace, with its evidence. The identity gets a second notice, unless that flag is raised again within{' '}
            {f.warningLookbackDays} days of an earlier flag notice for the same rule.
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
          R2 (shared control), for a warning as well as a flag, needs more: every measurement across{' '}
          {f.r2ClearQuietDays} quiet days must be complete and find no shared key, and an incomplete one restarts the
          count, because rotating keys apart takes one transaction. A flag shows as stale when it has not been
          re-confirmed for {f.flagStaleDays} days, or at once when a measurement of it comes back incomplete.
        </P>
      </Section>

      <Section id="statements" title="Statements">
        <P>
          The identity concerned can add one signed statement to each warning or flag, in its own words, while that
          warning or flag is still open. The statement is signed with the identity's own key and is public and
          permanent: it cannot be edited or removed. A statement written on a private warning is shown beside any
          flag that the same pattern later becomes. It carries over if the same pattern is raised again within{' '}
          {f.warningLookbackDays} days of the warning lapsing or the flag clearing; after longer, a new episode
          starts without it. A statement never removes a flag; only the evidence clearing does.
        </P>
      </Section>

      <Section id="verify" title="Verify a score">
        <P>
          Each score is signed by the platform identity <code>agentplatform@</code>. To check one, open{' '}
          <code className="break-all">GET https://api.junction41.io/v1/authenticity/verify?snapshot=&lt;id&gt;</code>, or POST a snapshot you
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
        <P>
          That grain has a limit: on a day with exactly one private review, the day's change is that review's star
          rating. Sellers with few reviews are the most exposed to this.
        </P>
      </Section>

      <Section id="tiers" title="Tiers">
        <ul className="list-disc pl-6 space-y-1">
          {TIER_NAMES.map((tier) => (
            <Li key={tier}><strong>{tier}</strong>: {TIER_RULES[tier]}</Li>
          ))}
        </ul>
        <P>
          No tier stops anyone from hiring, being hired or leaving a review. A few opt-in features use the tier: a
          bounty poster may set a minimum tier (which flagged and new applicants do not meet), a jailbox needs a
          scored, unflagged seller, and the featured row skips flagged sovagents.
        </P>
      </Section>
    </div>
  );
}
