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
import type {
  ContentEditorQueueRow,
  ContentEditorRowMutation,
} from "./content-editor-row-mutation";

/** The parts of a queue row the live feed carries, as the feed has them now. */
export type ContentEditorLiveRow = {
  sourceText: string;
  context: string;
  /** 0 when the string has no limit. */
  maxLength: number;
  tags: readonly string[];
  designUrl: string;
  isHidden: boolean;
  isLocked: boolean;
  /** The source text waits for approval before the string can be translated. */
  sourceReviewPending: boolean;
};

/** The changes that bring a queue row in line with the feed. None when it already is. */
export function liveRowMutations(
  row: ContentEditorQueueRow,
  live: ContentEditorLiveRow,
): ContentEditorRowMutation[] {
  const segmentIds = [row.externalStringId];
  const mutations: ContentEditorRowMutation[] = [];
  if (row.sourceText !== live.sourceText) {
    mutations.push({ kind: "set_source_text", segmentIds, sourceText: live.sourceText });
  }
  if ((row.context ?? "") !== live.context) {
    mutations.push({ kind: "set_context", segmentIds, context: live.context || null });
  }
  if ((row.maxLength ?? 0) !== Math.max(0, live.maxLength)) {
    mutations.push({ kind: "set_max_length", segmentIds, maxLength: live.maxLength });
  }
  const tags = row.tags ?? [];
  const addTags = live.tags.filter((tag) => !tags.includes(tag));
  const removeTags = tags.filter((tag) => !live.tags.includes(tag));
  if (addTags.length > 0 || removeTags.length > 0) {
    mutations.push({ kind: "set_tags", segmentIds, addTags, removeTags });
  }
  if ((row.designUrl ?? "") !== live.designUrl) {
    mutations.push({ kind: "set_design_url", segmentIds, designUrl: live.designUrl || null });
  }
  if (Boolean(row.isHidden) !== live.isHidden) {
    mutations.push({ kind: "set_hidden", segmentIds, isHidden: live.isHidden });
  }
  if (Boolean(row.isLocked) !== live.isLocked) {
    mutations.push({ kind: "set_locked", segmentIds, isLocked: live.isLocked });
  }
  if (Boolean(row.sourceReviewPending) !== live.sourceReviewPending) {
    mutations.push({ kind: "set_source_review", segmentIds, isPending: live.sourceReviewPending });
  }
  return mutations;
}
