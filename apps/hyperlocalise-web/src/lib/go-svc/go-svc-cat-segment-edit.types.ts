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
import { GoSvcClientError } from "./go-svc-request";

/** A split or join of the content editor's segments (go-svc `editor-cat-segment-edit.go`). */
export interface CatSegmentEditBody {
  sourcePath: string;
  externalStringId: string;
  /** Deletes the replaced segments' translations, comments and history. */
  confirmDiscard: boolean;
}

export interface CatSegmentSplitBody extends CatSegmentEditBody {
  /** Where to split, in UTF-16 code units of the segment's source text (a cursor offset). */
  offset: number;
}

/** A segment the edit made, in reading order. */
export interface CatEditedSegment {
  externalStringId: string;
  key: string;
  sourceText: string;
}

export interface CatSegmentEditResponse {
  segments: CatEditedSegment[];
  /** The segments the edit replaced, which no longer exist. */
  removedExternalStringIds: string[];
}

/** What a split or join would delete, sent back until the caller confirms. */
export interface CatSegmentEditDiscards {
  translatedLocales: string[];
  commentCount: number;
}

/**
 * What a refused split or join would have deleted, when go-svc refused it only for that
 * (`segment_edit_discards_work`). Null for any other error.
 */
export function catSegmentEditDiscards(error: unknown): CatSegmentEditDiscards | null {
  if (!(error instanceof GoSvcClientError) || error.code !== "segment_edit_discards_work") {
    return null;
  }
  const details = error.details as Partial<CatSegmentEditDiscards> | null | undefined;
  return {
    translatedLocales: Array.isArray(details?.translatedLocales)
      ? details.translatedLocales.filter((locale): locale is string => typeof locale === "string")
      : [],
    commentCount: typeof details?.commentCount === "number" ? details.commentCount : 0,
  };
}
