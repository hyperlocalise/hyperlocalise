/*
 * Copyright (c) 2026 Hyperlocalise Pty Ltd
 *
 * Use of this software is governed by the Business Source License 1.1
 * included in this application's LICENSE file.
 *
 * Change Date: Four years after publication of the applicable version.
 *
 * On the Change Date, in accordance with the Business Source License, use
 * of this software will be governed by the GNU General Public License
 * Version 2.0 or later.
 */
import { useState } from "react";

/**
 * A saved value and what someone made of it. Until they change it, it follows `saved`, so a fetch
 * brings in what others saved and never takes away what is typed here.
 */
export function useEditedValue<Value>(
  saved: Value,
  isEqual: (left: Value, right: Value) => boolean = Object.is,
) {
  const [draft, setDraft] = useState<{ value: Value } | null>(null);
  // Stands in for `saved` after a save, until it is fetched again.
  const [stored, setStored] = useState<{ value: Value; instead: Value } | null>(null);

  const current = stored && isEqual(stored.instead, saved) ? stored.value : saved;
  const value = draft ? draft.value : current;

  return {
    value,
    /** What is saved now. */
    saved: current,
    isDirty: draft !== null && !isEqual(draft.value, current),
    change: (next: Value) => setDraft({ value: next }),
    /** Puts the saved value back. */
    putBack: () => setDraft(null),
    /** Says that `next` is saved. */
    store: (next: Value) => {
      setStored({ value: next, instead: saved });
      setDraft(null);
    },
  };
}
