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
/** One text of an image or a video, with the number people see on it. */
export type PictureText = {
  id: string;
  number: number;
  source: string;
  translation: string;
  isPicked?: boolean;
};

/** New words from one answer of the agent. `before` is the translation it was asked about. */
export type WordSuggestion = {
  id: string;
  words: { id: string; before: string; after: string }[];
};

/** The agent as the words of a picture need it. The app connects it to its chat. */
export type PictureAgent = {
  isWorking: boolean;
  /** What it said last. */
  answer: string;
  /** Why there is no answer. */
  problem: string | null;
  /** New words that the editor has not taken in yet. */
  suggestions: WordSuggestion[];
  onTaken: (suggestionId: string) => void;
  /** Called with the texts as they are now, so that the agent knows what "text 2" is. */
  onTextsChange: (texts: PictureText[]) => void;
  /** False when it couldn't be sent, so what was typed stays. */
  onAsk: (question: string) => Promise<boolean>;
  /** Opens the whole conversation. Missing before the first question. */
  onOpenChat?: () => void;
};

/** What the agent did to one text, until the person decides. */
export type WordChange = {
  id: string;
  before: string;
  after: string;
  /** The person changed the text while the agent worked, so theirs stays until they choose. */
  isOffered: boolean;
};

export type NewWords = { id: string; text: string }[];

/** Puts new words in the texts nobody touched since the question, and offers the others. */
export function takeSuggestions(
  changes: readonly WordChange[],
  suggestions: readonly WordSuggestion[],
  texts: readonly PictureText[],
): { changes: WordChange[]; words: NewWords } {
  const byId = new Map(changes.map((change) => [change.id, change]));
  const current = new Map(texts.map((text) => [text.id, text.translation]));
  const words = new Map<string, string>();
  for (const { id, before, after } of suggestions.flatMap((suggestion) => suggestion.words)) {
    const now = current.get(id);
    if (now === undefined || now === after) continue;
    const isOffered = now !== before;
    const earlier = byId.get(id);
    // Undo goes back to the person's own words, not to the agent's try before this one.
    const isNext = earlier && !earlier.isOffered && earlier.after === now;
    byId.set(id, { id, before: isNext ? earlier.before : now, after, isOffered });
    if (!isOffered) {
      words.set(id, after);
      current.set(id, after);
    }
  }
  return {
    changes: [...byId.values()],
    words: [...words].map(([id, text]) => ({ id, text })),
  };
}

/**
 * The changes that still need a decision. Typing in a text the agent changed is one: the words are
 * the person's from then on.
 */
export function openChanges(
  changes: readonly WordChange[],
  texts: readonly PictureText[],
): WordChange[] {
  const current = new Map(texts.map((text) => [text.id, text.translation]));
  return changes.flatMap((change) => {
    const now = current.get(change.id);
    if (now === undefined) return [];
    if (change.isOffered) return now === change.after ? [] : [{ ...change, before: now }];
    return now === change.after && change.before !== change.after ? [change] : [];
  });
}
