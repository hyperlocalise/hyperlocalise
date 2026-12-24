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
import { and, eq, inArray, sql } from "drizzle-orm";

import { schema, type DatabaseTransaction } from "@/lib/database/client";
import { isWordPressPluginSourcePath } from "@/lib/projects/files/plugin-document-source-path";
import { isSanityCatSourcePath } from "@/lib/sanity/segment-file";
import { inferSupportedTranslationFileFormat } from "@/lib/translation/file-formats";

/**
 * Document formats key each segment by its place in the file: HTML and Markdown by tag path and
 * occurrence (`md.p`, `md.p.2`), AsciiDoc likewise (`adoc.paragraph.3`), plain text by paragraph
 * number (`txt.0004`) and PDF by page and block (`page-2#5`). Our WordPress plugin and Sanity key
 * a document's text by block number (`content.3.0.0`, `sanity.k.body.3.children.0.text`). A
 * paragraph added or removed above another moves it to a new key. On re-import the stored key rows are renamed to follow their
 * text, so translations, history and comments stay with the text they translate instead of the
 * position.
 */

export type StoredDocumentKey = {
  id: string;
  key: string;
  sourceText: string;
  /** The file's text at the last import; differs from `sourceText` after an edit here. */
  importedSourceText?: string | null;
};
export type IncomingDocumentEntry = { key: string; text: string };
export type DocumentKeyRename = { id: string; from: string; to: string };

export type DocumentKeySlot = { path: string; occurrence: number };

/** How one format's keys read as slots and how its text compares. */
export type DocumentKeyLayout = {
  /** Whether a key is one of this format's positional segment keys. */
  owns: (key: string) => boolean;
  /** The key's structural path and its 1-based order on that path. */
  slotOf: (key: string) => DocumentKeySlot;
  /** Text as a match reads it. */
  matchText: (text: string) => string;
};

const DOTTED_SLOT_KEY = /^(.*?)(?:\.(\d+))?$/;
const PDF_KEY = /^page-(\d+)#(\d+)$/;
/** Leaves room for any block count on a page while keeping page order. */
const PDF_BLOCKS_PER_PAGE = 1_000_000;

/** `prefix.path` is occurrence 1 and `prefix.path.N` occurrence N, as HTML, Markdown and AsciiDoc key. */
export function dottedSlotOf(key: string): DocumentKeySlot {
  const match = DOTTED_SLOT_KEY.exec(key);
  return { path: match?.[1] ?? key, occurrence: Number(match?.[2] ?? 1) };
}

