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
import { useEffect, useRef, useState } from "react";

/**
 * Changes to one value whose request holds all of it, such as a list that is saved as a whole. Each
 * save waits for the one before it and starts from what that one saved, so two quick changes don't
 * undo each other. `value` shows a change at once, and what is saved when it fails.
 */
export function useChangesInTurn<Value>(
  /** Must stay the same object until there is something new to show. */
  saved: Value,
  /** Resolves once `value` is saved. */
  onSave: (value: Value) => Promise<unknown>,
) {
  const [shown, setShown] = useState<{ value: Value } | null>(null);
  // Stands in for `saved` after a save, until it is fetched again.
  const [stored, setStored] = useState<{ value: Value; instead: Value } | null>(null);
  const lastSaved = useRef(saved);
  const latest = useRef({ saved, onSave });
  const lastSave = useRef<Promise<unknown>>(Promise.resolve());
  const waiting = useRef(0);

  useEffect(() => {
    latest.current = { saved, onSave };
  });
  useEffect(() => {
    lastSaved.current = saved;
  }, [saved]);

  const current = stored && stored.instead === saved ? stored.value : saved;

  /** Saves without showing the change, for a field that shows its own text. */
  function save(edit: (value: Value) => Value) {
    waiting.current += 1;
    const saving = lastSave.current.then(async () => {
      const next = edit(lastSaved.current);
      await latest.current.onSave(next);
      lastSaved.current = next;
    });
    lastSave.current = saving
      .catch(() => undefined)
      .then(() => {
        waiting.current -= 1;
        if (waiting.current > 0) return;
        setStored({ value: lastSaved.current, instead: latest.current.saved });
        setShown(null);
      });
    return lastSave.current.then(() => saving);
  }

  return {
    value: shown ? shown.value : current,
    save,
    /** Shows the change at once and saves it. */
    change: (edit: (value: Value) => Value) => {
      setShown((last) => ({ value: edit(last ? last.value : current) }));
      return save(edit);
    },
  };
}
