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
  projectTranslationRevisionColumns,
  recordProjectTranslationRevisions,
  writeProjectTranslations,
} from "@/lib/projects/translations/project-translation-revisions";
import type { TranslationOrigin } from "@/lib/projects/translations/translation-origin-rule";

import {
  extractHtmlIngestEntriesInOrder,
  htmlSplitPiecesBySentenceKey,
  remapHtmlEntriesToSentenceKeys,
} from "./html-ingest-entries";
import type { SyncChangeActor } from "@/lib/sync/sync-changes";

type TranslationStatus = (typeof schema.projectTranslations.$inferSelect)["status"];

export type StoredHtmlTranslation = {
  key: string;
  targetLocale: string;
  text: string;
  status: TranslationStatus;
  origin: TranslationOrigin;
};

export type HtmlSentenceCarry = {
  key: string;
  targetLocale: string;
  text: string;
  status: TranslationStatus;
  origin: TranslationOrigin;
};

/**
 * Plans the translations to write when a file whose translations are stored under split keys
 * (CLI 1.13.4–1.15.x: `html.p`, `html.p.strong`, `html.p.2`) is ingested with sentence keys.
 * A sentence is carried only when every piece has a translation and none was rejected. The
 * result goes to review: nobody has read the pieces as one sentence. A locale whose
 * translations already fit sentence keys is left alone.
 */
export function planHtmlSentenceKeyCarry(
  sourceHtml: string,
  stored: readonly StoredHtmlTranslation[],
): HtmlSentenceCarry[] {
  const byLocale = new Map<string, Map<string, StoredHtmlTranslation>>();
  for (const row of stored) {
    if (!row.text.trim()) continue;
    const rows = byLocale.get(row.targetLocale) ?? new Map<string, StoredHtmlTranslation>();
    rows.set(row.key, row);
    byLocale.set(row.targetLocale, rows);
  }
  if (byLocale.size === 0) return [];

  const sentenceKeys = new Set(
    extractHtmlIngestEntriesInOrder(sourceHtml, { sentences: true }).map((entry) => entry.key),
  );
  const pieces = htmlSplitPiecesBySentenceKey(sourceHtml);
  const out: HtmlSentenceCarry[] = [];
  for (const [targetLocale, rows] of byLocale) {
    const entries = Object.fromEntries([...rows].map(([key, row]) => [key, row.text]));
    const remapped = remapHtmlEntriesToSentenceKeys(sourceHtml, entries);
    if (remapped === entries) continue;
    for (const [key, text] of Object.entries(remapped)) {
      const pieceRows = (pieces.get(key) ?? []).map((pieceKey) => rows.get(pieceKey));
      if (!sentenceKeys.has(key) || pieceRows.length === 0 || rows.get(key)?.text === text) {
        continue;
      }
      if (pieceRows.some((row) => !row || row.status === "rejected")) continue;
      const present = pieceRows.filter((row): row is StoredHtmlTranslation => row !== undefined);
      const origins = new Set(present.map((row) => row.origin));
      out.push({
        key,
        targetLocale,
        text,
        status: present.some((row) => row.status === "draft") ? "draft" : "needs_review",
        origin: origins.size === 1 ? [...origins][0]! : "unknown",
      });
    }
  }
  return out;
}

/**
 * Carries a native HTML file's split-key translations onto its sentence keys. Run it inside
 * ingest reconciliation after the new keys are upserted and before missing keys are deleted,
 * so the split rows are still there to read. Returns the number of translations written.
 */
export async function carryHtmlSplitTranslationsToSentenceKeys(
  tx: DatabaseTransaction,
  input: {
    organizationId: string;
    projectId: string;
    repositorySourceFileId: string;
    sourceHtml: string;
    /** The ingest's actor; see `writeProjectTranslations`. */
    actor: SyncChangeActor;
  },
): Promise<number> {
  const keys = await tx
    .select({ id: schema.projectTranslationKeys.id, key: schema.projectTranslationKeys.key })
    .from(schema.projectTranslationKeys)
    .where(
      and(
        eq(schema.projectTranslationKeys.organizationId, input.organizationId),
        eq(schema.projectTranslationKeys.projectId, input.projectId),
        eq(schema.projectTranslationKeys.repositorySourceFileId, input.repositorySourceFileId),
      ),
    );
  if (keys.length === 0) return 0;
  const keyById = new Map(keys.map((row) => [row.id, row.key]));
  const idByKey = new Map(keys.map((row) => [row.key, row.id]));

  const translations = await tx
    .select({
      translationKeyId: schema.projectTranslations.translationKeyId,
      targetLocale: schema.projectTranslations.targetLocale,
      text: schema.projectTranslations.text,
      status: schema.projectTranslations.status,
      origin: schema.projectTranslations.origin,
    })
    .from(schema.projectTranslations)
    .where(
      and(
        eq(schema.projectTranslations.organizationId, input.organizationId),
        inArray(schema.projectTranslations.translationKeyId, [...keyById.keys()]),
      ),
    );
  const plan = planHtmlSentenceKeyCarry(
    input.sourceHtml,
    translations.map((row) => ({ ...row, key: keyById.get(row.translationKeyId) ?? "" })),
  ).filter((carry) => idByKey.has(carry.key));
  if (plan.length === 0) return 0;

  const values = plan.map((carry) => ({
    organizationId: input.organizationId,
    projectId: input.projectId,
    translationKeyId: idByKey.get(carry.key)!,
    targetLocale: carry.targetLocale,
    text: carry.text,
    status: carry.status,
    provenance: "import" as const,
    origin: carry.origin,
    sourceJobId: null,
  }));
  await writeProjectTranslations(
    tx,
    {
      organizationId: input.organizationId,
      translationKeyIds: values.map((value) => value.translationKeyId),
      targetLocales: values.map((value) => value.targetLocale),
      actor: input.actor,
    },
    async (writeTx, before) => {
      const saved = await writeTx
        .insert(schema.projectTranslations)
        .values(values)
        .onConflictDoUpdate({
          target: [
            schema.projectTranslations.translationKeyId,
            schema.projectTranslations.targetLocale,
          ],
          set: {
            text: sql`excluded.text`,
            status: sql`excluded.status`,
            provenance: sql`excluded.provenance`,
            origin: sql`excluded.origin`,
            sourceJobId: sql`excluded.source_job_id`,
            reviewedAt: sql`NULL`,
            reviewedByUserId: sql`NULL`,
            updatedAt: sql`now()`,
          },
        })
        .returning(projectTranslationRevisionColumns);
      await recordProjectTranslationRevisions(writeTx, { before, saved });
    },
  );
  return values.length;
}
