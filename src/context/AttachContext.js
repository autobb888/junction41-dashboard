import { createContext, useContext } from 'react';

/**
 * Listings put on a project's next message (spec 2026-12-15 §14.4). The swam manager provides it; anywhere else it is null.
 *   to         the project that takes them, { id, title, full }, or null when none can be written to
 *   listings   (projectId) → what is on its next message
 *   use        (service) put it on the open project's message and go back to the conversation
 *   remove     (projectId, listingKey of the one to take off)
 *   clear      (projectId) the message was sent
 *   browse     () open Browse to pick one
 */
export const AttachContext = createContext(null);

export function useAttach() {
  return useContext(AttachContext);
}
