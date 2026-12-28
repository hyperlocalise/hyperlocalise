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
/** Why an undo left a translation alone: it changed since, is locked, or its source text waits for approval. */
export type SkippedStringReason = "changed" | "locked" | "source_review";

export type SkippedString = {
  externalStringId: string;
  key: string;
  sourceText: string;
  targetLocale: string;
  reason: SkippedStringReason;
};
