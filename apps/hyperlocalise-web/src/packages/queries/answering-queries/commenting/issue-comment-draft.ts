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
import { useCommentDraft } from "@/packages/documents/commenting/use-comment-draft";

const KEY_PREFIX = "hyperlocalise.issue-comment-draft";

/** What someone writes on a query or in answer to a comment, kept in this tab until it is sent. */
export function useIssueCommentDraft({
  userId,
  issueId,
  parentId,
}: {
  /** Who is writing, so that the next person to sign in does not see it. */
  userId: string | undefined;
  issueId: string;
  parentId: string | null;
}) {
  return useCommentDraft(
    userId ? [KEY_PREFIX, userId, issueId, parentId ?? "query"].join(":") : null,
  );
}
