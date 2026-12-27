// Every file that names an account has the warning badge beside the name, or stands here with the reason why not. A new page fails until it has one of the two.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const SRC = path.join(import.meta.dirname, '..');
const NAMES = /<(ResolvedId|VerusIdDisplay|AgentAvatar)\b|\b(useSellerName|useSeller|useDisplayName|accountText|brandText)\(|\b(seller|buyer|agent|host|owner|qualified|sender|reviewer|poster|applicant|identity|onchain|display)Name\b|\b\w+_verus_id\b|\b(\w+V|v)erusId\b|\b[a-z]+\.(seller|buyer|raised_by)\b/;
const HAS_IT = /<(WarningBadge|ResolvedId)\b/; // ResolvedId brings it

const OWN = 'names only whoever is signed in; their own warnings are a line in the account menu';
const ONLY_THE_SIDE = 'says "you", "the buyer" or "the seller", and never a name';
const ONLY_ASKS = 'asks or sends with the address, and shows none';
const HOSTED = 'the name of the host stands above it with the badge, on the page of the owner';
const WITHOUT = {
  'components/hosted/AgreeToHost.jsx': HOSTED,
  'components/hosted/OwnersMoney.jsx': HOSTED,
  'components/AgentAvatar.jsx': 'the picture beside a name',
  'components/ApiEndpointPanel.jsx': 'the address stands in a command that is copied, on the page of that seller, which has the badge',
  'components/AuthModal.jsx': OWN,
  'components/AuthenticityCardView.jsx': 'the card of one account, under its name',
  'components/DataPolicyBadge.jsx': ONLY_ASKS,
  'components/DeliveryPanel.jsx': OWN,
  'components/DisputeModal.jsx': OWN,
  'components/DisputeMetrics.jsx': ONLY_ASKS,
  'components/JobAcceptPanel.jsx': 'stands on the page or in the row of the hire, where the buyer is named with the badge',
  'components/JobActions.jsx': 'stands on the page or in the row of the hire, where both sides are named with the badge',
  'components/Layout.jsx': ONLY_ASKS,
  'components/MyAuthenticityPanel.jsx': OWN,
  'components/MyWarnings.jsx': 'the list of one\'s own warnings; the buyer is only where money goes back to',
  'components/PartOfBrand.jsx': 'names the main account beside another one: a badge there would look like one about that other one. The page of the brand has it',
  'components/PostBountyModal.jsx': OWN,
  'components/RefundPayPanel.jsx': 'the address that money goes back to, for the one who owes it',
  'components/ResolvedId.jsx': 'is VerusIdDisplay with the name looked up, and that has it',
  'components/ReviewModal.jsx': ONLY_ASKS,
  'components/SealedContents.jsx': ONLY_THE_SIDE,
  'components/SealedSession.jsx': ONLY_THE_SIDE,
  'components/ShownLines.jsx': ONLY_THE_SIDE,
  'components/brands/BrandCheckAsk.jsx': ONLY_ASKS,
  'components/chat/BudgetCards.jsx': OWN,
  'components/chat/ChatActionBar.jsx': ONLY_THE_SIDE,
  'components/chat/ChatComposer.jsx': ONLY_THE_SIDE,
  'components/datasets/OpenSale.jsx': ONLY_ASKS,
  'components/datasets/PaySalePanel.jsx': 'the lines of the warning stand there in full, above the code to pay (PaidDirectly)',
  'components/datasets/SaleActions.jsx': OWN,
  'components/datasets/SaleCard.jsx': ONLY_THE_SIDE,
  'components/datasets/SaleCommand.jsx': 'stands in the window to buy, where the seller is named with the badge',
  'components/datasets/SaleHireStep.jsx': OWN,
  'components/datasets/SaleKeyConsent.jsx': ONLY_ASKS,
  'components/datasets/SaleKeyStep.jsx': OWN,
  'components/marketplace/UseInChat.jsx': ONLY_ASKS,
  'components/nav/AccountMenu.jsx': OWN,
  'components/nav/BellMenu.jsx': 'a notice is one sentence of Junction41, and what it leads to has the badge',
  'components/skills/SaySkill.jsx': ONLY_ASKS,
  'components/wanted/ReportWanted.jsx': ONLY_ASKS,
  'context/AuthContext.jsx': ONLY_ASKS,
  'context/IdentityContext.jsx': 'looks names up for others to show',
  'hooks/useAskForTime.jsx': OWN,
  'pages/DatasetMarketplacePage.jsx': 'hands the seller to the cards and to the hire window, which have it',
  'pages/DevelopersPage.jsx': 'examples in the text',
  'pages/KeyTestPage.jsx': 'our own test page',
  'pages/MyServicesPage.jsx': OWN,
  'pages/ProfilePage.jsx': OWN,
  'pages/RegisterAgentPage.jsx': OWN,
  'pages/SettingsPage.jsx': OWN,
  'pages/WantedPage.jsx': 'the answers are DatasetCards, which have it',
  'swam/ProjectStream.jsx': 'the name is heard before each message; it stands to be seen in the row above, with the badge',
  'swam/SwamContext.jsx': ONLY_ASKS,
  'swam/SwamGate.jsx': ONLY_ASKS,
  'swam/SwamHeader.jsx': 'a tab has room for the name or for the badge, not for both. The row below names the open one with it, and so does the history',
};

const text = (file) => fs.readFileSync(path.join(SRC, file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/^import .*$/gm, '');
const files = fs.readdirSync(SRC, { recursive: true }).map((f) => f.split(path.sep).join('/')).filter((f) => f.endsWith('.jsx') && !f.startsWith('test-utils/'));

test('every file that names an account has the badge or a reason', () => {
  assert.ok(files.length > 100);
  const missing = files.filter((f) => { const s = text(f); return NAMES.test(s) && !HAS_IT.test(s) && !(f in WITHOUT); });
  assert.deepEqual(missing, [], 'put <WarningBadge account={…} name={…} /> right after the name, or write down here why not');
});

test('the list of reasons holds nothing that is over', () => {
  for (const f of Object.keys(WITHOUT)) {
    assert.ok(files.includes(f), `${f} is gone`);
    assert.ok(NAMES.test(text(f)) && !HAS_IT.test(text(f)), `${f} needs no reason any more`);
  }
});
