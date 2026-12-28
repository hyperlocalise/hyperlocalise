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
import { z } from "zod";

import type { ProjectSourceStringEntry } from "@/api/routes/project/project.schema";

/**
 * Segments a translator split or joined in the content editor, kept per source file so a later
 * upload of the same file keeps them. Mirrors `internal/i18n/segmentedit`, which export uses to
 * fold the edited segments back into one value per paragraph.
 *
 * - A split paragraph (`split`) becomes SRX span keys `<key>#srx.<n>`, one per part. Its parts
 *   are its text, so an upload whose paragraph text changed drops the split. One part keeps the
 *   paragraph whole, which undoes the sentences SRX segmentation split it into.
 * - A join (`join`) covers whole neighbouring paragraphs. Its key lists theirs
 *   (`<k1>#join.<k2>`), and its text puts a join marker between theirs, which translations keep
 *   so export can cut them back at it.
 */

export const SEGMENT_JOIN_KEY_INFIX = "#join.";
const SRX_SPAN_KEY_INFIX = "#srx.";
const SRX_SPAN_KEY = /^(.+)#srx\.(\d+)$/;
/** What a join marker stands for, shown by the editor like an inline tag. */
export const SEGMENT_JOIN_MARKER_TAG = "¶";
/** Most parts or paragraphs one edit may have. */
export const SEGMENT_EDIT_MAX_PIECES = 50;

export const segmentEditSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("split"),
    key: z.string().min(1),
    parts: z.array(z.string()).min(1).max(SEGMENT_EDIT_MAX_PIECES),
  }),
  z.object({
    kind: z.literal("join"),
    keys: z.array(z.string().min(1)).min(2).max(SEGMENT_EDIT_MAX_PIECES),
    texts: z.array(z.string()).min(2).max(SEGMENT_EDIT_MAX_PIECES),
  }),
]);

export type SegmentEdit = z.infer<typeof segmentEditSchema>;

export const segmentEditsSchema = z.array(segmentEditSchema);

/** The file's saved edits; anything unreadable counts as none. */
export function normalizeSegmentEdits(value: unknown): SegmentEdit[] {
  const parsed = segmentEditsSchema.safeParse(value);
  return parsed.success ? parsed.data : [];
}

export function segmentJoinKey(keys: readonly string[]): string {
  return keys.join(SEGMENT_JOIN_KEY_INFIX);
}

/** The paragraph keys a joined segment's key lists, or null when `key` is not one. */
function splitSegmentJoinKey(key: string): string[] | null {
  const keys = key.split(SEGMENT_JOIN_KEY_INFIX);
  return keys.length >= 2 && keys.every((part) => part !== "") ? keys : null;
}

export function isSegmentJoinKey(key: string): boolean {
  return splitSegmentJoinKey(key) !== null;
}

/** The key of the paragraph that `key` is a part of, or null when it is no part. */
export function spanParagraphKey(key: string): string | null {
  return SRX_SPAN_KEY.exec(key)?.[1] ?? null;
}

/** Whether `key` is a part of a paragraph or joins several, so the file itself lacks it. */
export function isEditedSegmentKey(key: string): boolean {
  return SRX_SPAN_KEY.test(key) || isSegmentJoinKey(key);
}

/** The n-th join point's marker, from 1. */
export function segmentJoinMarker(n: number): string {
  return `\x1e${segmentJoinMarkerName(n)}\x1f`;
}

/** The marker's name in an inline tag map: the marker without its delimiters. */
export function segmentJoinMarkerName(n: number): string {
  return `HLJNPH_0_${n}`;
}

export function segmentJoinText(texts: readonly string[]): string {
  return texts
    .map((text, index) => (index === 0 ? text : segmentJoinMarker(index) + text))
    .join("");
}

function joinMarkerTags(count: number): Record<string, string> {
  const tags: Record<string, string> = {};
  for (let n = 1; n < count; n++) {
    tags[segmentJoinMarkerName(n)] = SEGMENT_JOIN_MARKER_TAG;
  }
  return tags;
}

/** The inline tags whose placeholder `text` has, so each part carries only its own. */
function inlineTagsIn(
  tags: Record<string, string> | undefined,
  text: string,
): Record<string, string> | undefined {
  if (!tags) return undefined;
  const kept = Object.entries(tags).filter(([name]) => text.includes(`\x1e${name}\x1f`));
  return kept.length > 0 ? Object.fromEntries(kept) : undefined;
}

