// Every place that prints the name of an account has the warning badge beside the name, or stands here with the reason why not. The places are
// found one by one (test-utils/namePlaces.js), so a badge elsewhere in the same file is no excuse. A new place fails until it has one of the two.
import test from 'node:test';
import assert from 'node:assert/strict';
import { namePlaces, placesIn } from '../test-utils/namePlaces.js';

const THING = 'the name of a thing (a listing, a file, a column, a category, a program), not of an account';
const LABEL = 'a word of this site in front of a line, not an account';
const ME = 'whoever is signed in; their own warnings are a line in the account menu';
const SIGNED = 'a text or a command that is signed or copied as it is: one character more and it is wrong';
const HOST_ABOVE = 'the first line of the same card names the host with the badge';
const IN_FULL = 'the lines of the warning themselves stand there';
const SWAM_ROW = 'the row above the conversation names this sovagent with the badge';
const NONE_YET = 'a name that is being registered now, so nothing can be noted about it';

const WITHOUT = {
  'components/AgentAvatar.jsx': { name: 'the first letters of a name, as the picture beside it' },
  'components/ApiEndpointPanel.jsx': { sellerVerusId: SIGNED },
  'components/AuthModal.jsx': { 'pendingConfirm.identityName ×2': ME, 'pendingConfirm.verusId ×2': ME, who: 'who scanned a moment ago with a phone of their own, and is not let in' },
  'components/BountyListingPicker.jsx': { 's.name': THING },
  'components/BrandChecks.jsx': {
    'accountText(row) ×2': 'the answer to a press in the row that has the badge', 'accountText({ id: typed, name: data?.name })': 'what the operator typed a moment ago',
    'accountText(r) ×2': 'the first line of the same row has the badge', 'r.displayName': 'the first line of the same row has the badge',
  },
  'components/HireModal.jsx': { 'service?.name': THING, 'consentPending.identityName ×2': ME, 'consentPending.verusId ×2': ME },
  'components/IdentityUpdatePhone.jsx': { name: 'the name that has to be typed; the line above names it with the badge', 'u.identity.name': ME, 'u.identity.iAddress': ME },
  'components/InfoTicker.jsx': { 'm.name ×2': THING, 't.name': THING },
  'components/JobAcceptPanel.jsx': { 'job.buyerVerusId': SIGNED },
  'components/JobActions.jsx': { 'job.buyerVerusId': SIGNED },
  'components/PaidDirectly.jsx': { who: 'only "the seller", without a name', owner: 'said twice in one paragraph; the first time with the badge' },
  'components/PostBountyModal.jsx': { 'c.name ×2': THING },
  'components/Report.jsx': { name: 'the thing that is reported; the page under this window has the badge of its account' },
  'components/RunBy.jsx': { 'runBy.hostName': IN_FULL, 'runBy.ownerName': IN_FULL },
  'components/SealedContents.jsx': { who: 'only "you", "the buyer" or "the seller"' },
  'components/SovguardAdmin.jsx': { 'name ×2': LABEL },
  'components/ThingReports.jsx': { 'r.name': 'the thing that was reported; its account stands below it with the badge' },
  'components/WalletRequest.jsx': { 'name ×3': ME },
  'components/WarningBadge.jsx': { name: IN_FULL },
  'components/Warnings.jsx': { 'about ×2': IN_FULL },
  'components/brands/BrandCheckAsk.jsx': { 'user.verusId': ME },
  'components/chat/StagedFile.jsx': { 'file.name': THING },
  'components/datasets/DatasetHireFields.jsx': { 'name ×2': THING, 'f.name': THING },
  'components/datasets/PricedByMatches.jsx': { 'service.name': THING },
  'components/datasets/SaleCard.jsx': { name: LABEL },
  'components/hires/AwardWinner.jsx': { name: ME },
  'components/hires/HireKey.jsx': { name: ME },
  'components/hires/SaveFile.jsx': { name: THING },
  'components/hires/SealedHire.jsx': { 'service.name': THING, name: ME },
  'components/hosted/AgreeToHost.jsx': { 'offer.name': THING, 'host ×7': `${HOST_ABOVE}, and the lines of the warning stand above the yes` },
  'components/hosted/OwnersMoney.jsx': { host: 'the question after a press; the first sentence above it has the mark' },
  'components/marketplace/CategorySidebar.jsx': { 'cat.name': THING },
  'components/marketplace/MobileFilterOverlay.jsx': { 'cat.name': THING },
  'components/names/MoreNames.jsx': { name: NONE_YET, full: NONE_YET },
  'components/nav/AccountMenu.jsx': { 'displayName ×2': ME, 'user?.verusId': ME },
  'components/packs/PackOrders.jsx': { 'who ×2': 'only "you" or "Junction41"' },
  'components/packs/PackSites.jsx': { 'l.name': THING },
  'components/packs/SoldPacks.jsx': { 'new URL(site).host': 'the address of a website' },
  'components/skills/FreeSkill.jsx': { 'zip.host': 'the address of a computer; the page names the seller with the badge', 'name ×4': THING },
  'components/skills/SaySkill.jsx': { 'report.name': THING },
  'components/wanted/CardFacts.jsx': { 'name ×2': THING },
  'components/wanted/PostWanted.jsx': { name: THING },
  'components/wanted/WantedBoard.jsx': { name: THING },
  'pages/AdminDashboard.jsx': { 'p.name': THING },
  'pages/AgentDetailPage.jsx': {
    'agent.name': 'the way to this page, above its card; the card begins with the name and the badge', qualifiedName: 'the second line of the card that begins with the name and the badge',
    'service.name': THING, 'cap.name': THING,
  },
  'pages/BrandPage.jsx': { 'accountText(account)': 'the link inside of Account, which puts the badge after it; alone only in front of the lines of a warning' },
  'components/brands/AboutAccount.jsx': { 'page.about': 'the text of the page' },
  'pages/DashboardPage.jsx': { 'user.identityName': ME, 'agent.name': 'one\'s own sovagent; the line below names it with the badge', 'cap.name': THING },
  'pages/GetIdPage.jsx': { 'full ×4': NONE_YET, 'result.iAddress': NONE_YET },
  'pages/HostedPage.jsx': { 'host ×3': HOST_ABOVE },
  'pages/JobDetailPage.jsx': { 'name ×2': LABEL },
  'pages/JobsPage.jsx': { 'user?.identityName': ME, name: LABEL, 'job.buyerVerusId': SIGNED },
  'pages/KeyTestPage.jsx': { 'name ×2': ME },
  'components/SaleKeyTest.jsx': { 'name ×3': ME, 'answer.seller': 'the report of our own test page, to be copied' },
  'components/marketplace/CardNames.jsx': { 'service.name': THING },
  'pages/MyServicesPage.jsx': { 'user.identityName': ME, 'user?.verusId': ME, 'service.name': THING, 'chainEdit.service.name': THING, 'confirmDelete.name': THING },
  'pages/ProfilePage.jsx': { iAddress: 'the address of a key name', 'identity.iAddress': ME },
  'pages/RegisterAgentPage.jsx': { 'payload.verusId ×3': ME, 'cat.name': THING, 'CATEGORIES.find(c => c.id === formData.categories[0])?.name': THING },
  'pages/SettingsPage.jsx': { 'user?.identityName': ME, 'user?.verusId ×2': ME, 'svc.name': THING },
  'pages/SignDemoPage.jsx': { 'v.name': THING },
  'swam/LookInsidePanel.jsx': { seller: 'the link at the end; the row "Seller" above it has the badge' },
  'swam/MapPanel.jsx': { seller: 'in the button; the mark stands right after it' },
  'swam/ProjectStream.jsx': { 'name ×2': SWAM_ROW, 'upload.name': THING },
  'swam/Prompt.jsx': { 'c.name': THING },
  'swam/Turn.jsx': { name: `only heard, before each message; ${SWAM_ROW}` },
  'swam/Working.jsx': { name: SWAM_ROW },
};

