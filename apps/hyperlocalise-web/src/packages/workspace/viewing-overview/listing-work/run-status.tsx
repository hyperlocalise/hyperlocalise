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
import { useIntl, type IntlShape } from "react-intl";

import { StatusBadge, type StatusKind } from "@/components/ui/status-badge";

import { overviewPageMessages as messages } from "../overview-page.messages";

const STATUS_KINDS: Partial<Record<string, StatusKind>> = {
  succeeded: "done",
  failed: "failed",
  running: "running",
  queued: "queued",
  waiting_for_review: "waiting",
  cancelled: "stopped",
  skipped: "stopped",
};

function formatStatusLabel(status: string, intl: IntlShape) {
  switch (status) {
    case "queued":
      return intl.formatMessage(messages.runStatusQueued);
    case "running":
      return intl.formatMessage(messages.runStatusRunning);
    case "succeeded":
      return intl.formatMessage(messages.runStatusSucceeded);
    case "failed":
      return intl.formatMessage(messages.runStatusFailed);
    case "cancelled":
      return intl.formatMessage(messages.runStatusCancelled);
    case "skipped":
      return intl.formatMessage(messages.runStatusSkipped);
    case "waiting_for_review":
      return intl.formatMessage(messages.jobStatusWaiting);
    default:
      return status.replaceAll("_", " ");
  }
}

/** How a job or an automation run is going. */
export function RunStatus({ status }: { status: string }) {
  const intl = useIntl();

  return (
    <StatusBadge status={STATUS_KINDS[status] ?? "queued"} capitalization="capitalize">
      {formatStatusLabel(status, intl)}
    </StatusBadge>
  );
}
