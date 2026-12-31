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
import { z } from "zod";

/** The quick filters of the string list that the server knows. */
export const projectFileCatQueueFilterSchema = z.enum([
  "all",
  "untranslated",
  "needs_review",
  "reviewed",
  "has_issues",
  "hidden",
  "not_hidden",
  "qa_issues",
  "machine_translated",
  "origin",
  "translated_by",
  "with_comments",
  "source_changed",
  "changed_since_sync",
  "source_review",
]);

/** The orders of the string list. */
export const projectFileCatQueueSortSchema = z.enum([
  "file_order",
  "file_order_desc",
  "untranslated_first",
  "key_asc",
  "key_desc",
  "source_length_asc",
  "source_length_desc",
  "source_text_asc",
  "source_text_desc",
  "target_text_asc",
  "target_text_desc",
  "target_length_asc",
  "target_length_desc",
  "inline_tags_desc",
  "inline_tags_asc",
  "updated_desc",
  "updated_asc",
  "created_desc",
  "created_asc",
  "qa_issues_desc",
]);

export type ProjectFileContentEditorQueueFilter = z.infer<typeof projectFileCatQueueFilterSchema>;
export type ProjectFileContentEditorQueueSort = z.infer<typeof projectFileCatQueueSortSchema>;