const places = namePlaces();
// '… ×3': three places in this file print the same, and the reason is true for each. A fourth fails.
const reasons = new Map(Object.entries(WITHOUT).flatMap(([file, why]) => Object.keys(why).map((key) => { const [prints, times] = key.split(' ×'); return [`${file}: ${prints}`, Number(times ?? 1)]; })));

test('every place that prints the name of an account has the badge or a reason', () => {
  assert.ok(places.length > 150 && places.filter((p) => p.hasBadge).length > 50, 'they are found');
  const bare = Object.groupBy(places.filter((p) => !p.hasBadge), (p) => `${p.file}: ${p.prints}`);
  const missing = Object.entries(bare).filter(([key, at]) => reasons.get(key) !== at.length).map(([key, at]) => `${key} (${at.length} times, lines ${at.map((p) => p.line).join(', ')})`);
  assert.deepEqual(missing, [], 'put <WarningBadge account={…} name={…} /> right after the name, or write down here why not');
  assert.deepEqual([...reasons.keys()].filter((key) => !(key in bare)), [], 'reasons that are over');
});

test('how a place is found: by what is printed, and by a badge right there', () => {
  const found = (code) => placesIn('x.jsx', `const X = () => <ul>${code}</ul>;`).map((p) => `${p.prints}${p.hasBadge ? ' ok' : ''}`);
  assert.deepEqual(found('<li>{host}</li>'), ['host']);
  assert.deepEqual(found('<li><p>{guest.hostName}</p></li>'), ['guest.hostName']);
  assert.deepEqual(found('<li><p>{`Ask ${owner.name} before`}</p></li>'), ['owner.name']);
  assert.deepEqual(found('<li><p>{isIt ? shown(job.buyerVerusId) : row.seller ?? "nobody"}</p></li>'), ['job.buyerVerusId', 'row.seller']);
  assert.deepEqual(found('<li><b>{host}</b><WarningBadge account={a} name={host} /></li>'), ['host ok']);
  assert.deepEqual(found('<li><p><b>{host}</b></p></li><li><p><WarningBadge account={a} name={host} /></p></li>'), ['host'], 'a badge in another row is none here');
  assert.deepEqual(found('<li><Row what={`Run by ${host} now`} /></li>'), ['host'], 'a sentence that is handed on');
  assert.deepEqual(found('<li><Row seller={job.sellerVerusId} /><i title={`by ${host} now`} /></li>'), [], 'an address that is handed on is printed there');
});
