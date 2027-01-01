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
  MarkdownMentions,
  ParsedMarkdownMention,
} from "@/packages/documents/editing-markdown/mention-links";

export type JobComment = {
  id: string;
  /** The first comment of the thread, and null for that one. */
  parentId: string | null;
  body: string;
  /** Null once their account is gone. `name` is null for someone a vendor may not read an address of. */
  author: { userId: string; name: string | null; avatarUrl: string | null } | null;
  mentionedUserIds: readonly string[];
  createdAt: string;
  editedAt: string | null;
  canEdit: boolean;
  canDelete: boolean;
};

export type JobCommentText = { body: string; mentionedUserIds: string[] };

/** Who writes the comments, and what the app does with what they write. */
export type JobCommentActions = {
  writer: { id?: string; name?: string; avatarUrl: string | null };
  searchMentions: MarkdownMentions["search"];
  /** Left out for someone who can't open a person's page. */
  onOpenMention?: (mention: ParsedMarkdownMention) => void;
  onCreate: (comment: JobCommentText & { parentId: string | null }) => Promise<void>;
  onEdit: (comment: JobCommentText & { commentId: string }) => Promise<void>;
  /** Call `onDeleted` before the list changes, so that the comment can say it is gone. */
  onDelete: (commentId: string, onDeleted: () => void) => Promise<void>;
};

export type JobCommentThread = { root: JobComment; replies: JobComment[] };

/** The comments as threads, in the order they were written. */
export function groupJobComments(comments: readonly JobComment[]): JobCommentThread[] {
  const threads = new Map<string, JobCommentThread>();
  for (const comment of comments) {
    const thread = comment.parentId ? threads.get(comment.parentId) : undefined;
    if (thread) thread.replies.push(comment);
    else threads.set(comment.id, { root: comment, replies: [] });
  }
  return [...threads.values()];
}
