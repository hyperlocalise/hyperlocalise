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
/** A split or join of the content editor's segments (go-svc `editor-cat-segment-edit.go`). */
export interface CatSegmentEditBody {
  sourcePath: string;
  externalStringId: string;
  /** Optional and ignored by go-svc; kept for backwards compatibility. */
  confirmDiscard?: boolean;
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
  /** Segments absorbed and deleted by the edit (empty on split, the next segment on join). */
  removedExternalStringIds: string[];
}
