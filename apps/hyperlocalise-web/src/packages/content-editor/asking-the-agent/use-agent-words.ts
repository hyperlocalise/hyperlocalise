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
import { useEffect, useState } from "react";

import {
  openChanges,
  takeSuggestions,
  type NewWords,
  type PictureAgent,
  type PictureText,
  type WordChange,
} from "./word-changes";

/** The agent's changes to the texts of a picture, each to keep or undo. */
export type AgentWords = {
  changes: WordChange[];
  /** Keep a change, or leave words that were only offered. */
  close: (id: string) => void;
  undo: (change: WordChange) => void;
  use: (change: WordChange) => void;
  keepAll: () => void;
  undoAll: () => void;
};

export function useAgentWords({
  agent,
  texts,
  canChange,
  onChange,
}: {
  agent: PictureAgent | undefined;
  texts: PictureText[];
  /** False while the texts load, save or are drawn: new words wait. */
  canChange: boolean;
  onChange: (words: NewWords) => void;
}): AgentWords {
  const [taken, setTaken] = useState<WordChange[]>([]);
  const changes = openChanges(taken, texts);
  const applied = changes.filter((change) => !change.isOffered);
  const suggestions = agent?.suggestions;

  useEffect(() => agent?.onTextsChange(texts));

  useEffect(() => {
    if (!agent || !suggestions?.length || !canChange) return;
    const next = takeSuggestions(changes, suggestions, texts);
    setTaken(next.changes);
    if (next.words.length) onChange(next.words);
    for (const { id } of suggestions) agent.onTaken(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only new words, or room for them, matter
  }, [suggestions, canChange]);

  const without = (ids: string[]) =>
    setTaken((current) => current.filter((change) => !ids.includes(change.id)));
  function undo(undone: WordChange[]) {
    without(undone.map(({ id }) => id));
    onChange(undone.map(({ id, before }) => ({ id, text: before })));
  }

  return {
    changes,
    close: (id) => without([id]),
    undo: (change) => undo([change]),
    use: ({ id, after }) => {
      without([id]);
      onChange([{ id, text: after }]);
    },
    keepAll: () => without(applied.map(({ id }) => id)),
    undoAll: () => undo(applied),
  };
}
