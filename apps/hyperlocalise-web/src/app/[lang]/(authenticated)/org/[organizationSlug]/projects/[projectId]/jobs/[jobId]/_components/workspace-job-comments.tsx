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
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useMemo } from "react";
import { useIntl } from "react-intl";

import { useOptionalAppShellSession } from "@/components/app-shell/store/app-shell-session-context";
import { withGoSvcErrorReason } from "@/lib/go-svc/go-svc-error";
import type { GoSvcJobComments } from "@/lib/go-svc/go-svc-job-api";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { mentionGroups } from "@/packages/documents/editing-markdown/mention-groups";
import type { MarkdownMentions } from "@/packages/documents/editing-markdown/mention-links";
import { JobComments } from "@/packages/jobs/discussing-jobs/job-comments";

const REFRESH_MS = 30_000;
const MOST_SUGGESTED = 5;

/**
 * `JobComments` for a job, which loads and saves them. Anyone who may open the job's page reads and
 * writes them, a vendor included.
 */
export function WorkspaceJobComments({
  organizationSlug,
  projectId,
  jobId,
}: {
  organizationSlug: string;
  projectId: string;
  jobId: string;
}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const session = useOptionalAppShellSession();
  const isVendor = session?.isVendor ?? false;
  const { client: goSvcClient } = useGoSvcClient();
  const queryKey = ["job-comments", organizationSlug, jobId];
  const commentsQuery = useQuery({
    queryKey,
    queryFn: () => goSvcClient.job.comments(organizationSlug, jobId),
    // Someone else can answer while the page is open.
    refetchInterval: REFRESH_MS,
  });
  const searchMentions = useJobMentionSearch({
    organizationSlug,
    projectId,
    people: commentsQuery.data?.people,
    isVendor,
  });

  /** Every change answers with the comments as they are now. */
  const change = async (
    request: Promise<GoSvcJobComments>,
    beforeShown: () => void = () => undefined,
  ) => {
    const comments = await withGoSvcErrorReason(request);
    // One that is on its way was asked for before the change.
    await queryClient.cancelQueries({ queryKey });
    beforeShown();
    queryClient.setQueryData(queryKey, comments);
  };

  return (
    <JobComments
      jobId={jobId}
      comments={commentsQuery.data?.comments ?? null}
      showReaders={!isVendor}
      loadError={
        commentsQuery.isError
          ? { retrying: commentsQuery.isFetching, onRetry: () => void commentsQuery.refetch() }
          : null
      }
      actions={{
        writer: session?.currentUser ?? { avatarUrl: null },
        searchMentions,
        // A vendor has no page with the people of the workspace.
        onOpenMention: isVendor
          ? undefined
          : (mention) => {
              if (mention.kind === "issue" || mention.kind === "agent") return;
              router.push(`/org/${encodeURIComponent(organizationSlug)}/settings/members`);
            },
        onCreate: (comment) => change(goSvcClient.job.addComment(organizationSlug, jobId, comment)),
        onEdit: ({ commentId, ...comment }) =>
          change(goSvcClient.job.editComment(organizationSlug, jobId, commentId, comment)),
        onDelete: (commentId, onDeleted) =>
          change(goSvcClient.job.deleteComment(organizationSlug, jobId, commentId), onDeleted),
      }}
    />
  );
}

/**
 * Whom a comment can mention: whoever has the job and who wrote here, and for the team also the
 * people and teams of the project. A vendor reaches nobody else.
 */
function useJobMentionSearch({
  organizationSlug,
  projectId,
  people,
  isVendor,
}: {
  organizationSlug: string;
  projectId: string;
  people: GoSvcJobComments["people"] | undefined;
  isVendor: boolean;
}): MarkdownMentions["search"] {
  const intl = useIntl();
  const { client: goSvcClient } = useGoSvcClient();

  return useMemo(
    () => async (query) => {
      const typed = query.trim().toLocaleLowerCase(intl.locale);
      const onJob = (people ?? []).flatMap(({ name, ...person }) =>
        name?.toLocaleLowerCase(intl.locale).includes(typed)
          ? [{ ...person, displayName: name, email: "" }]
          : [],
      );
      const found = isVendor
        ? null
        : await goSvcClient.inbox
            .mentions(organizationSlug, { q: query, projectId, limit: MOST_SUGGESTED })
            .catch(() => null);
      const onProject = (found?.mentionSuggestions.users ?? []).filter(
        ({ userId }) => !onJob.some((person) => person.userId === userId),
      );
      return {
        users: [...onJob, ...onProject].map(({ userId, displayName, email, avatarUrl }) => ({
          kind: "user" as const,
          id: `user:${userId}`,
          userId,
          displayName,
          email,
          avatarUrl,
        })),
        groups: found ? mentionGroups(intl, query, found.mentionSuggestions) : [],
        issues: [],
      };
    },
    [goSvcClient, intl, isVendor, organizationSlug, people, projectId],
  );
}
