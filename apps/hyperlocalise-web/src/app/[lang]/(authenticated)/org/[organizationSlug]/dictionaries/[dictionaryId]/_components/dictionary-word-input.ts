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
import { canonicalizeLocale } from "@/lib/i18n/locales";
import {
  SPELLCHECK_MAX_WORD_LENGTH,
  normalizeSpellcheckWord,
} from "@/lib/spellcheck-dictionary/normalize-word";

/** go-svc caps one import request at 1,000,000 UTF-16 code units; stay below it. */
export const DICTIONARY_IMPORT_CHUNK_CHARS = 900_000;
/** Add many takes this many entries at a time. */
export const DICTIONARY_ADD_MANY_MAX = 5_000;
/** Largest file the import dialog reads. */
export const DICTIONARY_IMPORT_MAX_BYTES = 10 * 1024 * 1024;

export type DictionaryWordCheck =
  | { ok: true; word: string }
  | { ok: false; reason: "empty" | "too_long" | "contains_space" | "invalid_characters" };

/** The same rules go-svc applies to one accepted word, so the field can explain a refusal. */
export function checkDictionaryWord(raw: string): DictionaryWordCheck {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: false, reason: "empty" };
  }
  if (Array.from(trimmed.normalize("NFC")).length > SPELLCHECK_MAX_WORD_LENGTH) {
    return { ok: false, reason: "too_long" };
  }
  if (/\s/.test(trimmed)) {
    return { ok: false, reason: "contains_space" };
  }
  const parsed = normalizeSpellcheckWord(trimmed);
  return parsed ? { ok: true, word: parsed.word } : { ok: false, reason: "invalid_characters" };
}

export function wordLength(raw: string): number {
  return Array.from(raw.trim().normalize("NFC")).length;
}

/** One entry to send, with the line it came from in what the person pasted or uploaded. */
export type DictionaryWordEntry = { line: number; word: string; locale?: string };

/** Splits pasted text on new lines and commas. Lines keep their number in the pasted text. */
export function splitPastedWords(text: string): DictionaryWordEntry[] {
  const entries: DictionaryWordEntry[] = [];
  text.split(/\r?\n/).forEach((line, index) => {
    for (const part of line.split(",")) {
      const word = part.trim();
      if (word) {
        entries.push({ line: index + 1, word });
      }
    }
  });
  return entries;
}

export type DictionaryImportFile = {
  format: "txt" | "csv" | "dic";
  entries: DictionaryWordEntry[];
  /** Number of non-empty lines read, for the file summary. */
  lineCount: number;
  /** True when every row named its locale (a "locale,word" CSV). */
  hasLocaleColumn: boolean;
};

export function importFileFormat(fileName: string): DictionaryImportFile["format"] | null {
  const extension = fileName.toLowerCase().split(".").pop();
  if (extension === "txt" || extension === "csv" || extension === "dic") {
    return extension;
  }
  return null;
}

/** Reads a .txt (one word per line), .csv (word, or locale and word) or Hunspell .dic file. */
export function parseDictionaryImportFile(
  format: DictionaryImportFile["format"],
  content: string,
): DictionaryImportFile {
  const lines = content.replace(/^﻿/, "").split(/\r?\n/);
  const entries: DictionaryWordEntry[] = [];
  let lineCount = 0;

  if (format === "csv") {
    let hasLocaleColumn = true;
    lines.forEach((line, index) => {
      if (!line.trim()) return;
      lineCount += 1;
      const cells = parseCsvLine(line).map((cell) => cell.trim());
      if (index === 0 && isCsvHeader(cells)) return;
      if (cells.length >= 2 && canonicalizeLocale(cells[0] ?? "")) {
        entries.push({
          line: index + 1,
          locale: canonicalizeLocale(cells[0] ?? "") ?? undefined,
          word: cells[1] ?? "",
        });
        return;
      }
      hasLocaleColumn = false;
      entries.push({ line: index + 1, word: cells[cells.length >= 2 ? 1 : 0] ?? "" });
    });
    return { format, entries, lineCount, hasLocaleColumn: hasLocaleColumn && entries.length > 0 };
  }

  lines.forEach((line, index) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    lineCount += 1;
    if (format === "dic") {
      // The first line of a Hunspell .dic file is the word count.
      if (index === 0 && /^\d+$/.test(trimmed)) return;
      const word = stripDicFlags(trimmed);
      if (word) entries.push({ line: index + 1, word });
      return;
    }
    entries.push({ line: index + 1, word: trimmed });
  });
  return { format, entries, lineCount, hasLocaleColumn: false };
}

function isCsvHeader(cells: string[]): boolean {
  const lowered = cells.map((cell) => cell.toLowerCase());
  return (
    (lowered.length === 1 && lowered[0] === "word") ||
    (lowered.length >= 2 && lowered[0] === "locale" && lowered[1] === "word")
  );
}

