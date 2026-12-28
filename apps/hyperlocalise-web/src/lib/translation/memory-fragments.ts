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
import { and, eq, inArray, ne, sql } from "drizzle-orm";

import { db, schema } from "@/lib/database/client";
import { normalizeTranslationMemorySourceText } from "@/lib/translation/normalizeTranslationMemorySourceText";

/** A memory entry whose whole source is a part of a string. */
export type MemoryFragment = {
  id: string;
  sourceText: string;
  targetText: string;
  memoryName: string;
  /** The entry is pending review. */
  needsReview: boolean;
};

type Part = {
  text: string;
  /** The first word of the part and the one after its last, as positions in the string's words. */
  start: number;
  end: number;
};

/** A single word is a glossary's work, and would fill the list with everyday words. */
const MIN_WORDS = 2;
/** A longer part is not looked up, and neither are the words of a string after the first 150. */
const MAX_PART_WORDS = 30;
const MAX_STRING_WORDS = 150;
const MAX_FRAGMENTS = 5;

function capitalizationTwin(text: string): string {
  const first = String.fromCodePoint(text.codePointAt(0)!);
  const lower = first.toLowerCase();
  return (first === lower ? first.toUpperCase() : lower) + text.slice(first.length);
}

/**
 * The runs of whole words in a string, each also with the punctuation right after it, because an
 * entry can end with a full stop where the string goes on. The whole string is left out.
 */
export function stringParts(sourceText: string, locale: string): Part[] {
  const text = normalizeTranslationMemorySourceText(sourceText);
  let segmenter: Intl.Segmenter;
  try {
    segmenter = new Intl.Segmenter(locale, { granularity: "word" });
  } catch {
    segmenter = new Intl.Segmenter(undefined, { granularity: "word" });
  }
  const words: { start: number; end: number; punctuationEnd: number }[] = [];
  for (const { segment, index, isWordLike } of segmenter.segment(text)) {
    const last = words.at(-1);
    const end = index + segment.length;
    if (isWordLike) {
      if (words.length === MAX_STRING_WORDS) break;
      words.push({ start: index, end, punctuationEnd: end });
    } else if (last && last.punctuationEnd === index && segment.trim()) {
      last.punctuationEnd = end;
    }
  }
  const parts: Part[] = [];
  for (const [start, first] of words.entries()) {
    const longest = Math.min(words.length, start + MAX_PART_WORDS);
    for (let end = start + MIN_WORDS; end <= longest; end += 1) {
      const last = words[end - 1]!;
      for (const stop of new Set([last.end, last.punctuationEnd])) {
        const part = text.slice(first.start, stop);
        if (part !== text) parts.push({ text: part, start, end });
      }
    }
  }
  return parts;
}

/**
 * The memory entries that translate a part of a string, in the order of the string. The longest
 * parts win, and no two overlap. A part may differ from the entry in the case of its first letter.
 */
export async function findMemoryFragments(input: {
  projectId: string;
  sourceLocale: string;
  targetLocale: string;
  sourceText: string;
}): Promise<MemoryFragment[]> {
  const parts = stringParts(input.sourceText, input.sourceLocale);
  if (parts.length === 0) return [];
  const texts = [...new Set(parts.flatMap(({ text }) => [text, capitalizationTwin(text)]))];
  const memories = await db
    .select({ id: schema.memories.id, name: schema.memories.name })
    .from(schema.projectMemories)
    .innerJoin(schema.memories, eq(schema.projectMemories.memoryId, schema.memories.id))
    .where(
      and(
        eq(schema.projectMemories.projectId, input.projectId),
        eq(schema.memories.status, "active"),
        sql`${schema.memories.capabilityMode} is distinct from 'reference_only'`,
      ),
    );
  if (memories.length === 0) return [];

  const entry = schema.memoryEntries;
  const rows = await db
    .select({
      id: entry.id,
      memoryId: entry.memoryId,
      sourceText: entry.sourceText,
      normalizedSourceText: entry.normalizedSourceText,
      targetText: entry.targetText,
      reviewStatus: entry.reviewStatus,
      updatedAt: entry.updatedAt,
    })
    .from(entry)
    .where(
      and(
        inArray(
          entry.memoryId,
          memories.map((memory) => memory.id),
        ),
        eq(entry.sourceLocale, input.sourceLocale),
        eq(entry.targetLocale, input.targetLocale),
        inArray(entry.reviewStatus, ["approved", "pending"]),
        ne(entry.targetText, ""),
        // One bound list, however many parts there are.
        sql`${entry.normalizedSourceText} = any(${sql.param(texts)}::text[])`,
      ),
    );

  // Of several translations of a part: an approved one first, then the newest.
  rows.sort(
    (left, right) =>
      Number(left.reviewStatus !== "approved") - Number(right.reviewStatus !== "approved") ||
      right.updatedAt.getTime() - left.updatedAt.getTime() ||
      left.id.localeCompare(right.id),
  );
  const rowByText = new Map<string, (typeof rows)[number]>();
  for (const row of rows) {
    if (!rowByText.has(row.normalizedSourceText)) rowByText.set(row.normalizedSourceText, row);
  }
  const memoryNames = new Map(memories.map((memory) => [memory.id, memory.name]));
  const taken: (Part & { row: (typeof rows)[number] })[] = [];
  const longestFirst = parts.toSorted(
    (left, right) =>
      right.end - right.start - (left.end - left.start) ||
      right.text.length - left.text.length ||
      left.start - right.start,
  );
  for (const part of longestFirst) {
    const row = rowByText.get(part.text) ?? rowByText.get(capitalizationTwin(part.text));
    if (!row || taken.some((other) => part.start < other.end && other.start < part.end)) continue;
    taken.push({ ...part, row });
    if (taken.length === MAX_FRAGMENTS) break;
  }
  return taken
    .toSorted((left, right) => left.start - right.start)
    .map(({ row }) => ({
      id: row.id,
      sourceText: row.sourceText,
      targetText: row.targetText,
      memoryName: memoryNames.get(row.memoryId) ?? "",
      needsReview: row.reviewStatus !== "approved",
    }));
}
