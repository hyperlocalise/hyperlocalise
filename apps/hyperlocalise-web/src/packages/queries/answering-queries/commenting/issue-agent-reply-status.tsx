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

import { useFailureNotice } from "@/components/ui/failure-notice";
import { useAction } from "@/hooks/use-action";
import { AgentLoader } from "@/components/ui/agent-progress";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { StatusIcon } from "@/components/ui/status-panel";
import { Text } from "@/components/ui/typography";
import { AgentAvatar } from "@/components/unicorn-icon/agent-avatar";
import { AGENT_DISPLAY_NAME } from "@/lib/projects/issue-sheet/issue-comment-agent";

import type { IssueCommentActions } from "../issue-comment-actions";
import { issueAgentReplyMessages as messages } from "./issue-agent-reply-status.messages";
import type { IssueComment } from "../issue-feed";

function failureMessage(code: string | null) {
  switch (code) {
    case "repository_not_enabled":
      return messages.noRepository;
    case "repository_access_failed":
      return messages.repositoryUnreachable;
    case "ai_credit_exhausted":
      return messages.creditsExhausted;
    case "ai_features_required":
      return messages.aiNotInPlan;
    case "ai_disabled":
      return messages.aiSwitchedOff;
    case "agent_reply_timed_out":
      return messages.timedOut;
    default:
      return messages.failed;
  }
}

const REPOSITORY_CODES = ["repository_not_enabled", "repository_access_failed"];

/** Stands where the agent's reply will be, until it is there: at work, or why it did not come. */
export function IssueAgentReplyStatus({
  comment,
  onAskAgentAgain,
  repositorySettingsLink,
}: Pick<IssueCommentActions, "onAskAgentAgain" | "repositorySettingsLink"> & {
  /** The comment that asked the agent. */
  comment: IssueComment;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const askAgain = useAction({
    onStart: failure.clear,
    run: async () => onAskAgentAgain?.(comment.id),
    onFail: () => failure.show(intl.formatMessage(messages.retryError)),
  });
  const errorCode = comment.agentReply?.errorCode ?? null;
  const failed = comment.agentReply?.status === "failed";

  return (
    <>
      <AgentAvatar />
      <Rows spacing="0.5u" minWidth="0">
        <Text tagName="span" size="small" weight="medium" tone="content">
          {AGENT_DISPLAY_NAME}
        </Text>
        {failed ? (
          <Alert variant="default" announce="polite">
            <Row spacing="2u" alignY="center" alignX="spaceBetween" collapseBelow="small">
              <Row spacing="1u" alignY="start" width="auto" minWidth="0">
                <Box paddingTop="0.25u">
                  <StatusIcon status="failed" />
                </Box>
                <Text size="small" tone="content">
                  <FormattedMessage {...failureMessage(errorCode)} />
                </Text>
              </Row>
              <Row spacing="0.5u" alignY="center" width="auto" wrap="wrap">
                {errorCode && REPOSITORY_CODES.includes(errorCode) ? (
                  <Button variant="quiet" size="sm" render={repositorySettingsLink}>
                    <FormattedMessage {...messages.repositorySettings} />
                  </Button>
                ) : null}
                {onAskAgentAgain ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    pending={askAgain.isPending}
                    onClick={() => askAgain.start(undefined)}
                  >
                    <FormattedMessage {...messages.tryAgain} />
                  </Button>
                ) : null}
              </Row>
            </Row>
          </Alert>
        ) : (
          <Row spacing="1u" alignY="center" role="status">
            <AgentLoader />
            <Text tagName="span" size="small" tone="subtle">
              <FormattedMessage {...messages.findingContext} />
            </Text>
          </Row>
        )}
        {failure.notice}
      </Rows>
    </>
  );
}
