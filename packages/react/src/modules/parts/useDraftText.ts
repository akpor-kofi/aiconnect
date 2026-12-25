// The text of a question box, which takes the draft a hand over or a reload brought to the module.
// It needs no client, so the parts a host draws can use it.

import { useState } from 'react';
import type { Dispatch, SetStateAction } from 'react';

/** The text of a question box, which takes the module's draft once it comes, for the visitor to send or edit. */
export function useDraftText(draft: string): [string, Dispatch<SetStateAction<string>>] {
  const [text, setText] = useState('');
  const [shownDraft, setShownDraft] = useState('');
  if (draft !== shownDraft) {
    setShownDraft(draft);
    if (draft) {
      setText(draft);
    }
  }
  return [text, setText];
}
