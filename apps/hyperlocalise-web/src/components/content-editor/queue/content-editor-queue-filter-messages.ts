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
import { contentEditorQueuePanelMessages } from "@/components/content-editor/shared/content-editor.messages";

import type {
  ContentEditorQueueFilter,
  ContentEditorQueueSort,
} from "./content-editor-queue-filter";

type QueuePanelMessage =
  (typeof contentEditorQueuePanelMessages)[keyof typeof contentEditorQueuePanelMessages];

export const queueFilterMessageByValue: Record<ContentEditorQueueFilter, QueuePanelMessage> = {
  all: contentEditorQueuePanelMessages.filterAll,
  untranslated: contentEditorQueuePanelMessages.filterUntranslated,
  needs_review: contentEditorQueuePanelMessages.filterNeedsReview,
  reviewed: contentEditorQueuePanelMessages.filterReviewed,
  unsaved: contentEditorQueuePanelMessages.filterUnsaved,
  qa_issues: contentEditorQueuePanelMessages.filterQaIssues,
  machine_translated: contentEditorQueuePanelMessages.filterMachineTranslated,
  origin: contentEditorQueuePanelMessages.filterOrigin,
  translated_by: contentEditorQueuePanelMessages.filterTranslatedBy,
  with_comments: contentEditorQueuePanelMessages.filterWithComments,
  source_review: contentEditorQueuePanelMessages.filterSourceReview,
  source_changed: contentEditorQueuePanelMessages.filterSourceChanged,
  changed_since_sync: contentEditorQueuePanelMessages.filterChangedSinceSync,
  has_issues: contentEditorQueuePanelMessages.filterHasIssues,
  skipped: contentEditorQueuePanelMessages.filterSkipped,
  hidden: contentEditorQueuePanelMessages.filterHidden,
  not_hidden: contentEditorQueuePanelMessages.filterNotHidden,
};

export const queueSortMessageByValue: Record<ContentEditorQueueSort, QueuePanelMessage> = {
  file_order: contentEditorQueuePanelMessages.sortFileOrder,
  file_order_desc: contentEditorQueuePanelMessages.sortFileOrderDesc,
  untranslated_first: contentEditorQueuePanelMessages.sortUntranslatedFirst,
  key_asc: contentEditorQueuePanelMessages.sortKeyAsc,
  key_desc: contentEditorQueuePanelMessages.sortKeyDesc,
  source_length_asc: contentEditorQueuePanelMessages.sortSourceLengthAsc,
  source_length_desc: contentEditorQueuePanelMessages.sortSourceLengthDesc,
  updated_desc: contentEditorQueuePanelMessages.sortUpdatedDesc,
  updated_asc: contentEditorQueuePanelMessages.sortUpdatedAsc,
  created_desc: contentEditorQueuePanelMessages.sortCreatedDesc,
  created_asc: contentEditorQueuePanelMessages.sortCreatedAsc,
  qa_issues_desc: contentEditorQueuePanelMessages.sortQaIssuesDesc,
};