/** Whitespace runs ignored, so reflowed or re-wrapped paragraphs still match. */
export function whitespaceInsensitiveText(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

function dottedLayout(prefix: string): DocumentKeyLayout {
  return {
    owns: (key) => key.startsWith(prefix),
    slotOf: dottedSlotOf,
    matchText: whitespaceInsensitiveText,
  };
}

const MARKDOWN_LAYOUT = dottedLayout("md.");
const ASCIIDOC_LAYOUT = dottedLayout("adoc.");
const PLAIN_TEXT_LAYOUT = dottedLayout("txt.");
const PDF_LAYOUT: DocumentKeyLayout = {
  owns: (key) => PDF_KEY.test(key),
  // One path for the whole document, so a paragraph that reflows onto the next page still pairs.
  slotOf: (key) => {
    const match = PDF_KEY.exec(key);
    return {
      path: "page",
      occurrence: match ? Number(match[1]) * PDF_BLOCKS_PER_PAGE + Number(match[2]) : 0,
    };
  },
  matchText: whitespaceInsensitiveText,
};

const BLOCK_NUMBER_LEVELS = 5;
/** Leaves room for a thousand blocks inside each block; the outermost level has room for more. */
const BLOCKS_PER_LEVEL = 1_000;

/** Nested block numbers, outermost first, as one number that keeps document order. */
function blockOccurrence(numbers: readonly number[]): number {
  let occurrence = 0;
  for (let level = 0; level < BLOCK_NUMBER_LEVELS; level += 1) {
    // Counted from 1, so a block sorts before the blocks inside it.
    const number = level < numbers.length ? numbers[level]! + 1 : 0;
    const limit = level === 0 ? BLOCKS_PER_LEVEL * 8 : BLOCKS_PER_LEVEL - 1;
    occurrence = occurrence * BLOCKS_PER_LEVEL + Math.min(number, limit);
  }
  return occurrence;
}

/** `content.<block>-<inner block>.<part>.<paragraph>`; the title, excerpt and meta keep their keys. */
const WORDPRESS_LAYOUT: DocumentKeyLayout = {
  owns: (key) => /^content\.\d/.test(key),
  slotOf: (key) => ({
    path: "content",
    occurrence: blockOccurrence((key.split("~")[0]!.match(/\d+/g) ?? []).map(Number)),
  }),
  matchText: whitespaceInsensitiveText,
};

/** `sanity.k.<field path>`, where a list item's place is a number. Fields outside lists keep their keys. */
const SANITY_LAYOUT: DocumentKeyLayout = {
  owns: (key) => /^sanity\.k\..*\.\d+(?:[.~]|$)/.test(key),
  slotOf: (key) => {
    const numbers: number[] = [];
    const path = key
      .split("~")[0]!
      .split(".")
      .map((part) => {
        if (!/^\d+$/.test(part)) return part;
        numbers.push(Number(part));
        return "#";
      })
      .join(".");
    return { path, occurrence: blockOccurrence(numbers) };
  },
  matchText: whitespaceInsensitiveText,
};

/** The key layout of a source path whose segments are keyed by position, other than HTML. */
export function documentKeyLayoutForSourcePath(sourcePath: string): DocumentKeyLayout | undefined {
  if (isWordPressPluginSourcePath(sourcePath)) return WORDPRESS_LAYOUT;
  if (isSanityCatSourcePath(sourcePath)) return SANITY_LAYOUT;
  switch (inferSupportedTranslationFileFormat(sourcePath)) {
    case "markdown":
    case "mdx":
      return MARKDOWN_LAYOUT;
    case "asciidoc":
      return ASCIIDOC_LAYOUT;
    case "txt":
      return PLAIN_TEXT_LAYOUT;
    case "pdf":
      return PDF_LAYOUT;
    default:
      return undefined;
  }
}

/** The key a row takes when its slot goes to another segment and its own text is gone. */
export function displacedDocumentKey(row: { id: string; key: string }): string {
  return `${row.key}~moved-${row.id}`;
}

/**
 * Plans the key renames that make stored rows follow their text:
 * 1. A row whose key still holds the same text stays.
 * 2. Each other new segment takes the unclaimed row with the same text, the nearest slot first
 *    when the text repeats.
 * 3. Between two segments that matched, on the same path, edited segments pair up in order when
 *    as many rows as segments are left, so a segment both edited and moved keeps its
 *    translation (which then goes through the usual source-change rules).
 * A row whose slot another row takes and that matched nothing is renamed out of the way, so the
 * missing-key pass removes or hides it. Returns no renames when nothing moved.
 */
export function planDocumentKeyRenames(
  stored: readonly StoredDocumentKey[],
  entries: readonly IncomingDocumentEntry[],
  layout: DocumentKeyLayout,
): DocumentKeyRename[] {
  const rows = stored.filter((row) => layout.owns(row.key));
  const documentEntries = entries.filter((entry) => layout.owns(entry.key));
  const rowText = (row: StoredDocumentKey) =>
    layout.matchText(row.importedSourceText ?? row.sourceText);
  const slotDistance = (from: string, to: string) => {
    const a = layout.slotOf(from);
    const b = layout.slotOf(to);
    const occurrence = Math.abs(a.occurrence - b.occurrence);
    // The same path first, then the nearest occurrence.
    return a.path === b.path ? occurrence : Number.MAX_SAFE_INTEGER / 2 + occurrence;
  };
  const rowByKey = new Map(rows.map((row) => [row.key, row]));
  /** Row id → the new key it takes. */
  const claims = new Map<string, string>();
  /** New keys a row was found for. */
  const filled = new Set<string>();
  const claim = (row: StoredDocumentKey, key: string) => {
    claims.set(row.id, key);
    filled.add(key);
  };

  for (const entry of documentEntries) {
    const row = rowByKey.get(entry.key);
    if (row && rowText(row) === layout.matchText(entry.text)) claim(row, entry.key);
  }

  const rowsByText = new Map<string, StoredDocumentKey[]>();
  for (const row of rows) {
    if (claims.has(row.id)) continue;
    const text = rowText(row);
    const list = rowsByText.get(text) ?? [];
    list.push(row);
    rowsByText.set(text, list);
  }
  for (const entry of documentEntries) {
    if (filled.has(entry.key)) continue;
    const candidates = (rowsByText.get(layout.matchText(entry.text)) ?? []).filter(
      (row) => !claims.has(row.id),
    );
    if (candidates.length === 0) continue;
    const best = candidates.reduce((closest, row) =>
      slotDistance(row.key, entry.key) < slotDistance(closest.key, entry.key) ? row : closest,
    );
    claim(best, entry.key);
  }

  pairEditedSegments(rows, documentEntries, layout, claims, filled, claim);

  const renames: DocumentKeyRename[] = [];
  for (const row of rows) {
    const to = claims.get(row.id);
    if (to !== undefined && to !== row.key) renames.push({ id: row.id, from: row.key, to });
  }
  if (renames.length === 0) return [];

  const targets = new Set(renames.map((rename) => rename.to));
  for (const row of rows) {
    if (!claims.has(row.id) && targets.has(row.key)) {
      renames.push({ id: row.id, from: row.key, to: displacedDocumentKey(row) });
    }
  }
  return renames;
}

/** Step 3 of {@link planDocumentKeyRenames}: pairs what is left between matched segments. */
function pairEditedSegments(
  rows: readonly StoredDocumentKey[],
  entries: readonly IncomingDocumentEntry[],
  layout: DocumentKeyLayout,
  claims: ReadonlyMap<string, string>,
  filled: ReadonlySet<string>,
  claim: (row: StoredDocumentKey, key: string) => void,
) {
  type OldSlot = { row: StoredDocumentKey; occurrence: number };
  type NewSlot = { key: string; occurrence: number };
  const oldByPath = groupBySlotPath(
    rows,
    (row) => layout.slotOf(row.key),
    (row, occurrence): OldSlot => ({ row, occurrence }),
  );
  const newByPath = groupBySlotPath(
    entries,
    (entry) => layout.slotOf(entry.key),
    (entry, occurrence): NewSlot => ({ key: entry.key, occurrence }),
  );

  for (const [path, olds] of oldByPath) {
    const news = newByPath.get(path);
    if (!news) continue;
    const newOccurrence = new Map(news.map((item) => [item.key, item.occurrence]));
    // Matched pairs on this path, in document order, kept only while both sides move forward.
    const anchors: Array<{ old: number; next: number }> = [];
    for (const { row, occurrence } of olds) {
      const to = claims.get(row.id);
      const next = to === undefined ? undefined : newOccurrence.get(to);
      if (next === undefined) continue;
      const last = anchors.at(-1);
      if (!last || (occurrence > last.old && next > last.next)) {
        anchors.push({ old: occurrence, next });
      }
    }
    if (anchors.length === 0) continue;
    const oldAnchors = anchors.map((anchor) => anchor.old);
    const newAnchors = anchors.map((anchor) => anchor.next);
    // Gap g lies between anchor g-1 and anchor g. A slot equal to an anchor is that anchor.
    const oldGaps = new Map<number, OldSlot[]>();
    for (const item of olds) {
      if (claims.has(item.row.id)) continue;
      const gap = countBelow(oldAnchors, item.occurrence);
      if (oldAnchors[gap] === item.occurrence) continue;
      const list = oldGaps.get(gap) ?? [];
      list.push(item);
      oldGaps.set(gap, list);
    }
    const newGaps = new Map<number, NewSlot[]>();
    for (const item of news) {
      if (filled.has(item.key)) continue;
      const gap = countBelow(newAnchors, item.occurrence);
      if (newAnchors[gap] === item.occurrence) continue;
      const list = newGaps.get(gap) ?? [];
      list.push(item);
      newGaps.set(gap, list);
    }
    for (const [gap, leftOld] of oldGaps) {
      const leftNew = newGaps.get(gap);
      if (!leftNew || leftNew.length !== leftOld.length) continue;
      leftOld.forEach((item, position) => claim(item.row, leftNew[position]!.key));
    }
  }
}

function groupBySlotPath<T, S extends { occurrence: number }>(
  items: readonly T[],
  slotOf: (item: T) => DocumentKeySlot,
  slot: (item: T, occurrence: number) => S,
): Map<string, S[]> {
  const out = new Map<string, S[]>();
  for (const item of items) {
    const { path, occurrence } = slotOf(item);
    const list = out.get(path) ?? [];
    list.push(slot(item, occurrence));
    out.set(path, list);
  }
  for (const list of out.values()) list.sort((a, b) => a.occurrence - b.occurrence);
  return out;
}

/** How many of the ascending `values` are below `value`. */
function countBelow(values: readonly number[], value: number): number {
  let low = 0;
  let high = values.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (values[middle]! < value) low = middle + 1;
    else high = middle;
  }
  return low;
}

