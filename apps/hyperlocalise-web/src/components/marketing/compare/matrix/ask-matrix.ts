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
/** Words that say nothing about what somebody asks for. */
const SMALL_WORDS = new Set(
  "find i a an the to of in on it is my we our you be can could would like want wish that this with for and or have has do does did not no there which when me at some any more make tell work works should two use things thing need give get them they those what your platform please".split(
    " ",
  ),
);

const EXACT = 2;
const SAME_START = 1.2;
const START_LENGTH = 5;
const UNSPACED_SCRIPT =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}]/u;

/** Words of a text. Scripts without spaces give pairs of letters, which overlap when texts agree. */
export function askWords(text: string): string[] {
  const runs = text.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
  return runs.flatMap((run) => {
    if (!UNSPACED_SCRIPT.test(run)) {
      return SMALL_WORDS.has(run) ? [] : [run];
    }
    const letters = Array.from(run);
    return letters.length < 2
      ? letters
      : letters.slice(1).map((letter, index) => `${letters[index]}${letter}`);
  });
}

const start = (word: string) => (word.length > START_LENGTH ? word.slice(0, START_LENGTH) : word);

/**
 * Finds the entry that best answers a question, or null when nothing fits well enough. It is better
 * to say that we don't know than to answer something else.
 */
export function findAskMatch<Entry extends { askText: string }>(
  question: string,
  entries: readonly Entry[],
): Entry | null {
  const asked = [...new Set(askWords(question))];
  let best: Entry | null = null;
  let bestScore = 0;

  for (const entry of entries) {
    const words = new Set(askWords(entry.askText));
    const starts = new Set([...words].map(start));
    const score = asked.reduce(
      (total, word) => total + (words.has(word) ? EXACT : starts.has(start(word)) ? SAME_START : 0),
      0,
    );
    if (score > bestScore) {
      best = entry;
      bestScore = score;
    }
  }

  return bestScore >= EXACT ? best : null;
}
