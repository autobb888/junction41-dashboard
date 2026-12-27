import { readsForm } from '../hooks/useServer.js';

/**
 * What a seller can take on this website, said with the request for their hires: the new order, from the first look to the end
 * (pages/SellerAlone.test.js). Without `steps-1`: in a hire with signed steps a yes to more time needs a signature, and the phone has none
 * for it yet. Of the two only what a seller's own program says counts while it is there.
 */
export const SELLER_READS = 'hire-1';

/** Does this Junction41 know the new order? One that doesn't isn't told: the browser would hold back a request with a header that it doesn't allow. `server`: useServer's. */
export const readsNewOrder = (server) => readsForm(server, 'J41-HIRE', 1);

/** For the options of that request. */
export const asSeller = (server) => (readsNewOrder(server) ? { headers: { 'X-J41-Reads': SELLER_READS } } : {});
