import { useState } from 'react';

export const ACCEPTED_FILES = 'image/*,.pdf,.txt,.md,.csv,.json,.xml,.zip,.tar,.gz,.7z,.doc,.docx,.xls,.xlsx,.ppt,.pptx';

/** One file chosen for a chat and not sent yet: `{ file, preview }`, how to choose, drop and send it. */
export function useStagedFile(chat) {
  const [staged, setStaged] = useState(null);

  function choose(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    setStaged({ file, preview: file.type.startsWith('image/') ? URL.createObjectURL(file) : null });
  }
  function drop() {
    if (staged?.preview) URL.revokeObjectURL(staged.preview);
    setStaged(null);
  }
  /** Send it. It stays when it did not go. */
  async function send() {
    if (await chat.sendFile(staged.file)) drop();
  }
  return { staged, choose, drop, send };
}
