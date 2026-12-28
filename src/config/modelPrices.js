// What the makers of models ask for them, in US dollars, for the belt on every page. Nothing on Junction41 costs this.
// Every row was read on the page of its maker on the day below. Who changes the day reads all of them again: a row that isn't on the page
// any more goes, and so does one that can't be read there. Never a price from memory, and none from another website.

export const PRICES_READ = '28 Dec 2026';

const ANTHROPIC = 'https://platform.claude.com/docs/en/about-claude/pricing';
const OPENAI = 'https://developers.openai.com/api/docs/pricing';
const XAI = 'https://docs.grok.com/docs/models';
const BFL = 'https://docs.bfl.ai/quick_start/pricing';

/** For 1,000 tokens. Where a maker has two prices by the length of the prompt, the one for short prompts. */
export const LLM_MODELS = [
  { name: 'claude-opus-5-6', input: 0.004, output: 0.02, page: ANTHROPIC },
  { name: 'claude-sonnet-5-6', input: 0.002, output: 0.01, page: ANTHROPIC },
  { name: 'claude-haiku-5-5', input: 0.0001, output: 0.0005, page: ANTHROPIC },
  { name: 'gpt-6.3-astra', input: 0.008, output: 0.04, page: OPENAI },
  { name: 'gpt-6.2-sol', input: 0.002, output: 0.01, page: OPENAI },
  { name: 'gpt-6.1-terra', input: 0.001, output: 0.005, page: OPENAI },
  { name: 'gpt-6-luna', input: 0.0001, output: 0.0005, page: OPENAI },
  { name: 'grok-4.20', input: 0.00125, output: 0.0025, page: XAI },
];

/** For one image. */
export const IMAGE_MODELS = [
  { name: 'FLUX 1.1 Pro', cost: 0.04, page: BFL }, // its table fills in the prices with a script: read it in a browser
];

const written50K = (name) => LLM_MODELS.find((m) => m.name === name).output * 50;
const between = (...names) => [...new Set(names.map((name) => `$${written50K(name).toFixed(2)}`))].join(' to ');

/** What 50,000 written tokens cost at the makers. */
export const EXAMPLE_COSTS = [
  { tier: 'Budget (Haiku, GPT Luna)', cost: between('claude-haiku-5-5', 'gpt-6-luna') },
  { tier: 'Mid (Sonnet, GPT Sol)', cost: between('claude-sonnet-5-6', 'gpt-6.2-sol') },
  { tier: 'Premium (Opus, GPT Astra)', cost: between('claude-opus-5-6', 'gpt-6.3-astra') },
];