type OrderedEntry = { entry: ProjectSourceStringEntry; position: number; part: number };

/**
 * The paragraph `key` as ingest read it: the entry itself, or the SRX spans it was split
 * into, in order. Null when the file does not have it, or has a gap in its spans.
 */
function paragraphEntries(
  key: string,
  byKey: ReadonlyMap<string, OrderedEntry>,
  spansByKey: ReadonlyMap<string, OrderedEntry[]>,
): OrderedEntry[] | null {
  const whole = byKey.get(key);
  if (whole) return [whole];
  const spans = spansByKey.get(key);
  if (!spans || spans.length === 0) return null;
  return spans.every((span, index) => span.entry.key === `${key}${SRX_SPAN_KEY_INFIX}${index}`)
    ? spans
    : null;
}

export type AppliedSegmentEdits = {
  entries: ProjectSourceStringEntry[];
  /** Edits whose paragraphs the file no longer has with the same text; they did nothing. */
  staleCount: number;
};

/**
 * Applies a file's segment edits to the entries ingest read from it. An edit applies only when
 * every paragraph it covers is in the file with the text it had when the edit was made, so an
 * upload that changed a paragraph gets that paragraph's default segments. Entries keep their
 * reading order, and positions are numbered again from 1.
 */
export function applySegmentEdits(
  entries: readonly ProjectSourceStringEntry[],
  edits: readonly SegmentEdit[],
): AppliedSegmentEdits {
  if (edits.length === 0) {
    return { entries: [...entries], staleCount: 0 };
  }

  const byKey = new Map<string, OrderedEntry>();
  const spansByKey = new Map<string, OrderedEntry[]>();
  entries.forEach((entry, index) => {
    // Entries without a position keep the order ingest gave them, after positioned ones.
    const ordered = { entry, position: entry.position ?? Number.MAX_SAFE_INTEGER, part: index };
    const span = SRX_SPAN_KEY.exec(entry.key);
    if (span) {
      const list = spansByKey.get(span[1]!) ?? [];
      list[Number(span[2])] = ordered;
      spansByKey.set(span[1]!, list);
      return;
    }
    byKey.set(entry.key, ordered);
  });

  const removed = new Set<string>();
  const added: OrderedEntry[] = [];
  let staleCount = 0;

  for (const edit of edits) {
    if (edit.kind === "split") {
      const paragraph = paragraphEntries(edit.key, byKey, spansByKey);
      const text = paragraph?.map((item) => item.entry.text).join("");
      if (
        !paragraph ||
        text !== edit.parts.join("") ||
        paragraph.some((item) => removed.has(item.entry.key))
      ) {
        staleCount++;
        continue;
      }
      const first = paragraph[0]!;
      const inlineTags = Object.assign({}, ...paragraph.map((item) => item.entry.inlineTags ?? {}));
      for (const item of paragraph) removed.add(item.entry.key);
      edit.parts.forEach((part, index) => {
        const { inlineTags: _tags, position: _position, ...base } = first.entry;
        const partTags = inlineTagsIn(inlineTags, part);
        added.push({
          entry: {
            ...base,
            key: edit.parts.length === 1 ? edit.key : `${edit.key}${SRX_SPAN_KEY_INFIX}${index}`,
            text: part,
            ...(partTags ? { inlineTags: partTags } : {}),
          },
          position: first.position,
          part: first.part + index / SEGMENT_EDIT_MAX_PIECES,
        });
      });
      continue;
    }

    if (edit.keys.length !== edit.texts.length) {
      staleCount++;
      continue;
    }
    const members = edit.keys.map((key) => byKey.get(key));
    const matches = members.every(
      (member, index) =>
        member !== undefined &&
        !removed.has(member.entry.key) &&
        !member.entry.plural &&
        member.entry.text === edit.texts[index],
    );
    if (!matches) {
      staleCount++;
      continue;
    }
    const present = members as OrderedEntry[];
    const first = present[0]!;
    for (const member of present) removed.add(member.entry.key);
    // Each paragraph's own placeholders; Office names repeat across paragraphs, so the first
    // paragraph's wins in the map the editor shows them with.
    const inlineTags: Record<string, string> = {};
    for (const member of present.toReversed()) Object.assign(inlineTags, member.entry.inlineTags);
    Object.assign(inlineTags, joinMarkerTags(present.length));
    const { maxLength: _maxLength, position: _position, ...base } = first.entry;
    added.push({
      entry: {
        ...base,
        key: segmentJoinKey(edit.keys),
        text: segmentJoinText(edit.texts),
        inlineTags,
      },
      position: first.position,
      part: first.part,
    });
  }

  const kept: OrderedEntry[] = [];
  for (const item of [...byKey.values(), ...[...spansByKey.values()].flat()]) {
    if (item && !removed.has(item.entry.key)) kept.push(item);
  }
  const ordered = [...kept, ...added].toSorted(
    (a, b) => a.position - b.position || a.part - b.part,
  );
  return {
    entries: ordered.map(({ entry }, index) => ({ ...entry, position: index + 1 })),
    staleCount,
  };
}

