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
import { and, asc, eq } from "drizzle-orm";

import { db, schema } from "@/lib/database/client";

/** The text read earlier from this file or from a copy of it in the workspace, or null. */
export async function loadScannedPdfText(input: {
  organizationId: string;
  storedFileId: string;
}): Promise<string[][] | null> {
  const { scannedPdfTexts, storedFiles } = schema;
  const [saved] = await db
    .select({ pages: scannedPdfTexts.pages })
    .from(scannedPdfTexts)
    .innerJoin(
      storedFiles,
      and(
        eq(storedFiles.organizationId, scannedPdfTexts.organizationId),
        eq(storedFiles.sha256, scannedPdfTexts.sha256),
      ),
    )
    .where(
      and(
        eq(storedFiles.id, input.storedFileId),
        eq(storedFiles.organizationId, input.organizationId),
      ),
    )
    // go-svc picks the same row, so a download has the strings the project has.
    .orderBy(asc(scannedPdfTexts.createdAt), asc(scannedPdfTexts.storedFileId))
    .limit(1);
  return saved?.pages ?? null;
}

/** Saves the text read from a scan and returns what every reader of the file uses from now on. */
export async function saveScannedPdfText(input: {
  organizationId: string;
  storedFileId: string;
  pages: string[][];
}): Promise<string[][]> {
  const { scannedPdfTexts, storedFiles } = schema;
  const [file] = await db
    .select({ sha256: storedFiles.sha256 })
    .from(storedFiles)
    .where(
      and(
        eq(storedFiles.id, input.storedFileId),
        eq(storedFiles.organizationId, input.organizationId),
      ),
    )
    .limit(1);
  if (!file) {
    throw new Error(`stored file ${input.storedFileId} not found`);
  }
  await db
    .insert(scannedPdfTexts)
    .values({ ...input, sha256: file.sha256 })
    .onConflictDoNothing();
  // Two runs can read the same scan at once: both go on with the text that was saved first.
  return (await loadScannedPdfText(input)) ?? input.pages;
}
