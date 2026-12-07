// Final fix wave (lane C I2): an extension is paid only once it is approved. The backend
// auto-approves a paused-job extension only when the seller asked for it or the buyer offers at
// least the reactivation fee; anything else stays 'pending', and its payment is refused 400
// INVALID_STATE ("Extension must be approved first"), leaving the money with the seller
// unrecorded. So the pay step (invoice + sendcurrency command) is shown for 'approved' only.

/** Is an extension with this status ready to be paid? */
export function extensionPayable(status) {
  return status === 'approved';
}