const JOIN_MARKER = new RegExp(
  `${String.fromCharCode(0x1e)}HLJNPH_0_(\\d+)${String.fromCharCode(0x1f)}`,
  "g",
);

/**
 * Cuts a joined segment's translation at its join markers, or returns null unless it has each
 * marker once, in order. Spaces and tabs beside a marker are dropped, since each part becomes
 * the whole text of its own paragraph.
 */
function splitJoinedText(text: string, count: number): string[] | null {
  const markers = [...text.matchAll(JOIN_MARKER)];
  if (
    markers.length !== count - 1 ||
    markers.some((marker, index) => Number(marker[1]) !== index + 1)
  ) {
    return null;
  }
  let cursor = 0;
  const parts = markers.map((marker) => {
    const part = text.slice(cursor, marker.index);
    cursor = marker.index + marker[0].length;
    return part;
  });
  parts.push(text.slice(cursor));
  return parts.map((part, index) => {
    const start = index > 0 ? part.replace(/^[ \t]+/, "") : part;
    return index < count - 1 ? start.replace(/[ \t]+$/, "") : start;
  });
}

/** A part's translation with the space its source starts with, which translators often drop. */
export function withLeadingSpaceOf(source: string, translated: string): string {
  const lead = /^\s*/.exec(source)![0];
  return translated.startsWith(lead) ? translated : lead + translated.trimStart();
}

/**
 * Folds split and joined segments back into one value per paragraph, which is what a file writer
 * takes. Mirrors `segmentedit.ExpandValues` in Go. `sources` has the source text of every split
 * or joined segment the file has now; a value of any other one is left over from an earlier
 * upload and is dropped, so it never replaces the translation of the paragraph as it reads now.
 *
 * - A joined segment is cut at its markers. One that lost or reordered them is dropped.
 * - The parts of a split paragraph are joined once each has a translation. Until then they are
 *   dropped, so a paragraph never mixes source and target text.
 */
export function foldEditedSegments(
  values: Readonly<Record<string, string>>,
  sources: Readonly<Record<string, string>>,
): Record<string, string> {
  const folded: Record<string, string> = {};
  for (const [key, value] of Object.entries(values)) {
    if (!isEditedSegmentKey(key)) {
      folded[key] = value;
    }
  }

  const partsByKey = new Map<string, string[]>();
  for (const [key, source] of Object.entries(sources)) {
    const span = SRX_SPAN_KEY.exec(key);
    if (span) {
      const parts = partsByKey.get(span[1]!) ?? [];
      parts[Number(span[2])] = source;
      partsByKey.set(span[1]!, parts);
      continue;
    }
    const keys = splitSegmentJoinKey(key);
    const texts = keys && values[key] !== undefined && splitJoinedText(values[key], keys.length);
    if (keys && texts) {
      keys.forEach((paragraphKey, index) => {
        folded[paragraphKey] = texts[index]!;
      });
    }
  }

  for (const [key, parts] of partsByKey) {
    // Array.from fills a missing part with undefined, which leaves the paragraph incomplete.
    const texts = Array.from(parts, (source: string | undefined, index) => {
      if (source === undefined) return "";
      // A part that is only space has nothing to translate.
      const text = values[`${key}${SRX_SPAN_KEY_INFIX}${index}`] || (source.trim() ? "" : source);
      return text && withLeadingSpaceOf(source, text);
    });
    if (texts.every((text) => text !== "")) {
      folded[key] = texts.join("");
    }
  }
  return folded;
}
