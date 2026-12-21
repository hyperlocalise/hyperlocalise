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
import { FormattedMessage, type MessageDescriptor } from "react-intl";

import { Badge } from "@/components/ui/badge";

import { releaseDistributionsTabMessages as messages } from "./release-distributions-tab.messages";
import type { DistributionStatus } from "./releases-overview-model";

export const DISTRIBUTION_STATUS_MESSAGES = {
  live: messages.statusLive,
  failed: messages.statusFailed,
  draft: messages.statusDraft,
  revoked: messages.revoked,
} as const satisfies Record<DistributionStatus, MessageDescriptor>;

const BADGE_VARIANT = {
  live: "default",
  failed: "destructive",
  draft: "outline",
  revoked: "secondary",
} as const satisfies Record<
  DistributionStatus,
  "default" | "destructive" | "outline" | "secondary"
>;

export function DistributionStatusBadge({ status }: { status: DistributionStatus }) {
  return (
    <Badge variant={BADGE_VARIANT[status]}>
      <FormattedMessage {...DISTRIBUTION_STATUS_MESSAGES[status]} />
    </Badge>
  );
}
