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
import { IconTile } from "@/components/ui/icon-tile";
import { ArrowRightIcon } from "@phosphor-icons/react/ssr";
import { createElement, type ReactElement } from "react";
import { useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Text, Title } from "@/components/ui/typography";
import { RelativeTime } from "@/components/ui/relative-time";
import { Language } from "@/components/ui/language";

import {
  getNotificationListItemVisual,
  INBOX_ICON_TILE_TONES,
} from "@/packages/inbox/browsing-inbox/inbox-list-item-visuals";
import {
  glossaryDecision,
  glossaryRejectReasons,
} from "@/packages/inbox/browsing-inbox/inbox-notification-preview";
import type { InboxIssueNotification } from "@/packages/inbox/browsing-inbox/inbox-notification";
import { inboxNotificationsMessages as messages } from "@/packages/inbox/browsing-inbox/inbox-notifications.messages";

/** Whether the panel leads to the term itself: only an approved one has a page. */
export function opensProposedTerm({ type, payload }: InboxIssueNotification): boolean {
  return type === "glossary_proposal_approved" && Boolean(payload.conceptId);
}

/** A manager approved or rejected glossary terms the reader proposed. */
export function GlossaryProposalPanel({
  notification,
  link,
}: {
  notification: InboxIssueNotification;
  /** To the approved term or its glossary. */
  link: ReactElement | null;
}) {
  const intl = useIntl();
  const visual = getNotificationListItemVisual(notification.type, intl);
  const reasons = glossaryRejectReasons(notification, intl);
  const { targetLocale } = notification.payload;

  return (
    <Box
      tagName="section"
      aria-label={intl.formatMessage(messages.glossaryPanelLabel)}
      display="flex"
      height="full"
      minHeight="0"
      flexSize="grow"
      flexDirection="column"
      overflow="scrollY"
      paddingX="3u"
      paddingY="2u"
    >
      <Box display="flex" maxWidth="form" flexDirection="column" spacing="2u">
        <Row spacing="1.5u" alignY="start">
          <IconTile tone={INBOX_ICON_TILE_TONES[visual.tone]} size="lg">
            {createElement(visual.typeIcon, { size: 16 })}
          </IconTile>
          <Rows spacing="0.5u" minWidth="0">
            <Title tagName="h2" typographyRole="card-title" wrapStyle="pretty" tone="content">
              {notification.payload.issueTitle}
            </Title>
            <Text size="small" tone="subtle">
              {visual.typeIconLabel}
              {" · "}
              {targetLocale ? (
                <>
                  <Language locale={targetLocale} show="name" /> ·{" "}
                </>
              ) : null}
              <RelativeTime value={notification.createdAt} format="compact" />
            </Text>
          </Rows>
        </Row>
        <Text lineHeight="loose" size="small" wrapStyle="pretty" tone="content">
          {glossaryDecision(notification, intl)}
        </Text>
        {reasons.length > 0 ? (
          <Rows spacing="0.5u">
            <Title tagName="h3" typographyRole="label-title" tone="subtle">
              {intl.formatMessage(messages.glossaryPanelReason)}
            </Title>
            {reasons.map((reason) => (
              <Text key={reason} lineHeight="loose" size="small" wrapStyle="pretty" tone="content">
                {reason}
              </Text>
            ))}
          </Rows>
        ) : null}
        {link ? (
          <Button render={link} size="sm" variant="outline" width="content">
            {intl.formatMessage(
              opensProposedTerm(notification)
                ? messages.openGlossaryConcept
                : messages.openGlossary,
            )}
            <ArrowRightIcon className="size-3.5" />
          </Button>
        ) : null}
      </Box>
    </Box>
  );
}
