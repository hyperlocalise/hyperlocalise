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
import {
  recordProjectTranslationRevisions,
  writeProjectTranslations,
  type ProjectTranslationRevisionSource,
} from "@/lib/projects/translations/project-translation-revisions";

import { extractHtmlIngestEntriesInOrder, trimHtmlLayoutSpace } from "./html-ingest-entries";

/**
 * A native HTML string's key is its place in the page (`html.body.p`, `html.body.p.2`, …), so a
 * sentence added or removed above another moves that sentence to a new key. On re-import the
 * stored key rows are renamed to follow their sentence, so translations, history and comments
 * stay with the text they translate instead of the position.
 */

export type StoredHtmlKey = {
  id: string;
  key: string;
  sourceText: string;
  /** The file's text at the last import; differs from `sourceText` after an edit here. */
  importedSourceText?: string | null;
};
export type IncomingHtmlEntry = { key: string; text: string };
export type HtmlKeyRename = { id: string; from: string; to: string };

const SLOT_KEY = /^(.*?)(?:\.(\d+))?$/;
// oxlint-disable-next-line no-control-regex
const PLACEHOLDER_TOKEN = /\x1eHLHTPH_[0-9A-F]{12}_(\d+)\x1f/g;

/**
 * Text as a match reads it: layout and whitespace runs ignored, and inline tags by position
 * only, so a link whose URL changed (tracking parameters) still matches its sentence.
 */
function matchText(text: string): string {
  return text.replace(PLACEHOLDER_TOKEN, "\x1e$1\x1f").replace(/\s+/g, " ").trim();
}

function rowText(row: StoredHtmlKey): string {
  return matchText(row.importedSourceText ?? row.sourceText);
}

function slotOf(key: string): { path: string; occurrence: number } {
  const match = SLOT_KEY.exec(key);
  return { path: match?.[1] ?? key, occurrence: Number(match?.[2] ?? 1) };
}

/** Lower is closer: the same tag path first, then the nearest occurrence. */
function slotDistance(from: string, to: string): number {
  const a = slotOf(from);
  const b = slotOf(to);
  const occurrence = Math.abs(a.occurrence - b.occurrence);
  return a.path === b.path ? occurrence : 1_000_000 + occurrence;
}

/** The key a row takes when its slot goes to another sentence and its own sentence is gone. */
export function displacedHtmlKey(row: { id: string; key: string }): string {
  return `${row.key}~moved-${row.id}`;
}

/**
 * Plans the key renames that make stored rows follow their sentence:
 * 1. A row whose key still holds the same text stays.
 * 2. Each other new string takes the unclaimed row with the same text, the nearest slot first
 *    when the text repeats.
 * 3. Between two sentences that matched, on the same tag path, edited sentences pair up in
 *    order when as many rows as strings are left, so a sentence both edited and moved keeps its
 *    translation (which then goes through the usual source-change rules).
 * A row whose slot another row takes and that matched nothing is renamed out of the way, so the
 * missing-key pass removes or hides it. Returns no renames when nothing moved.
 */
export function planHtmlKeyRenames(
  stored: readonly StoredHtmlKey[],
  entries: readonly IncomingHtmlEntry[],
): HtmlKeyRename[] {
  const rows = stored.filter((row) => row.key.startsWith("html."));
  const htmlEntries = entries.filter((entry) => entry.key.startsWith("html."));
  const rowByKey = new Map(rows.map((row) => [row.key, row]));
  /** Row id → the new key it takes. */
  const claims = new Map<string, string>();
  /** New keys a row was found for. */
  const filled = new Set<string>();
  const claim = (row: StoredHtmlKey, key: string) => {
    claims.set(row.id, key);
    filled.add(key);
  };

  for (const entry of htmlEntries) {
    const row = rowByKey.get(entry.key);
    if (row && rowText(row) === matchText(entry.text)) claim(row, entry.key);
  }

  const rowsByText = new Map<string, StoredHtmlKey[]>();
  for (const row of rows) {
    if (claims.has(row.id)) continue;
    const text = rowText(row);
    const list = rowsByText.get(text) ?? [];
    list.push(row);
    rowsByText.set(text, list);
  }
  for (const entry of htmlEntries) {
    if (filled.has(entry.key)) continue;
    const candidates = (rowsByText.get(matchText(entry.text)) ?? []).filter(
      (row) => !claims.has(row.id),
    );
    if (candidates.length === 0) continue;
    const best = candidates.reduce((closest, row) =>
      slotDistance(row.key, entry.key) < slotDistance(closest.key, entry.key) ? row : closest,
    );
    claim(best, entry.key);
  }

  pairEditedSentences(rows, htmlEntries, claims, filled, claim);

  const renames: HtmlKeyRename[] = [];
  for (const row of rows) {
    const to = claims.get(row.id);
    if (to !== undefined && to !== row.key) renames.push({ id: row.id, from: row.key, to });
  }
  if (renames.length === 0) return [];

  const targets = new Set(renames.map((rename) => rename.to));
  for (const row of rows) {
    if (!claims.has(row.id) && targets.has(row.key)) {
      renames.push({ id: row.id, from: row.key, to: displacedHtmlKey(row) });
    }
  }
  return renames;
}

