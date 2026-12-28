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
import { FormattedMessage } from "react-intl";

import { Badge } from "@/components/ui/badge";
import { StatusBadge, type StatusKind } from "@/components/ui/status-badge";

import { runStatusBadgeMessages as messages } from "./run-status-badge.messages";

const RUN_STATUS_KINDS = {
  queued: "queued",
  running: "running",
  succeeded: "done",
  failed: "failed",
  cancelled: "stopped",
  skipped: "stopped",
  needs_attention: "waiting",
} as const satisfies Record<string, StatusKind>;

const RUN_STATUS_MESSAGES = {
  queued: messages.runStatusQueued,
  running: messages.runStatusRunning,
  succeeded: messages.runStatusSucceeded,
  failed: messages.runStatusFailed,
  cancelled: messages.runStatusCancelled,
  skipped: messages.runStatusSkipped,
  needs_attention: messages.runStatusNeedsAttention,
} as const;

function isRunStatus(status: string): status is keyof typeof RUN_STATUS_KINDS {
  return Object.hasOwn(RUN_STATUS_KINDS, status);
}

/** For sorting runs. A status this package doesn't know counts as waiting its turn. */
export const automationRunStatusKind = (status: string): StatusKind =>
  isRunStatus(status) ? RUN_STATUS_KINDS[status] : "queued";

/** The status of an automation or workflow run, or of one step in it. */
export function AutomationRunStatusBadge({ status }: { status: string }) {
  if (!isRunStatus(status)) {
    return (
      <Badge intent="neutral" appearance="muted">
        {status}
      </Badge>
    );
  }
  return (
    <StatusBadge status={RUN_STATUS_KINDS[status]}>
      <FormattedMessage {...RUN_STATUS_MESSAGES[status]} />
    </StatusBadge>
  );
}
