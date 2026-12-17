// The card of an order for a dataset (SaleCard.jsx) says what became of it. It takes the focus when what had it goes.
export const orderCardId = (jobId) => `order-${jobId}`;
export const focusOrderCard = (jobId) => document.getElementById(orderCardId(jobId))?.focus();
