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
"use client";

import { FormattedMessage, type MessageDescriptor } from "react-intl";

import { StatusBadge, statusSortValue, type StatusKind } from "@/components/ui/status-badge";

import type { DistributionStatus } from "./distribution";
import { distributionsMessages as messages } from "./distributions.messages";

export const DISTRIBUTION_STATUS_MESSAGES = {
  live: messages.statusLive,
  failed: messages.statusFailed,
  draft: messages.statusDraft,
  revoked: messages.revoked,
} as const satisfies Record<DistributionStatus, MessageDescriptor>;

const STATUS_KINDS = {
  live: "done",
  failed: "failed",
  draft: "queued",
  revoked: "stopped",
} as const satisfies Record<DistributionStatus, StatusKind>;

export const distributionStatusSortValue = (status: DistributionStatus) =>
  statusSortValue(STATUS_KINDS[status]);

export function DistributionStatusBadge({ status }: { status: DistributionStatus }) {
  return (
    <StatusBadge status={STATUS_KINDS[status]}>
      <FormattedMessage {...DISTRIBUTION_STATUS_MESSAGES[status]} />
    </StatusBadge>
  );
}
