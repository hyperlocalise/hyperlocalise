"use client";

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
import { filterNameMessages } from "./filter-names.messages";

import type { ContentEditorQueueFilter, ContentEditorQueueSort } from "./queue-filter";

type QueuePanelMessage = (typeof filterNameMessages)[keyof typeof filterNameMessages];

export const queueFilterMessageByValue: Record<ContentEditorQueueFilter, QueuePanelMessage> = {
  all: filterNameMessages.filterAll,
  untranslated: filterNameMessages.filterUntranslated,
  needs_review: filterNameMessages.filterNeedsReview,
  reviewed: filterNameMessages.filterReviewed,
  unsaved: filterNameMessages.filterUnsaved,
  qa_issues: filterNameMessages.filterQaIssues,
  machine_translated: filterNameMessages.filterMachineTranslated,
  origin: filterNameMessages.filterOrigin,
  translated_by: filterNameMessages.filterTranslatedBy,
  with_comments: filterNameMessages.filterWithComments,
  source_review: filterNameMessages.filterSourceReview,
  source_changed: filterNameMessages.filterSourceChanged,
  changed_since_sync: filterNameMessages.filterChangedSinceSync,
  has_issues: filterNameMessages.filterHasIssues,
  skipped: filterNameMessages.filterSkipped,
  hidden: filterNameMessages.filterHidden,
  not_hidden: filterNameMessages.filterNotHidden,
};

export const queueSortMessageByValue: Record<ContentEditorQueueSort, QueuePanelMessage> = {
  file_order: filterNameMessages.sortFileOrder,
  file_order_desc: filterNameMessages.sortFileOrderDesc,
  untranslated_first: filterNameMessages.sortUntranslatedFirst,
  key_asc: filterNameMessages.sortKeyAsc,
  key_desc: filterNameMessages.sortKeyDesc,
  source_length_asc: filterNameMessages.sortSourceLengthAsc,
  source_length_desc: filterNameMessages.sortSourceLengthDesc,
  source_text_asc: filterNameMessages.sortSourceTextAsc,
  source_text_desc: filterNameMessages.sortSourceTextDesc,
  target_text_asc: filterNameMessages.sortTargetTextAsc,
  target_text_desc: filterNameMessages.sortTargetTextDesc,
  target_length_asc: filterNameMessages.sortTargetLengthAsc,
  target_length_desc: filterNameMessages.sortTargetLengthDesc,
  inline_tags_desc: filterNameMessages.sortInlineTagsDesc,
  inline_tags_asc: filterNameMessages.sortInlineTagsAsc,
  updated_desc: filterNameMessages.sortUpdatedDesc,
  updated_asc: filterNameMessages.sortUpdatedAsc,
  created_desc: filterNameMessages.sortCreatedDesc,
  created_asc: filterNameMessages.sortCreatedAsc,
  qa_issues_desc: filterNameMessages.sortQaIssuesDesc,
};
