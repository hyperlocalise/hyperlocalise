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

/**
 * Whether the person can only read the row's translation: it is locked, its source text waits for
 * review, or (for a translator) no open task of theirs covers it in this language. Lock and unlock
 * controls still go by `isLocked`.
 */
export function isContentEditorSegmentReadOnly(segment: {
  isLocked?: boolean;
  outsideTask?: boolean;
  sourceReviewPending?: boolean;
}): boolean {
  return Boolean(segment.isLocked || segment.outsideTask || segment.sourceReviewPending);
}
