// Orders for packs and the websites where they are sold, as GET /v1/me/orders and /v1/me/placements answer them. All made up.
export const placement = (over) => ({ id: 'p1', serviceId: 's1', origin: 'https://shop.example', chatOrigin: 'https://chat.shop.example', state: 'on', createdAt: '2027-01-02T10:00:00.000Z', line: '<script src="https://api.example/embed/v1.js" integrity="sha384-abc" crossorigin="anonymous" data-placement="p1" defer></script>', ...over });
export const order = (over) => ({
  code: 'K7M2QX', state: 'active', pack: { id: 'small', name: 'Small', unit: 'answer', units: 100, days: 30, price: '5.00000000', currency: 'VRSCTEST' }, placementId: 'p1', serviceId: 's1',
  createdAt: '2027-01-02T10:00:00.000Z', expiresAt: '2027-01-09T10:00:00.000Z', readyAt: null, cancelAt: null, paidAt: '2027-01-02T11:00:00.000Z', startedAt: '2027-01-02T11:01:00.000Z', endsAt: '2027-02-01T11:01:00.000Z', finishedAt: null,
  refundHours: 0, stopped: 'unused', claimedAt: null, claimDueAt: null, used: null, packOffer: null, legs: [], goesBack: [], unlockHash: 'ab', ...over,
});
