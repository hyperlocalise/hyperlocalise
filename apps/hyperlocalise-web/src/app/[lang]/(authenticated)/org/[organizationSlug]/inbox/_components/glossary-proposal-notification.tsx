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
import { ArrowRightIcon } from "@phosphor-icons/react/ssr";
import Link from "next/link";
import { createElement } from "react";
import { useIntl, type IntlShape, type MessageDescriptor } from "react-intl";

import { Button } from "@/components/ui/button";
import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";
import { cn } from "@/lib/primitives/cn";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Text, Title } from "@/components/ui/typography";

import { getNotificationListItemVisual, INBOX_TONE_CLASS_NAMES } from "./inbox-list-item-visuals";
import type { InboxIssueNotification } from "./inbox-notifications-api";
import { inboxNotificationsMessages as messages } from "./inbox-notifications.messages";
import { formatRelativeTime } from "./inbox-types";

const REASON_MESSAGES: Record<string, MessageDescriptor> = {
  already_in_glossary: messages.glossaryReasonAlreadyInGlossary,
  wrong_meaning: messages.glossaryReasonWrongMeaning,
  style_guide_conflict: messages.glossaryReasonStyleGuideConflict,
};

function rejectReasons(notification: InboxIssueNotification, intl: IntlShape): string[] {
  const { reasonCode, reviewNote } = notification.payload;
  const preset = reasonCode ? REASON_MESSAGES[reasonCode] : undefined;
  return [preset ? intl.formatMessage(preset) : "", reviewNote ?? ""].filter(Boolean);
}

function decisionText(notification: InboxIssueNotification, intl: IntlShape): string {
  return intl.formatMessage(
    notification.type === "glossary_proposal_approved"
      ? messages.glossaryProposalApproved
      : messages.glossaryProposalRejected,
    {
      count: notification.payload.proposalCount ?? 1,
      glossary: notification.payload.glossaryName ?? "",
    },
  );
}

/** The list preview of a reviewed glossary proposal: the decision, then why it was rejected. */
export function glossaryProposalSummary(
  notification: InboxIssueNotification,
  intl: IntlShape,
): string {
  const summary = decisionText(notification, intl);
  const [reason] = rejectReasons(notification, intl);
  return reason
    ? intl.formatMessage(messages.glossaryProposalReason, { summary, reason })
    : summary;
}

/** A manager approved or rejected glossary terms the reader proposed. */
export function InboxGlossaryProposalPanel({
  notification,
  organizationSlug,
}: {
  notification: InboxIssueNotification;
  organizationSlug: string;
}) {
  const intl = useIntl();
  const visual = getNotificationListItemVisual(notification.type, intl);
  const reasons = rejectReasons(notification, intl);
  const { conceptId, targetLocale } = notification.payload;
  const glossaryId = notification.glossaryId ?? notification.payload.glossaryId;
  const approved = notification.type === "glossary_proposal_approved";
  const opensConcept = approved && Boolean(conceptId);
  const glossaryHref = `/org/${organizationSlug}/glossaries/${encodeURIComponent(glossaryId ?? "")}`;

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
      paddingY="2.5u"
    >
      <Box display="flex" maxWidth="form" flexDirection="column" spacing="2u">
        <Row spacing="1.5u" alignY="start">
          <span
            className={cn(
              "flex size-9 shrink-0 items-center justify-center rounded-lg",
              INBOX_TONE_CLASS_NAMES[visual.tone].tile,
            )}
          >
            {createElement(visual.typeIcon, { size: 16 })}
          </span>
          <Rows spacing="0.25u" minWidth="0">
            <Title
              tagName="h2"
              typographyRole="card-title"
              weight="medium"
              wrapStyle="pretty"
              tone="content"
            >
              {notification.payload.issueTitle}
            </Title>
            <Text size="xsmall" tone="subtle">
              {[
                visual.typeIconLabel,
                targetLocale ? formatLocaleDisplayName(intl, targetLocale) : null,
                formatRelativeTime(notification.createdAt, intl),
              ]
                .filter(Boolean)
                .join(" · ")}
            </Text>
          </Rows>
        </Row>
        <p className="text-sm leading-6 text-pretty text-foreground">
          {decisionText(notification, intl)}
        </p>
        {reasons.length > 0 ? (
          <Rows spacing="0.5u">
            <h3 className="text-xs font-medium text-muted-foreground">
              {intl.formatMessage(messages.glossaryPanelReason)}
            </h3>
            {reasons.map((reason) => (
              <p key={reason} className="text-sm leading-6 text-pretty text-foreground">
                {reason}
              </p>
            ))}
          </Rows>
        ) : null}
        {glossaryId ? (
          <Button
            nativeButton={false}
            render={
              <Link
                href={
                  opensConcept
                    ? `${glossaryHref}/concepts/${encodeURIComponent(conceptId!)}`
                    : glossaryHref
                }
              />
            }
            size="sm"
            variant="outline"
            width="content"
          >
            {intl.formatMessage(
              opensConcept ? messages.openGlossaryConcept : messages.openGlossary,
            )}
            <ArrowRightIcon className="size-3.5" />
          </Button>
        ) : null}
      </Box>
    </Box>
  );
}