export async function readStoredDocumentKeys(
  tx: DatabaseTransaction,
  input: { organizationId: string; projectId: string; repositorySourceFileId: string },
): Promise<StoredDocumentKey[]> {
  return tx
    .select({
      id: schema.projectTranslationKeys.id,
      key: schema.projectTranslationKeys.key,
      sourceText: schema.projectTranslationKeys.sourceText,
      importedSourceText: schema.projectTranslationKeys.importedSourceText,
    })
    .from(schema.projectTranslationKeys)
    .where(
      and(
        eq(schema.projectTranslationKeys.organizationId, input.organizationId),
        eq(schema.projectTranslationKeys.projectId, input.projectId),
        eq(schema.projectTranslationKeys.repositorySourceFileId, input.repositorySourceFileId),
      ),
    );
}

const RENAME_BATCH_SIZE = 500;

/** Applies planned renames to stored key rows. */
export async function applyDocumentKeyRenames(
  tx: DatabaseTransaction,
  renames: readonly DocumentKeyRename[],
) {
  if (renames.length === 0) return;
  // Locked in id order first, as translation writers and go-svc lock keys, so a rename cannot
  // deadlock with an editor save.
  const ids = renames.map((rename) => rename.id).sort();
  for (let start = 0; start < ids.length; start += RENAME_BATCH_SIZE) {
    await tx
      .select({ id: schema.projectTranslationKeys.id })
      .from(schema.projectTranslationKeys)
      .where(inArray(schema.projectTranslationKeys.id, ids.slice(start, start + RENAME_BATCH_SIZE)))
      .orderBy(schema.projectTranslationKeys.id)
      .for("update");
  }
  // Two passes: keys are unique per file, and a rename may take a key another row is leaving.
  await setKeys(
    tx,
    renames.map((rename) => ({ id: rename.id, key: `${rename.from}~moving-${rename.id}` })),
  );
  await setKeys(
    tx,
    renames.map((rename) => ({ id: rename.id, key: rename.to })),
  );
}

