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

import { and, eq, isNull, type AnyColumn, type SQL } from "drizzle-orm";

import { db, schema } from "@/lib/database/client";
import { sha256Hex } from "@/lib/file-storage/records";

/**
 * The stored file a save of a whole file started from: `null` when the editor showed none. Leave
 * it out to replace whatever is stored, as older clients and jobs do.
 */
export type FileVariantBase = string | null | undefined;

export type StaleFileVariantError = {
  code: "stale_base";
  /** The file that is stored now. */
  currentStoredFileId: string | null;
};

/** Matches the row only while it still holds the file the save was checked against. */
export function fileVariantStillAt(column: AnyColumn, base: FileVariantBase): SQL | undefined {
  if (base === undefined) return undefined;
  return base === null ? isNull(column) : eq(column, base);
}

/** Whether someone else saved another file since this save's base. The same bytes do not count. */
export async function isFileVariantStale(input: {
  organizationId: string;
  base: FileVariantBase;
  currentStoredFileId: string | null;
  content: Buffer;
}): Promise<boolean> {
  if (input.base === undefined || input.base === input.currentStoredFileId) return false;
  if (input.currentStoredFileId === null) return true;
  const [current] = await db
    .select({ sha256: schema.storedFiles.sha256 })
    .from(schema.storedFiles)
    .where(
      and(
        eq(schema.storedFiles.id, input.currentStoredFileId),
        eq(schema.storedFiles.organizationId, input.organizationId),
      ),
    )
    .limit(1);
  return current?.sha256 !== (await sha256Hex(input.content));
}
