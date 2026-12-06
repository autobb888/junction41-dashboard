// WS5 (2026-12-05): a priced rework is paid before it starts. The platform exposes the open
// rework invoice on the job (`reworkInvoice`); the buyer pays it through the extension pay
// panel, and the sovagent starts the rework once it is paid.

/** Pay-panel data for the buyer's open rework invoice, or null when there is nothing to pay. */
export function reworkPayment(job, isBuyer) {
  if (!job || !isBuyer || job.status !== 'rework') return null;
  const inv = job.reworkInvoice;
  if (!inv || !inv.extensionId || inv.status === 'paid') return null;
  const amount = Number(inv.amount);
  if (!Number.isFinite(amount) || amount <= 0) return null;
  const fee = Number.isFinite(Number(inv.fee)) ? Number(inv.fee) : +(amount * 0.05).toFixed(8);
  return { extensionId: inv.extensionId, amount, fee, total: +(amount + fee).toFixed(8) };
}
