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
import { useMemo } from "react";
import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { useAuth } from "@workos-inc/authkit-nextjs/components";

import { useOptionalAppShellSession } from "@/components/app-shell/store/app-shell-session-context";
import { organizationImages } from "@/lib/files/organization-images";
import type { ParsedMarkdownMention } from "@/packages/documents/editing-markdown/mention-links";
import { IssueCommentThread } from "@/packages/queries/answering-queries/issue-comment-thread";

import { useIssueDetailLinkScope } from "./issue-detail-link-scope";
import { useIssueDetailGuardedNavigate } from "./issue-detail-navigation-guard";
import { buildIssueDetailHref } from "./issue-detail-utils";
import { useIssueCommentMutations } from "./use-issue-comments";
import { useIssueFeedQuery } from "./use-issue-feed";
import { useIssueMentionSearch } from "./use-issue-mention-search";

/** The activity and comments of a query in the workspace, which it loads and saves. */
export function WorkspaceIssueCommentThread({
  organizationSlug,
  projectId,
  issueId,
}: {
  organizationSlug: string;
  projectId: string;
  issueId: string;
}) {
  const { user } = useAuth();
  const navigateGuarded = useIssueDetailGuardedNavigate();
  const scope = useIssueDetailLinkScope();
  const canAskAgent = useOptionalAppShellSession()?.canAskAgentInQueries ?? false;
  const feedQuery = useIssueFeedQuery({ organizationSlug, projectId, issueId });
  const searchMentions = useIssueMentionSearch({ organizationSlug, projectId, issueId });
  const { createComment, updateComment, deleteComment, retryAgentReply } = useIssueCommentMutations(
    { organizationSlug, projectId, issueId },
  );
  const items = useMemo(
    () => feedQuery.data?.pages.flatMap((page) => page.items) ?? [],
    [feedQuery.data?.pages],
  );
  const organizationPath = `/org/${encodeURIComponent(organizationSlug)}`;

  const openMention = (mention: ParsedMarkdownMention) => {
    if (mention.kind === "issue") {
      navigateGuarded(
        buildIssueDetailHref({
          organizationSlug,
          projectId: mention.projectId,
          issueId: mention.id,
          scope,
        }),
      );
      return;
    }
    if (mention.kind === "agent") {
      return;
    }
    navigateGuarded(`${organizationPath}/settings/members`);
  };

  return (
    <IssueCommentThread
      issueId={issueId}
      items={items}
      isLoading={feedQuery.isLoading}
      isError={feedQuery.isError}
      hasMore={feedQuery.hasNextPage}
      isLoadingMore={feedQuery.isFetchingNextPage}
      onLoadMore={() => void feedQuery.fetchNextPage()}
      isCreating={createComment.isPending}
      actions={{
        writer: {
          id: user?.id,
          name: [user?.firstName, user?.lastName].filter(Boolean).join(" ") || user?.email,
          avatarUrl: user?.profilePictureUrl ?? null,
        },
        searchMentions,
        onOpenMention: openMention,
        images: organizationImages({ organizationSlug, projectId }),
        onCreate: (comment) => createComment.mutateAsync(comment),
        onEdit: async (comment) => {
          await updateComment.mutateAsync(comment);
        },
        onDelete: (commentId, onDeleted) => deleteComment.mutateAsync({ commentId, onDeleted }),
        onAskAgentAgain: canAskAgent
          ? (commentId) => retryAgentReply.mutateAsync(commentId)
          : undefined,
        repositorySettingsLink: (
          <OrgNavLink
            href={`${organizationPath}/projects/${encodeURIComponent(projectId)}/settings?section=repositories`}
          />
        ),
      }}
    />
  );
}
