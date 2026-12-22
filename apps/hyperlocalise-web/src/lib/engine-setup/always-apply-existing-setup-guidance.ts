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
import { and, eq, inArray, isNull, lt, or, sql } from "drizzle-orm";

import { db, schema } from "@/lib/database/client";
import { UPLOADED_GUIDELINES_CONTEXT_MAX_LENGTH } from "@/lib/knowledge-memory/uploaded-guidelines-context";

import { ENGINE_SETUP_DOCUMENT_TITLE, fitAlwaysApplied } from "./setup-guideline-document";

const documents = schema.guidelineDocuments;

/**
 * Documents changed after this are left alone. The wizard turns "Always apply" on for documents it
 * creates since then, and an admin who turns it off changes the document, so it stays off.
 */
const SETUP_GUIDANCE_CUTOFF = new Date("2026-12-23T00:00:00.000Z");

/** Enough of the text to tell that a document is over the limit. */
const contentStart = sql<string>`left(${documents.content}, ${UPLOADED_GUIDELINES_CONTEXT_MAX_LENGTH + 1})`;

const isExistingSetupGuidance = and(
  isNull(documents.projectId),
  eq(documents.title, ENGINE_SETUP_DOCUMENT_TITLE),
  eq(documents.mandatory, false),
  lt(documents.updatedAt, SETUP_GUIDANCE_CUTOFF),
);

/**
 * Turns "Always apply" on for "Setup wizard guidance" documents from before the wizard did so
 * itself (HL-1781). The guideline sweep runs it, and each document is changed once. Documents that
 * do not fit in a translation with the workspace's other always-applied ones are skipped.
 *
 * Remove this once every environment has run it.
 */
export async function alwaysApplyExistingSetupGuidance(): Promise<number> {
  const setupDocuments = await db
    .select({ id: documents.id, organizationId: documents.organizationId })
    .from(documents)
    .where(isExistingSetupGuidance);
  if (setupDocuments.length === 0) return 0;

  const rows = await db
    .select({
      id: documents.id,
      organizationId: documents.organizationId,
      title: documents.title,
      content: contentStart,
      byteSize: documents.byteSize,
    })
    .from(documents)
    .where(
      or(
        inArray(
          documents.id,
          setupDocuments.map(({ id }) => id),
        ),
        and(
          eq(documents.mandatory, true),
          inArray(
            documents.organizationId,
            setupDocuments.map(({ organizationId }) => organizationId),
          ),
        ),
      ),
    );
  // A file that is still being processed has no content yet; its byte size stands in.
  const sized = rows.map((row) => ({ ...row, length: row.content.length || row.byteSize }));
  const fitting = setupDocuments.filter(({ organizationId }) =>
    fitAlwaysApplied(sized.filter((row) => row.organizationId === organizationId)),
  );
  if (fitting.length === 0) return 0;

  // The search index does not hold this flag, so the revision stays.
  const updated = await db
    .update(documents)
    .set({ mandatory: true })
    .where(
      and(
        inArray(
          documents.id,
          fitting.map(({ id }) => id),
        ),
        isExistingSetupGuidance,
      ),
    )
    .returning({ id: documents.id });
  return updated.length;
}
