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
import { useQuery, useQueryClient } from "@tanstack/react-query";

import { apiClient } from "@/lib/api-client-instance";
import {
  notificationsQueryKey,
  notificationsUnreadCountQueryKey,
} from "@/lib/notifications/inbox-query-keys";
import {
  ApprovalRequest,
  type ApprovalDecision,
} from "@/packages/inbox/reading-updates/approval-request";

/** Loads the approval request of a conversation, and saves what the reader decides. */
export function HumanApprovalPanel({
  interactionId,
  organizationSlug,
}: {
  interactionId: string;
  organizationSlug: string;
}) {
  const queryClient = useQueryClient();
  const queryKey = ["workflow-approval", organizationSlug, interactionId] as const;
  const approvalQuery = useQuery({
    queryKey,
    queryFn: async () => {
      const response = await apiClient.api.orgs[":organizationSlug"][
        "workflow-approvals"
      ].interaction[":interactionId"].$get({
        param: { organizationSlug, interactionId },
      });
      if (!response.ok) throw new Error("approval_load_failed");
      return (await response.json()).approval;
    },
  });
  const saveDecision = async (requestId: string, decision: ApprovalDecision) => {
    const response = await apiClient.api.orgs[":organizationSlug"]["workflow-approvals"][
      ":requestId"
    ].decision.$post({
      param: { organizationSlug, requestId },
      json: { decision },
    });
    if (!response.ok) throw new Error("approval_decision_failed");
  };
  const refresh = () =>
    Promise.all(
      [
        queryKey,
        notificationsQueryKey(organizationSlug),
        notificationsUnreadCountQueryKey(organizationSlug),
        ["issue-notification", organizationSlug],
        ["conversations", organizationSlug],
      ].map((key) => queryClient.invalidateQueries({ queryKey: key })),
    );
  const onDecide = async (decision: ApprovalDecision) => {
    try {
      if (!approvalQuery.data) throw new Error("approval_not_loaded");
      await saveDecision(approvalQuery.data.id, decision);
    } finally {
      // After a failure too: someone else in the team may have decided first.
      await refresh();
    }
  };

  return (
    <ApprovalRequest
      approval={approvalQuery.isError ? null : (approvalQuery.data ?? null)}
      isLoading={approvalQuery.isPending}
      onDecide={onDecide}
    />
  );
}
