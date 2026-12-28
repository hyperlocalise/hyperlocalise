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
/** Asks for the import and export history, in the address of a memory. */
export const MEMORY_HISTORY_PARAM = "history";

/** The address of a memory with its import and export history open. */
export function memoryImportHistoryHref(organizationSlug: string, memoryId: string) {
  return `/org/${organizationSlug}/translation-memories/${memoryId}?${MEMORY_HISTORY_PARAM}=1`;
}

/** The address of the report of one import or export. */
export function memoryImportReportHref(
  organizationSlug: string,
  memoryId: string,
  attemptId: string,
) {
  return `/org/${organizationSlug}/translation-memories/${memoryId}/imports/${attemptId}`;
}

export const memoryImportAttemptsQueryKey = (organizationSlug: string, memoryId: string) =>
  ["translation-memory-import-attempts", organizationSlug, memoryId] as const;
