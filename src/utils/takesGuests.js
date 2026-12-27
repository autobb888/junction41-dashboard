/** Can somebody run a sovagent for its owner on this Junction41? `features`: useServer's. */
export const takesGuests = (features) => Boolean(features?.includes('guests.v1'));
