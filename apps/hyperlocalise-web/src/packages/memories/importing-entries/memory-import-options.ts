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
/** How imported entries are saved. */
export type MemoryImportOptions = {
  /** The review status new entries get. */
  reviewStatus: "pending" | "approved";
  /** What happens to an entry of the memory that has the same source as one of the file. */
  conflictMode: "add" | "overwrite";
};

// Safe defaults: a file of unknown origin is reviewed before it is used, and it never
// replaces existing entries unless the user asks.
export const DEFAULT_MEMORY_IMPORT_OPTIONS: MemoryImportOptions = {
  reviewStatus: "pending",
  conflictMode: "add",
};
