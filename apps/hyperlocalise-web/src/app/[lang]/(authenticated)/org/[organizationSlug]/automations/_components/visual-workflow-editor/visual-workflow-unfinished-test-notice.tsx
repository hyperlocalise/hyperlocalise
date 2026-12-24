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
import { XIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { failureNoticeMessages } from "@/components/ui/failure-notice.messages";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { StatusMark } from "@/components/ui/status-badge";
import { Text } from "@/components/ui/typography";

import { visualWorkflowEditorMessages as messages } from "./visual-workflow-editor.messages";

/** Says that a test run stopped before its last step without failing, and leads to the run. */
export function VisualWorkflowUnfinishedTestNotice({
  status,
  onShowRun,
  onDismiss,
}: {
  status: "needs_attention" | "cancelled";
  /** Opens the run. Leave it out where the run is already open. */
  onShowRun?: () => void;
  onDismiss: () => void;
}) {
  const intl = useIntl();
  const waits = status === "needs_attention";

  return (
    <Alert intent={waits ? "warning" : "neutral"} size="compact" announce="polite">
      <Row spacing="1u" alignY="center">
        <StatusMark status={waits ? "waiting" : "stopped"} />
        <Box minWidth="0" flexSize="grow">
          <Text size="small" weight="medium" tone="content">
            <FormattedMessage
              {...(waits ? messages.testRunNeedsAttention : messages.testRunCancelled)}
            />
          </Text>
        </Box>
        {onShowRun ? (
          <Button type="button" variant="outline" size="sm" onClick={onShowRun}>
            <FormattedMessage {...messages.testRunShow} />
          </Button>
        ) : null}
        <Button
          type="button"
          variant="ghost"
          size="icon-2xs"
          aria-label={intl.formatMessage(failureNoticeMessages.dismiss)}
          onClick={onDismiss}
        >
          <XIcon aria-hidden />
        </Button>
      </Row>
    </Alert>
  );
}
