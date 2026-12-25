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
"use client";

import { useId } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { StatusBadge, type StatusKind } from "@/components/ui/status-badge";
import { Rows } from "@/components/ui/layout/rows";
import { SegmentedControl, SegmentedControlItem } from "@/components/ui/segmented-control";
import { Text } from "@/components/ui/typography";

import { tmEntryExplorerMessages } from "./tm-entry-explorer.messages";
import { tmEntryReviewStateMessages as messages } from "./tm-entry-review-state.messages";

export type TmEntryReviewStatus = "approved" | "pending" | "rejected";

export const TM_ENTRY_STATUS_MESSAGES = {
  approved: tmEntryExplorerMessages.reviewApproved,
  pending: tmEntryExplorerMessages.reviewPending,
  rejected: tmEntryExplorerMessages.reviewRejected,
};

const STATUS_KINDS = {
  approved: "done",
  pending: "waiting",
  rejected: "failed",
} as const satisfies Record<TmEntryReviewStatus, StatusKind>;

export function parseTmEntryReviewStatus(status: string): TmEntryReviewStatus {
  return status === "approved" || status === "rejected" ? status : "pending";
}

export function TmEntryReviewBadge({ status }: { status: string }) {
  const reviewStatus = parseTmEntryReviewStatus(status);
  return (
    <StatusBadge status={STATUS_KINDS[reviewStatus]}>
      <FormattedMessage {...TM_ENTRY_STATUS_MESSAGES[reviewStatus]} />
    </StatusBadge>
  );
}

/** What saving an entry in this state does. */
export function tmEntryEffectMessage(status: TmEntryReviewStatus, wasApproved = false) {
  switch (status) {
    case "approved":
      return wasApproved ? messages.effectKeepApproved : messages.effectApproved;
    case "pending":
      return wasApproved ? messages.effectBackToDraft : messages.effectPending;
    case "rejected":
      return wasApproved ? messages.effectNowRejected : messages.effectRejected;
  }
}

/** Picks an entry's review state and says what saving it does. */
export function TmEntryReviewStateField({
  value,
  options,
  savedStatus,
  onValueChange,
}: {
  value: TmEntryReviewStatus;
  options: readonly TmEntryReviewStatus[];
  /** The state the entry has now, or nothing for a new entry. */
  savedStatus?: TmEntryReviewStatus;
  onValueChange: (status: TmEntryReviewStatus) => void;
}) {
  const intl = useIntl();
  const effectId = useId();
  return (
    <Rows spacing="1u">
      <Text size="small" weight="medium">
        <FormattedMessage {...messages.label} />
      </Text>
      <SegmentedControl
        value={value}
        onValueChange={onValueChange}
        aria-label={intl.formatMessage(messages.label)}
        aria-describedby={effectId}
      >
        {options.map((status) => (
          <SegmentedControlItem key={status} value={status}>
            <FormattedMessage {...TM_ENTRY_STATUS_MESSAGES[status]} />
          </SegmentedControlItem>
        ))}
      </SegmentedControl>
      <Text id={effectId} size="xsmall" tone="subtle">
        <FormattedMessage {...tmEntryEffectMessage(value, savedStatus === "approved")} />
      </Text>
    </Rows>
  );
}
