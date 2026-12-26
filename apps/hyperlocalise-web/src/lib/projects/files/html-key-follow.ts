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
import { and, eq, sql } from "drizzle-orm";

import { schema, type DatabaseTransaction } from "@/lib/database/client";
import {
  recordProjectTranslationRevisions,
  writeProjectTranslations,
  type ProjectTranslationRevisionSource,
} from "@/lib/projects/translations/project-translation-revisions";

import {
  applyDocumentKeyRenames,
  displacedDocumentKey,
  dottedSlotOf,
  planDocumentKeyRenames,
  readStoredDocumentKeys,
  whitespaceInsensitiveText,
  type DocumentKeyLayout,
  type DocumentKeyRename,
  type IncomingDocumentEntry,
  type StoredDocumentKey,
} from "./document-key-follow";
import { extractHtmlIngestEntriesInOrder, trimHtmlLayoutSpace } from "./html-ingest-entries";
import type { SyncChangeActor } from "@/lib/sync/sync-changes";

/**
 * A native HTML string's key is its place in the page (`html.body.p`, `html.body.p.2`, …), so a
 * sentence added or removed above another moves that sentence to a new key. On re-import the
 * stored key rows are renamed to follow their sentence, so translations, history and comments
 * stay with the text they translate instead of the position.
 */

export type StoredHtmlKey = StoredDocumentKey;
export type IncomingHtmlEntry = IncomingDocumentEntry;
export type HtmlKeyRename = DocumentKeyRename;

// oxlint-disable-next-line no-control-regex
const PLACEHOLDER_TOKEN = /\x1eHLHTPH_[0-9A-F]{12}_(\d+)\x1f/g;

/**
 * Native HTML keys (`html.body.p`, `html.body.p.2`). Text reads with layout and whitespace runs
 * ignored, and inline tags by position only, so a link whose URL changed (tracking parameters)
 * still matches its sentence.
 */
const HTML_KEY_LAYOUT: DocumentKeyLayout = {
  owns: (key) => key.startsWith("html."),
  slotOf: dottedSlotOf,
  matchText: (text) => whitespaceInsensitiveText(text.replace(PLACEHOLDER_TOKEN, "\x1e$1\x1f")),
};

/** The key a row takes when its slot goes to another sentence and its own sentence is gone. */
export const displacedHtmlKey = displacedDocumentKey;

/** {@link planDocumentKeyRenames} for native HTML keys. */
export function planHtmlKeyRenames(
  stored: readonly StoredHtmlKey[],
  entries: readonly IncomingHtmlEntry[],
): HtmlKeyRename[] {
  return planDocumentKeyRenames(stored, entries, HTML_KEY_LAYOUT);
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
  const stored = await readStoredDocumentKeys(tx, input);
  const renames = planHtmlKeyRenames(stored, input.entries);
  // Translations stored under split keys (CLI 1.13.4–1.15.x) are moved onto sentence keys by
  // their own carry, which needs every piece where it was.
  if (renames.length === 0 || storesSplitKeys(input.sourceHtml, stored)) return [];
  await applyDocumentKeyRenames(tx, renames);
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

const TRIM_BATCH_SIZE = 500;

/**
 * Strings read before layout was split off kept it, and so did their translations
 * (`\n  Cher trader,\n`, preheader `&nbsp;&zwnj;` padding). Once the source string is trimmed,
 * trims its translations the same way and keeps their status, so approved stays approved. Run it
 * after the upsert. Returns the number of translations trimmed.
 */
export async function trimHtmlTranslationLayoutSpace(
  tx: DatabaseTransaction,
  input: {
    organizationId: string;
    projectId: string;
    repositorySourceFileId: string;
    /** The ingest's actor; see `writeProjectTranslations`. */
    actor: SyncChangeActor;
  },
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
      actor: input.actor,
    },
    async (writeTx, before) => {
      const saved: ProjectTranslationRevisionSource[] = [];
      for (let start = 0; start < trims.length; start += TRIM_BATCH_SIZE) {
        const batch = trims.slice(start, start + TRIM_BATCH_SIZE);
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
