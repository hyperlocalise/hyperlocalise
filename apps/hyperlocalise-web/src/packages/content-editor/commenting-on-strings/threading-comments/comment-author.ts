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
import type { CommentAuthor } from "@/components/ui/comment";
import type { Person } from "@/components/ui/person-avatar";
import type { ContentEditorSegmentComment } from "@/packages/strings/describing-strings/string-types";

/** Who wrote a comment. The server sends no pictures, so only the person writing here has theirs. */
export function commentAuthor(
  comment: Pick<ContentEditorSegmentComment, "author" | "authorUserId">,
  writer?: Person | null,
): CommentAuthor {
  const isWriter = Boolean(writer?.userId) && comment.authorUserId === writer?.userId;
  return {
    kind: "person",
    userId: comment.authorUserId,
    name: comment.author,
    avatarUrl: isWriter ? writer?.avatarUrl : null,
  };
}
