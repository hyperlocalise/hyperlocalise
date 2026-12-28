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
/** What the dialog that edits a memory's name, description and languages needs. */
export type MemoryDetails = {
  id: string;
  name: string;
  description: string;
  /** The languages its entries are translated from. Empty while it has no entries. */
  sourceLocales: readonly string[];
  /** The languages chosen for it. The source is fixed once it has entries. */
  sourceLocale: string | null;
  targetLocales: string[];
};

/** Only the details that changed. */
export type MemoryDetailsChanges = {
  name?: string;
  description?: string;
  sourceLocale?: string;
  targetLocales?: string[];
};

/** What the dialog that confirms a deletion needs. */
export type MemoryToDelete = { id: string; name: string; entryCount: number };

export const MEMORY_NAME_MAX_LENGTH = 200;
/** Enough to say what a memory is for. A longer one from before this limit stays until it changes. */
export const MEMORY_DESCRIPTION_MAX_LENGTH = 280;