/** Step 3 of {@link planHtmlKeyRenames}: pairs what is left between matched sentences. */
function pairEditedSentences(
  rows: readonly StoredHtmlKey[],
  entries: readonly IncomingHtmlEntry[],
  claims: ReadonlyMap<string, string>,
  filled: ReadonlySet<string>,
  claim: (row: StoredHtmlKey, key: string) => void,
) {
  type OldSlot = { row: StoredHtmlKey; occurrence: number };
  type NewSlot = { key: string; occurrence: number };
  const oldByPath = groupBySlotPath(
    rows,
    (row) => row.key,
    (row, occurrence) => ({ row, occurrence }),
  );
  const newByPath = groupBySlotPath(
    entries,
    (entry) => entry.key,
    (entry, occurrence) => ({
      key: entry.key,
      occurrence,
    }),
  );

  for (const [path, olds] of oldByPath) {
    const news = newByPath.get(path);
    if (!news) continue;
    const newOccurrence = new Map(news.map((item) => [item.key, item.occurrence]));
    // Matched pairs on this path, in page order, kept only while both sides move forward.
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
  keyOf: (item: T) => string,
  slot: (item: T, occurrence: number) => S,
): Map<string, S[]> {
  const out = new Map<string, S[]>();
  for (const item of items) {
    const { path, occurrence } = slotOf(keyOf(item));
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

/**
 * Renames a native HTML file's key rows so each follows its sentence (see
 * {@link planHtmlKeyRenames}). Run it inside ingest reconciliation before the new keys are
 * upserted, while the rows still hold the text they were translated from. Returns the renames.
 */
export async function renameHtmlKeysToFollowSentences(
  tx: DatabaseTransaction,
  input: {
    organizationId: string;
    projectId: string;
    repositorySourceFileId: string;
    entries: readonly IncomingHtmlEntry[];
    sourceHtml: string;
  },
): Promise<HtmlKeyRename[]> {
  const stored = await tx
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
  const renames = planHtmlKeyRenames(stored, input.entries);
  // Translations stored under split keys (CLI 1.13.4–1.15.x) are moved onto sentence keys by
  // their own carry, which needs every piece where it was.
  if (renames.length === 0 || storesSplitKeys(input.sourceHtml, stored)) return [];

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
  return renames;
}

/** Whether any stored key is one only the split layout of `sourceHtml` has (`html.p.b`). */
function storesSplitKeys(sourceHtml: string, stored: readonly StoredHtmlKey[]): boolean {
  const sentenceKeys = new Set(
    extractHtmlIngestEntriesInOrder(sourceHtml, { sentences: true }).map((entry) => entry.key),
  );
  const splitOnly = new Set(
    extractHtmlIngestEntriesInOrder(sourceHtml, { sentences: false })
      .map((entry) => entry.key)
      .filter((key) => !sentenceKeys.has(key)),
  );
  return stored.some((row) => splitOnly.has(row.key));
}

const RENAME_BATCH_SIZE = 500;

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
 * Strings read before layout was split off kept it, and so did their translations
 * (`\n  Cher trader,\n`, preheader `&nbsp;&zwnj;` padding). Once the source string is trimmed,
 * trims its translations the same way and keeps their status, so approved stays approved. Run it
 * after the upsert. Returns the number of translations trimmed.
 */
export async function trimHtmlTranslationLayoutSpace(
  tx: DatabaseTransaction,
  input: { organizationId: string; projectId: string; repositorySourceFileId: string },
): Promise<number> {
  const rows = await tx
    .select({
      translationKeyId: schema.projectTranslations.translationKeyId,
      targetLocale: schema.projectTranslations.targetLocale,
      text: schema.projectTranslations.text,
      sourceText: schema.projectTranslationKeys.sourceText,
    })
    .from(schema.projectTranslations)
    .innerJoin(
      schema.projectTranslationKeys,
      eq(schema.projectTranslationKeys.id, schema.projectTranslations.translationKeyId),
    )
    .where(
      and(
        eq(schema.projectTranslationKeys.organizationId, input.organizationId),
        eq(schema.projectTranslationKeys.projectId, input.projectId),
        eq(schema.projectTranslationKeys.repositorySourceFileId, input.repositorySourceFileId),
        sql`${schema.projectTranslationKeys.key} like 'html.%'`,
        // Cheap prefilter; the layout check below is exact.
        sql`${schema.projectTranslations.text} ~ '^(\\s|&)|(\\s|;)$'`,
      ),
    );
  const trims = rows
    .filter((row) => trimHtmlLayoutSpace(row.sourceText) === row.sourceText)
    .map((row) => ({ ...row, trimmed: trimHtmlLayoutSpace(row.text) }))
    .filter((row) => row.trimmed !== row.text);
  if (trims.length === 0) return 0;

  await writeProjectTranslations(
    tx,
    {
      organizationId: input.organizationId,
      translationKeyIds: trims.map((row) => row.translationKeyId),
      targetLocales: trims.map((row) => row.targetLocale),
    },
    async (writeTx, before) => {
      const saved: ProjectTranslationRevisionSource[] = [];
      for (let start = 0; start < trims.length; start += RENAME_BATCH_SIZE) {
        const batch = trims.slice(start, start + RENAME_BATCH_SIZE);
        const result = await writeTx.execute<ProjectTranslationRevisionSource>(sql`
          update ${schema.projectTranslations} as t
          set text = v.trimmed, updated_at = now()
          from (values ${sql.join(
            batch.map(
              (row) =>
                sql`(${row.translationKeyId}::uuid, ${row.targetLocale}, ${row.text}, ${row.trimmed})`,
            ),
            sql`, `,
          )}) as v(translation_key_id, target_locale, text, trimmed)
          where t.organization_id = ${input.organizationId}
            and t.translation_key_id = v.translation_key_id
            and t.target_locale = v.target_locale
            and t.text = v.text
          returning t.id, t.organization_id as "organizationId", t.project_id as "projectId",
            t.translation_key_id as "translationKeyId", t.target_locale as "targetLocale",
            t.text, t.status, t.provenance, t.origin, t.source_job_id as "sourceJobId"
        `);
        saved.push(...result.rows);
      }
      await recordProjectTranslationRevisions(writeTx, { before, saved });
    },
  );
  return trims.length;
}
