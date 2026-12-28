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
import { and, desc, eq, exists, isNull, or, sql } from "drizzle-orm";

import { db, schema } from "@/lib/database/client";
import type { GuidelineDocument } from "@/lib/go-svc/go-svc-guidelines-api";

const documents = schema.guidelineDocuments;
const assignments = schema.guidelineDocumentProjects;

const documentColumns = {
  id: documents.id,
  projectId: documents.projectId,
  locale: documents.locale,
  locales: documents.locales,
  isGlobal: documents.isGlobal,
  title: documents.title,
  filename: documents.filename,
  contentType: documents.contentType,
  byteSize: documents.byteSize,
  characterCount: sql<number>`char_length(${documents.content})`.mapWith(Number),
  truncated: documents.truncated,
  revisionId: documents.revisionId,
  version: documents.version,
  mandatory: documents.mandatory,
  status: sql<GuidelineDocument["status"]>`${documents.status}`,
  errorCode: documents.errorCode,
  indexed: sql<boolean>`${documents.indexedRevisionId} is not distinct from ${documents.revisionId}`,
  createdAt: documents.createdAt,
  updatedAt: documents.updatedAt,
};

/** The same rule as `guidelineDocumentInProjectSQL` in go-svc: global, or assigned to the project. */
function inProject(organizationId: string, projectId: string) {
  return and(
    eq(documents.organizationId, organizationId),
    isNull(documents.projectId),
    or(
      eq(documents.isGlobal, true),
      exists(
        db
          .select({ id: assignments.id })
          .from(assignments)
          .where(
            and(
              eq(assignments.documentId, documents.id),
              eq(assignments.organizationId, organizationId),
              eq(assignments.projectId, projectId),
            ),
          ),
      ),
    ),
  );
}

function withIsoDates<T extends { createdAt: Date; updatedAt: Date }>(document: T) {
  return {
    ...document,
    createdAt: document.createdAt.toISOString(),
    updatedAt: document.updatedAt.toISOString(),
  };
}

/**
 * The guidelines in scope for one project, without their text. The caller has checked that the
 * person can open the project.
 */
export async function listProjectGuidelineDocuments(input: {
  organizationId: string;
  projectId: string;
}): Promise<GuidelineDocument[]> {
  const rows = await db
    .select(documentColumns)
    .from(documents)
    .where(inProject(input.organizationId, input.projectId))
    .orderBy(desc(documents.createdAt), desc(documents.id));
  return rows.map(withIsoDates);
}

/**
 * Whether the project has a guideline that is found by the text being translated. Guidelines that
 * always apply need no text.
 */
export async function projectSearchesGuidelines(input: {
  organizationId: string;
  projectId: string;
}): Promise<boolean> {
  const [row] = await db
    .select({ id: documents.id })
    .from(documents)
    .where(
      and(
        inProject(input.organizationId, input.projectId),
        eq(documents.status, "ready"),
        eq(documents.mandatory, false),
      ),
    )
    .limit(1);
  return row !== undefined;
}

/** One guideline with its text, or null when it does not apply to the project. */
export async function getProjectGuidelineDocument(input: {
  organizationId: string;
  projectId: string;
  documentId: string;
}): Promise<GuidelineDocument | null> {
  const [row] = await db
    .select({ ...documentColumns, content: documents.content })
    .from(documents)
    .where(
      and(inProject(input.organizationId, input.projectId), eq(documents.id, input.documentId)),
    )
    .limit(1);
  return row ? withIsoDates(row) : null;
}
