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
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { Badge } from "@/components/ui/badge";
import { StatusBadge, type StatusKind } from "@/components/ui/status-badge";
import { Text } from "@/components/ui/typography";
import { formatRelativeTimestamp } from "@/lib/time-zone/format-timestamp";

import { storageProvider } from "../destination-form";
import { cdnDestinationFormMessages as formMessages } from "../destination-form.messages";
import type { StorageDestination } from "../destinations";
import { cdnDestinationsPageContentMessages as messages } from "../destinations.messages";

const STATUSES: Partial<Record<string, { label: MessageDescriptor; kind: StatusKind }>> = {
  valid: { label: messages.statusValid, kind: "done" },
  invalid: { label: messages.statusInvalid, kind: "problem" },
};

export function providerMessage(destination: StorageDestination) {
  return storageProvider(destination.endpoint) === "aws"
    ? formMessages.providerAws
    : formMessages.providerCompatible;
}

/** Whether the last check of the bucket passed, and when it was. */
export function DestinationStatus({ destination }: { destination: StorageDestination }) {
  const intl = useIntl();
  const status = STATUSES[destination.validationStatus];
  return (
    <>
      <StatusBadge status={status?.kind ?? "queued"}>
        <FormattedMessage {...(status?.label ?? messages.statusUnvalidated)} />
      </StatusBadge>
      {destination.lastValidatedAt ? (
        <Text tagName="span" size="xsmall" tone="subtle">
          <FormattedMessage
            {...messages.lastChecked}
            values={{
              date: formatRelativeTimestamp(destination.lastValidatedAt, intl, undefined, {
                inSentence: true,
              }),
            }}
          />
        </Text>
      ) : null}
    </>
  );
}

/** How many distributions use a destination. */
export function DestinationUsageBadges({ destination }: { destination: StorageDestination }) {
  const active = destination.activeDistributionCount ?? 0;
  const revoked = destination.revokedDistributionCount ?? 0;
  if (active === 0 && revoked === 0) {
    return (
      <Badge variant="outline">
        <FormattedMessage {...messages.notUsed} />
      </Badge>
    );
  }
  return (
    <>
      {active > 0 ? (
        <Badge variant="secondary">
          <FormattedMessage {...messages.usedByActive} values={{ count: active }} />
        </Badge>
      ) : null}
      {revoked > 0 ? (
        <Badge variant="outline">
          <FormattedMessage {...messages.usedByRevoked} values={{ count: revoked }} />
        </Badge>
      ) : null}
    </>
  );
}