async function setKeys(tx: DatabaseTransaction, rows: Array<{ id: string; key: string }>) {
  for (let start = 0; start < rows.length; start += RENAME_BATCH_SIZE) {
    const batch = rows.slice(start, start + RENAME_BATCH_SIZE);
    await tx.execute(sql`
      update ${schema.projectTranslationKeys} as k
      set key = v.key
      from (values ${sql.join(
        batch.map((row) => sql`(${row.id}::uuid, ${row.key})`),
        sql`, `,
      )}) as v(id, key)
      where k.id = v.id
    `);
  }
}

/**
 * Renames a positional document file's key rows so each follows its text (see
 * {@link planDocumentKeyRenames}). Run it inside ingest reconciliation before the new keys are
 * upserted, while the rows still hold the text they were translated from. Returns the renames.
 */
export async function renameDocumentKeysToFollowText(
  tx: DatabaseTransaction,
  input: {
    organizationId: string;
    projectId: string;
    repositorySourceFileId: string;
    entries: readonly IncomingDocumentEntry[];
    layout: DocumentKeyLayout;
  },
): Promise<DocumentKeyRename[]> {
  const stored = await readStoredDocumentKeys(tx, input);
  const renames = planDocumentKeyRenames(stored, input.entries, input.layout);
  await applyDocumentKeyRenames(tx, renames);
  return renames;
}
