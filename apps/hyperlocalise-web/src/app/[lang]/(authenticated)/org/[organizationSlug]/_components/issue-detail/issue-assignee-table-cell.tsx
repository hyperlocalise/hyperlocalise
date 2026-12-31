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
import { useIntl } from "react-intl";
import { toast } from "sonner";

import type { FailureNoticeState } from "@/components/ui/failure-notice";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { useHarmoniaReads } from "@/lib/harmonia/harmonia-provider";
import { queryChange, sendQueryEdit, whenOnline } from "@/lib/harmonia/query-edits";

import { IssueAssigneePicker } from "@/packages/queries/tracking-queries/issue-assignee-picker";
import { issueDetailPanelMessages } from "@/packages/queries/answering-queries/issue-detail-panel.messages";
import { isIssueDetailIssue } from "@/packages/queries/answering-queries/issue-detail";
import {
  patchIssueSheetListCacheForAssignee,
  patchOrganizationIssueListCaches,
} from "./patch-organization-issue-list-caches";
import { issueFeedQueryKey } from "./use-issue-feed";
import { useAssignableIssueMembersQuery } from "./use-assignable-issue-members";

export function IssueAssigneeTableCell({
  organizationSlug,
  projectId,
  issueId,
  targetLocale,
  assigneeUserId,
  assigneeLabel,
  disabled = false,
  failure,
}: {
  organizationSlug: string;
  projectId: string;
  issueId: string;
  targetLocale: string | null;
  assigneeUserId: string | null;
  assigneeLabel: string | null;
  disabled?: boolean;
  /** Shown under the row, because the cell has room for one icon. */
  failure: FailureNoticeState;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const { client: goSvcClient } = useGoSvcClient();
  const reads = useHarmoniaReads();
  const membersQuery = useAssignableIssueMembersQuery({
    organizationSlug,
    projectId,
  });
  const actorUserId = membersQuery.data?.members.find((member) => member.isCurrentUser)?.userId;

  const updateAssignee = useMutation({
    // Without this a change made offline would wait in the page, and be lost with it.
    networkMode: reads ? "always" : "online",
    onMutate: failure.clear,
    mutationFn: async (nextAssigneeUserId: string | null) => {
      const intent = queryChange(issueId, { assigneeUserId: nextAssigneeUserId });
      if (intent && reads?.canEditQueries(projectId)) {
        const assignee =
          membersQuery.data?.members.find((member) => member.userId === nextAssigneeUserId)
            ?.displayName ?? null;
        await sendQueryEdit(
          reads,
          projectId,
          intent,
          // Comes much later, once the connection is back.
          (error) => toast.error(error.message),
          { assigneeName: assignee ?? undefined },
        );
        return { issue: { id: issueId, assigneeUserId: nextAssigneeUserId, assignee } };
      }
      await whenOnline();
      const failed = intl.formatMessage(issueDetailPanelMessages.updateFailed);
      try {
        const body = await goSvcClient.issueSheet.update(organizationSlug, projectId, issueId, {
          assigneeUserId: nextAssigneeUserId,
        });
        if (!isIssueDetailIssue(body.issue)) {
          throw new Error(failed);
        }
        return { issue: body.issue };
      } catch (error) {
        throw new Error(goSvcErrorMessage(error, failed), { cause: error });
      }
    },
    onSuccess: async (result) => {
      if (actorUserId) {
        patchOrganizationIssueListCaches(queryClient, {
          organizationSlug,
          issueId,
          assigneeUserId: result.issue.assigneeUserId,
          assignee: result.issue.assignee,
          actorUserId,
        });
      }

      patchIssueSheetListCacheForAssignee(queryClient, {
        organizationSlug,
        projectId,
        issueId,
        assigneeUserId: result.issue.assigneeUserId,
        assignee: result.issue.assignee,
      });

      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["issue-sheet", organizationSlug, projectId] }),
        queryClient.invalidateQueries({ queryKey: ["organization-issues", organizationSlug] }),
        queryClient.invalidateQueries({
          queryKey: issueFeedQueryKey(organizationSlug, projectId, result.issue.id),
        }),
      ]);
    },
    onError: (error) =>
      failure.show(intl.formatMessage(issueDetailPanelMessages.updateFailed), error),
  });

  return (
    <IssueAssigneePicker
      value={assigneeUserId}
      currentLabel={assigneeLabel}
      members={membersQuery.data?.members ?? []}
      locales={targetLocale ? [targetLocale] : undefined}
      isLoading={membersQuery.isLoading}
      disabled={disabled || updateAssignee.isPending}
      size="sm"
      onChange={(next) => {
        updateAssignee.mutate(next);
      }}
    />
  );
}
