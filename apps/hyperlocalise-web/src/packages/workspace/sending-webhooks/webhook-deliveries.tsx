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
import { useState } from "react";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { Button } from "@/components/ui/button";
import { useDoneMark } from "@/components/ui/done-mark";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { List, ListItem } from "@/components/ui/list";
import { StatusBadge } from "@/components/ui/status-badge";
import { Text } from "@/components/ui/typography";
import { useAction } from "@/hooks/use-action";

import type { WebhookDelivery } from "./webhooks";
import { webhooksPageContentMessages as messages } from "./webhooks.messages";
import { ExactTime } from "@/components/ui/relative-time";

const DELIVERY_STATUS_LABELS: Record<WebhookDelivery["status"], MessageDescriptor> = {
  succeeded: messages.deliverySucceeded,
  pending: messages.deliveryPending,
  failed: messages.deliveryFailed,
};

/** What was sent to an address, newest first, with a button to send one again. */
export function WebhookDeliveries({
  deliveries,
  isPending,
  isError,
  endpointEnabled,
  onRedeliver,
}: {
  deliveries: readonly WebhookDelivery[];
  isPending: boolean;
  isError: boolean;
  endpointEnabled: boolean;
  /** Resolves once the list is loaded again. */
  onRedeliver: (deliveryId: string) => Promise<void>;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const [failedId, setFailedId] = useState<string | null>(null);
  const done = useDoneMark();
  const redeliver = useAction({
    onStart: failure.clear,
    run: onRedeliver,
    onDone: (_result, deliveryId: string) =>
      done.show(intl.formatMessage(messages.redeliverQueued), deliveryId),
    onFail: (deliveryId, error) => {
      setFailedId(deliveryId);
      failure.show(
        intl.formatMessage(messages.redeliverFailed),
        (error instanceof Error && error.message) || intl.formatMessage(messages.actionFailed),
      );
    },
  });

  if (isPending) {
    return null;
  }
  if (isError) {
    return (
      <Text size="small" tone="critical">
        <FormattedMessage {...messages.actionFailed} />
      </Text>
    );
  }
  if (deliveries.length === 0) {
    return (
      <Text size="small" tone="subtle">
        <FormattedMessage {...messages.noDeliveries} />
      </Text>
    );
  }

  return (
    <Box background="muted" padding="1u" borderRadius="standard">
      <List spacing="0.5u" size="xsmall">
        {deliveries.map((delivery) => (
          <ListItem key={delivery.id}>
            <Row
              spacing="1.5u"
              spacingY="0.5u"
              alignY="center"
              wrap="wrap"
              constrainChildren={false}
              width="auto"
            >
              <Text tagName="span" font="mono" size="inherit">
                {delivery.eventType}
              </Text>
              <StatusBadge
                status={
                  delivery.status === "succeeded"
                    ? "done"
                    : delivery.status === "pending"
                      ? "queued"
                      : "failed"
                }
              >
                <FormattedMessage {...DELIVERY_STATUS_LABELS[delivery.status]} />
              </StatusBadge>
              <Text tagName="span" tone="subtle" size="inherit">
                <FormattedMessage
                  {...messages.deliveryAttempts}
                  values={{ count: delivery.attemptCount }}
                />
              </Text>
              {delivery.lastResponseStatus || delivery.lastError ? (
                <Text tagName="span" font="mono" tone="subtle" size="inherit">
                  {delivery.lastResponseStatus ?? delivery.lastError}
                </Text>
              ) : null}
              <Text tagName="span" tone="subtle" size="inherit">
                <ExactTime value={delivery.createdAt} />
              </Text>
              {done.markAt(delivery.id)}
              {delivery.status !== "pending" && delivery.eventId !== null && endpointEnabled ? (
                <Button
                  type="button"
                  size="xs"
                  variant="ghost"
                  disabled={redeliver.isPending}
                  onClick={() => redeliver.start(delivery.id)}
                >
                  <FormattedMessage {...messages.redeliver} />
                </Button>
              ) : (
                <Text tagName="span" tone="subtle" size="inherit">
                  <FormattedMessage
                    {...(delivery.eventId === null
                      ? messages.testRedeliveryUnavailable
                      : delivery.status === "pending"
                        ? messages.pendingRedeliveryUnavailable
                        : messages.disabledRedeliveryUnavailable)}
                  />
                </Text>
              )}
            </Row>
            {failedId === delivery.id && failure.notice ? (
              <Box paddingY="1u">{failure.notice}</Box>
            ) : null}
          </ListItem>
        ))}
      </List>
    </Box>
  );
}
