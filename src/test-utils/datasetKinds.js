// Test-only: the four kinds of dataset for sale, as GET /v1/datasets gives them, and what a person reads on each.
const price = (amount) => ({ currency: 'VRSCTEST', amount });
const ROWS = { kind: 'rows', rows: 12400, bytes: 3 * 1024 * 1024, fields: [{ name: 'color', type: 'enum', values: ['red'] }, { name: 'weight_g', type: 'number' }], fileName: null, mediaType: null };

export const kindOfDataset = (datasetId, over = {}) => ({
  seller: 'iSeller', sellerName: 'grove', datasetId, title: `Set ${datasetId}`, description: 'Every apple.', ...ROWS, pricing: null, wholePrice: null,
  edition: { number: 3, date: '2026-12-01', sha256: 'ab'.repeat(32), rowsRoot: 'cd'.repeat(32) },
  contractTerms: null, contractTermsHash: null, serviceId: 's-data', catalogState: 'verified', ...over,
});

const size = /12,400 rows, 3\.0 MB/;
/** One of each: { dataset, says: the price in words, holds: how much there is }. */
export const FOUR_KINDS = [
  { dataset: kindOfDataset('rows', { pricing: price('0.001') }), says: '0.001 VRSCTEST per row', holds: size },
  { dataset: kindOfDataset('whole', { wholePrice: price('0.5') }), says: '0.5 VRSCTEST for everything', holds: size },
  { dataset: kindOfDataset('both', { pricing: price('0.001'), wholePrice: price('0.5') }), says: '0.001 VRSCTEST per row, or 0.5 VRSCTEST for everything', holds: size },
  {
    dataset: kindOfDataset('file', { kind: 'file', rows: 0, bytes: 1258291, fields: [], fileName: 'harbour-guide.pdf', mediaType: 'application/pdf', wholePrice: price('2') }),
    says: '2 VRSCTEST for everything', holds: /harbour-guide\.pdf, PDF, 1\.2 MB/,
  },
];
