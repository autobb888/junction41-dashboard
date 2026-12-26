/** Whether packs are sold on sellers' own websites now: by /v1/version (`features`). A Junction41 that says nothing of `orders.v1` sells none. */
export const sellsPacks = (features) => (features ?? []).includes('orders.v1');
