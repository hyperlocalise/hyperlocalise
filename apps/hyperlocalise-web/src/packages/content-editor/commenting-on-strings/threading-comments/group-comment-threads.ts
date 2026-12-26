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

import type { ContentEditorSegmentComment } from "@/packages/strings/describing-strings/string-types";

export type CommentThread = {
  root: ContentEditorSegmentComment;
  replies: ContentEditorSegmentComment[];
};

/** Root comments in order, each with its replies. A reply whose root is missing stands alone. */
export function groupCommentThreads(comments: ContentEditorSegmentComment[]): CommentThread[] {
  const ids = new Set(comments.map((comment) => comment.id));
  const repliesByParent = new Map<string, ContentEditorSegmentComment[]>();
  const threads: CommentThread[] = [];
  for (const comment of comments) {
    if (comment.parentId && ids.has(comment.parentId)) {
      const replies = repliesByParent.get(comment.parentId) ?? [];
      replies.push(comment);
      repliesByParent.set(comment.parentId, replies);
    } else {
      threads.push({ root: comment, replies: [] });
    }
  }
  for (const thread of threads) {
    thread.replies = repliesByParent.get(thread.root.id) ?? [];
  }
  return threads;
}
