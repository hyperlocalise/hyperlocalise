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
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { useHarmoniaReads } from "@/lib/harmonia/harmonia-provider";
import { sendQueryEdit, whenOnline } from "@/lib/harmonia/query-edits";
import { AGENT_MENTION_HREF } from "@/packages/documents/editing-markdown/mention-links";

import { issueFeedQueryKey } from "./use-issue-feed";

export function useIssueCommentMutations({
  organizationSlug,
  projectId,
  issueId,
}: {
  organizationSlug: string;
  projectId: string;
  issueId: string;
}) {
  const queryClient = useQueryClient();
  const { client: goSvcClient } = useGoSvcClient();
  const reads = useHarmoniaReads();
  const feedQueryKey = issueFeedQueryKey(organizationSlug, projectId, issueId);

  const invalidate = () => queryClient.invalidateQueries({ queryKey: feedQueryKey });

  const createComment = useMutation({
    // Without this a reply written offline would wait in the page, and be lost with it.
    networkMode: reads ? "always" : "online",
    mutationFn: async (input: {
      body: string;
      parentId?: string;
      mentionedUserIds?: string[];
      mentionedIssueIds?: string[];
    }) => {
      // Only REST asks the agent for an answer.
      const asksAgent = input.body.includes(`](${AGENT_MENTION_HREF})`);
      if (reads?.canEditQueries(projectId) && !asksAgent) {
        const value = {
          replyId: crypto.randomUUID(),
          queryId: issueId,
          parentId: input.parentId,
          body: input.body,
          mentionedUserIds: input.mentionedUserIds,
          mentionedQueryIds: input.mentionedIssueIds,
        };
        await sendQueryEdit(reads, projectId, { case: "addQueryReply", value }, (error) =>
          toast.error(error.message),
        );
        return;
      }
      await whenOnline();
      try {
        await goSvcClient.issueSheet.comments.create(organizationSlug, projectId, issueId, input);
      } catch (error) {
        throw new Error(goSvcErrorMessage(error, "Couldn't create the comment"), { cause: error });
      }
    },
    onSuccess: invalidate,
  });

  const updateComment = useMutation({
    mutationFn: async (input: {
      commentId: string;
      body: string;
      mentionedUserIds?: string[];
      mentionedIssueIds?: string[];
    }) => {
      try {
        return await goSvcClient.issueSheet.comments.update(
          organizationSlug,
          projectId,
          issueId,
          input.commentId,
          {
            body: input.body,
            mentionedUserIds: input.mentionedUserIds,
            mentionedIssueIds: input.mentionedIssueIds,
          },
        );
      } catch (error) {
        throw new Error(goSvcErrorMessage(error, "Couldn't update the comment"), { cause: error });
      }
    },
    onSuccess: invalidate,
  });

  const deleteComment = useMutation({
    mutationFn: async ({
      commentId,
    }: {
      commentId: string;
      /** Called once it is deleted, before the comments are fetched again. */
      onDeleted: () => void;
    }) => {
      try {
        await goSvcClient.issueSheet.comments.delete(
          organizationSlug,
          projectId,
          issueId,
          commentId,
        );
      } catch (error) {
        throw new Error(goSvcErrorMessage(error, "Couldn't delete the comment"), { cause: error });
      }
    },
    onSuccess: (_, { onDeleted }) => {
      onDeleted();
      return invalidate();
    },
  });

  const retryAgentReply = useMutation({
    mutationFn: async (commentId: string) => {
      try {
        await goSvcClient.issueSheet.comments.retryAgentReply(
          organizationSlug,
          projectId,
          issueId,
          commentId,
        );
      } catch (error) {
        throw new Error(goSvcErrorMessage(error, "Couldn't ask the agent again"), {
          cause: error,
        });
      }
    },
    // Also when refused: someone else may have asked again first.
    onSettled: invalidate,
  });

  return { createComment, updateComment, deleteComment, retryAgentReply };
}
