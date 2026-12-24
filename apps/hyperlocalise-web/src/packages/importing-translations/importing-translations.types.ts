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
/** What the import does with approval: changed rows, every row, or no row. */
export type TranslationImportStatus = "approve_changed" | "approved" | "needs_review";

/** What an import may replace or let through. Both are off unless the person turns them on. */
export type TranslationImportProtections = {
  /** Import rows whose text equals the source text. */
  allowEqualToSource: boolean;
  /** Replace translations that are already approved. */
  overwriteApproved: boolean;
};
