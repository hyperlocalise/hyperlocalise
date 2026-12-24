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
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { apiClient } from "@/lib/api-client-instance";
import { formatTimestamp } from "@/lib/time-zone/format-timestamp";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";

import { humanApprovalPanelMessages as messages } from "./human-approval-panel.messages";

type Decision = "approved" | "rejected" | "changes_requested";

export function HumanApprovalPanel({
  interactionId,
  organizationSlug,
}: {
  interactionId: string;
  organizationSlug: string;
}) {
  const intl = useIntl();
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
  const decision = useMutation({
    mutationFn: async (value: Decision) => {
      if (!approvalQuery.data) throw new Error("approval_not_loaded");
      const response = await apiClient.api.orgs[":organizationSlug"]["workflow-approvals"][
        ":requestId"
      ].decision.$post({
        param: { organizationSlug, requestId: approvalQuery.data.id },
        json: { decision: value },
      });
      if (!response.ok) throw new Error("approval_decision_failed");
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey }),
    onError: () => toast.error(messages.decisionFailed.defaultMessage),
  });

  if (approvalQuery.isPending) {
    return (
      <Box padding="3u" textSize="small" textTone="subtle">
        <FormattedMessage {...messages.loading} />
      </Box>
    );
  }
  if (!approvalQuery.data || approvalQuery.isError) {
    return (
      <Box padding="3u" textSize="small" textTone="critical">
        <FormattedMessage {...messages.loadFailed} />
      </Box>
    );
  }

  const approval = approvalQuery.data;
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-auto p-6">
      <Box maxWidth="article">
        <Text size="small" lineHeight="loose" preserveWhitespace>
          {approval.prompt}
        </Text>
      </Box>
      <Box display="grid" spacing="0.5u" textSize="xsmall" textTone="subtle">
        {approval.artifactReference ? (
          <Text tagName="span" size="inherit">
            <FormattedMessage
              {...messages.artifact}
              values={{ value: approval.artifactReference }}
            />
          </Text>
        ) : null}
        {approval.jobReference ? (
          <Text tagName="span" size="inherit">
            <FormattedMessage {...messages.job} values={{ value: approval.jobReference }} />
          </Text>
        ) : null}
        <Text tagName="span" size="inherit">
          <FormattedMessage
            {...messages.deadline}
            values={{ value: formatTimestamp(approval.expiresAt, intl) }}
          />
        </Text>
      </Box>
      {approval.status === "pending" ? (
        <Row spacing="1u" wrap="wrap" constrainChildren={false}>
          <Button disabled={decision.isPending} onClick={() => decision.mutate("approved")}>
            <FormattedMessage {...messages.approve} />
          </Button>
          <Button
            disabled={decision.isPending}
            variant="destructive"
            onClick={() => decision.mutate("rejected")}
          >
            <FormattedMessage {...messages.reject} />
          </Button>
          <Button
            disabled={decision.isPending}
            variant="outline"
            onClick={() => decision.mutate("changes_requested")}
          >
            <FormattedMessage {...messages.requestChanges} />
          </Button>
        </Row>
      ) : (
        <Text size="small" weight="medium">
          <FormattedMessage {...messages.decided} values={{ status: approval.status }} />
        </Text>
      )}
    </div>
  );
}
