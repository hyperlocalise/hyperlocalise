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
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { LoadingText } from "@/components/ui/loading-shapes";
import { Text } from "@/components/ui/typography";
import { useAction } from "@/hooks/use-action";
import { formatTimestamp } from "@/lib/time-zone/format-timestamp";
import { APPROVAL_OUTCOMES } from "@/packages/inbox/browsing-inbox/inbox-notification-preview";
import type { ApprovalStatus } from "@/packages/inbox/following-updates/inbox-updates";

import { approvalRequestMessages as messages } from "./approval-request.messages";

export type ApprovalRequestDetails = {
  prompt: string;
  status: ApprovalStatus;
  expiresAt: string;
  /** What the workflow made, such as a file name. */
  artifactReference: string | null;
  jobReference: string | null;
};

export type ApprovalDecision = "approved" | "rejected" | "changes_requested";

/** What a workflow asks, and the buttons to decide. */
export function ApprovalRequest({
  approval,
  isLoading,
  onDecide,
}: {
  /** Null when it could not be loaded. */
  approval: ApprovalRequestDetails | null;
  isLoading: boolean;
  /** Saves the decision and shows the request as it is then. The buttons wait for both. */
  onDecide: (decision: ApprovalDecision) => Promise<void>;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const decision = useAction<ApprovalDecision>({
    onStart: failure.clear,
    run: onDecide,
    onFail: () => failure.show(intl.formatMessage(messages.decisionFailed)),
  });

  if (isLoading) {
    return (
      <Box padding="3u">
        <LoadingText label={<FormattedMessage {...messages.loading} />} lines={4} />
      </Box>
    );
  }
  if (!approval) {
    return (
      <Box padding="3u" textSize="small" textTone="critical">
        <FormattedMessage {...messages.loadFailed} />
      </Box>
    );
  }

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
        <Rows spacing="1.5u">
          <Row spacing="1u" wrap="wrap" constrainChildren={false}>
            <Button disabled={decision.isPending} onClick={() => decision.start("approved")}>
              <FormattedMessage {...messages.approve} />
            </Button>
            <Button
              disabled={decision.isPending}
              variant="destructive"
              onClick={() => decision.start("rejected")}
            >
              <FormattedMessage {...messages.reject} />
            </Button>
            <Button
              disabled={decision.isPending}
              variant="outline"
              onClick={() => decision.start("changes_requested")}
            >
              <FormattedMessage {...messages.requestChanges} />
            </Button>
          </Row>
          {failure.notice}
        </Rows>
      ) : (
        <Text size="small" weight="medium">
          <FormattedMessage {...APPROVAL_OUTCOMES[approval.status]} />
        </Text>
      )}
    </div>
  );
}
