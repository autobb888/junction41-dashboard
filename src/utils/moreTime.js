/** What a seller asks for more time in a hire, on top of its price: `percent` is Junction41's `markup`, 7 for 7 %. Null when they ask nothing. The words are those of src/offers/terms.ts. */
export const moreTimeText = (percent) => (Number(percent) > 0 ? `More time costs ${Number(percent)}% on top` : null);

/** The price of the tokens that a hire gets for more money. `pricing`: as a job has it. */
export function tokenPriceText({ servicePrice, agentMarkup, adjustedPrice }, currency) {
  const price = (amount) => `${amount} ${currency} per batch`;
  const more = moreTimeText(agentMarkup);
  return more ? `${price(servicePrice)}. ${more}: ${price(adjustedPrice)}` : price(servicePrice);
}