/** A Hunspell entry is `word/FLAGS` followed by optional tab-separated morphology. */
function stripDicFlags(entry: string): string {
  const field = entry.split("\t")[0] ?? "";
  let word = "";
  for (let i = 0; i < field.length; i += 1) {
    const char = field[i];
    if (char === "\\" && i + 1 < field.length) {
      word += field[i + 1];
      i += 1;
      continue;
    }
    if (char === "/") break;
    word += char;
  }
  return word.trim();
}

export function parseCsvLine(line: string): string[] {
  const cells: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const char = line[i];
    if (quoted) {
      if (char === '"' && line[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else if (char === '"') {
        quoted = false;
      } else {
        cell += char;
      }
    } else if (char === '"') {
      quoted = true;
    } else if (char === ",") {
      cells.push(cell);
      cell = "";
    } else {
      cell += char;
    }
  }
  cells.push(cell);
  return cells;
}

export function csvCell(value: string | number): string {
  const text = String(value);
  return /[",\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

/** One import request: the words for a locale, and the source line of each content line. */
export type DictionaryImportChunk = { locale: string; content: string; lines: number[] };

/**
 * Groups entries by locale and splits them into requests go-svc accepts. Entries without a
 * locale, or every entry when `useFileLocales` is false, go to `fallbackLocale`.
 */
export function buildImportChunks(
  entries: readonly DictionaryWordEntry[],
  fallbackLocale: string,
  useFileLocales: boolean,
): DictionaryImportChunk[] {
  const byLocale = new Map<string, DictionaryWordEntry[]>();
  for (const entry of entries) {
    const locale = (useFileLocales && entry.locale) || fallbackLocale;
    const list = byLocale.get(locale) ?? [];
    list.push(entry);
    byLocale.set(locale, list);
  }

  const chunks: DictionaryImportChunk[] = [];
  for (const [locale, list] of byLocale) {
    let words: string[] = [];
    let lines: number[] = [];
    let size = 0;
    for (const entry of list) {
      // A word that is itself a comment line would be skipped by go-svc; keep it counted.
      const word = entry.word.replace(/\r?\n/g, " ");
      if (size + word.length + 1 > DICTIONARY_IMPORT_CHUNK_CHARS && words.length > 0) {
        chunks.push({ locale, content: words.join("\n"), lines });
        words = [];
        lines = [];
        size = 0;
      }
      words.push(word);
      lines.push(entry.line);
      size += word.length + 1;
    }
    if (words.length > 0) {
      chunks.push({ locale, content: words.join("\n"), lines });
    }
  }
  return chunks;
}

/** Counts entries per locale, for the "All locales in the file" summary. */
export function countEntriesByLocale(
  entries: readonly DictionaryWordEntry[],
  fallbackLocale: string,
): { locale: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const entry of entries) {
    const locale = entry.locale ?? fallbackLocale;
    counts.set(locale, (counts.get(locale) ?? 0) + 1);
  }
  return [...counts]
    .map(([locale, count]) => ({ locale, count }))
    .sort((a, b) => b.count - a.count || a.locale.localeCompare(b.locale));
}

export type DictionarySkipReason =
  | "already_in_dictionary"
  | "duplicate_in_file"
  | "invalid_characters"
  | "too_long"
  | "limit_reached";

/** What one import request returned (go-svc `import`). */
export type DictionaryImportChunkResult = {
  imported: number;
  skipped: number;
  duplicates: number;
  invalid: number;
  skippedLines: { line: number; word: string; reason: DictionarySkipReason }[];
};

/** A skipped line, numbered as in the person's file or paste. */
export type DictionarySkippedLine = {
  line: number;
  locale: string;
  word: string;
  reason: DictionarySkipReason;
};

export type DictionaryImportSummary = {
  imported: number;
  skipped: number;
  duplicates: number;
  invalid: number;
  locales: string[];
  skippedLines: DictionarySkippedLine[];
};

/** Adds up the results of every request and numbers skipped lines as in the source. */
export function mergeImportResults(
  results: readonly { chunk: DictionaryImportChunk; result: DictionaryImportChunkResult }[],
): DictionaryImportSummary {
  const summary: DictionaryImportSummary = {
    imported: 0,
    skipped: 0,
    duplicates: 0,
    invalid: 0,
    locales: [],
    skippedLines: [],
  };
  for (const { chunk, result } of results) {
    summary.imported += result.imported;
    // Every line sent that wasn't added: invalid, repeated, already there or over the limit.
    summary.skipped += Math.max(chunk.lines.length - result.imported, 0);
    summary.duplicates += result.duplicates;
    summary.invalid += result.invalid;
    if (!summary.locales.includes(chunk.locale)) summary.locales.push(chunk.locale);
    for (const skipped of result.skippedLines) {
      summary.skippedLines.push({
        ...skipped,
        line: chunk.lines[skipped.line - 1] ?? skipped.line,
        locale: chunk.locale,
      });
    }
  }
  summary.skippedLines.sort((a, b) => a.line - b.line);
  return summary;
}
