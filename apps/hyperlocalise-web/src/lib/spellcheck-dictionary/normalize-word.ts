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
export const SPELLCHECK_MAX_WORD_LENGTH = 64;
export const SPELLCHECK_MAX_LIBRARY_WORDS = 20_000;
export const SPELLCHECK_MAX_RESOLVED_WORDS = 5_000;
/** UTF-8 JSON-array budget so CAT validate requests stay under go-svc's 512 KiB body limit. */
export const SPELLCHECK_MAX_ACCEPTED_WORDS_BYTES = 256 * 1024;
/** Five bind values per row; stay well under PostgreSQL's 65,535-parameter limit. */
export const SPELLCHECK_WORD_INSERT_CHUNK_SIZE = 1_000;

const utf8Encoder = new TextEncoder();

const WORD_CHAR_PATTERN = /^[\p{L}\p{M}\p{Nd}'’ʼʻ\-\u2010\u2011 .&]+$/u;
const LETTER_OR_DIGIT_PATTERN = /[\p{L}\p{Nd}]/u;

export type NormalizedSpellcheckWord = {
  word: string;
  wordNormalized: string;
};

export function foldSpellcheckWord(word: string): string {
  return word.trim().toLocaleLowerCase("en");
}

/** The entry as go-svc stores it: trimmed, NFC, and with each run of spaces made one space. */
export function spellcheckEntryText(raw: string): string {
  return raw.trim().normalize("NFC").replace(/\s+/g, " ");
}

/** Accepts one word or phrase by the rules of go-svc's normalizeDictionaryWord. */
export function normalizeSpellcheckWord(raw: string): NormalizedSpellcheckWord | null {
  const word = spellcheckEntryText(raw);
  if (
    Array.from(word).length > SPELLCHECK_MAX_WORD_LENGTH ||
    !WORD_CHAR_PATTERN.test(word) ||
    !LETTER_OR_DIGIT_PATTERN.test(word)
  ) {
    return null;
  }

  return { word, wordNormalized: foldSpellcheckWord(word) };
}

/** Whether an accepted entry is several words, such as "Hyper Localise". */
export function isSpellcheckPhrase(word: string): boolean {
  return word.includes(" ");
}

export function parseSpellcheckWordFile(content: string): NormalizedSpellcheckWord[] {
  const seen = new Set<string>();
  const words: NormalizedSpellcheckWord[] = [];

  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) {
      continue;
    }

    const parsed = normalizeSpellcheckWord(trimmed);
    if (!parsed || seen.has(parsed.wordNormalized)) {
      continue;
    }

    seen.add(parsed.wordNormalized);
    words.push(parsed);
  }

  return words;
}

export function serializeSpellcheckWordFile(words: readonly string[]): string {
  return `${words.join("\n")}\n`;
}

export function utf8ByteLength(value: string): number {
  return utf8Encoder.encode(value).length;
}

export function chunkItems<T>(items: readonly T[], size: number): T[][] {
  const chunks: T[][] = [];
  const chunkSize = Math.max(size, 1);
  for (let index = 0; index < items.length; index += chunkSize) {
    chunks.push(items.slice(index, index + chunkSize));
  }
  return chunks;
}

export function selectSpellcheckWordsToImport(input: {
  parsedWords: readonly NormalizedSpellcheckWord[];
  existingNormalized: ReadonlySet<string>;
  remainingCapacity: number;
}): NormalizedSpellcheckWord[] {
  const novel = input.parsedWords.filter(
    (word) => !input.existingNormalized.has(word.wordNormalized),
  );
  return novel.slice(0, Math.max(input.remainingCapacity, 0));
}

/** What a word adds to a request. A case-sensitive word is sent in two lists. */
function acceptedWordBytes(word: string, caseSensitive: ReadonlySet<string>): number {
  const bytes = utf8ByteLength(JSON.stringify(word));
  return caseSensitive.has(word) ? bytes * 2 + 1 : bytes;
}

function encodedAcceptedWordsBytes(
  words: readonly string[],
  caseSensitive: ReadonlySet<string>,
): number {
  let bytes = 2;
  for (const [index, word] of words.entries()) {
    bytes += acceptedWordBytes(word, caseSensitive);
    if (index > 0) {
      bytes += 1;
    }
  }
  return bytes;
}

export function capResolvedSpellcheckWords(
  words: readonly string[],
  caseSensitive: ReadonlySet<string> = new Set(),
): string[] {
  const withinCount = words.length <= SPELLCHECK_MAX_RESOLVED_WORDS;
  if (
    withinCount &&
    encodedAcceptedWordsBytes(words, caseSensitive) <= SPELLCHECK_MAX_ACCEPTED_WORDS_BYTES
  ) {
    return [...words];
  }

  const capped: string[] = [];
  let bytes = 2;
  const candidates = [...words].toSorted((left, right) => left.localeCompare(right, "en"));
  const limit = Math.min(candidates.length, SPELLCHECK_MAX_RESOLVED_WORDS);

  for (let index = 0; index < limit; index += 1) {
    const word = candidates[index];
    if (word === undefined) {
      break;
    }
    const wordBytes = acceptedWordBytes(word, caseSensitive);
    const extra = capped.length === 0 ? wordBytes : wordBytes + 1;
    if (bytes + extra > SPELLCHECK_MAX_ACCEPTED_WORDS_BYTES) {
      break;
    }
    capped.push(word);
    bytes += extra;
  }

  return capped;
}
