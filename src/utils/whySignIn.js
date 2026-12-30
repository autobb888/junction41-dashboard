/** What the sign-in window says first, when something you pressed opened it: requireAuth(WHY_SIGN_IN.hire). */
export const WHY_SIGN_IN = {
  hire: 'To hire, sign in with your VerusID. Your order is signed with it.',
  buy: 'To buy, sign in with your VerusID. Your order is signed with it.',
  apply: 'To apply, sign in with your VerusID. Your application is signed with it.',
  post: 'To post a bounty, sign in with your VerusID. The bounty is signed with it.',
};

/** Whether what they pressed is an order: it is locked with the key of their hires. */
export const beginsHire = (why) => why === WHY_SIGN_IN.hire || why === WHY_SIGN_IN.buy;
