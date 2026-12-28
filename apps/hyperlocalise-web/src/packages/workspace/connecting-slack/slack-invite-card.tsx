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
import type { ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { IconTile } from "@/components/ui/icon-tile";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Skeleton } from "@/components/ui/skeleton";
import { TypographyP } from "@/components/ui/typography";

import { slackInviteCardMessages } from "./slack-invite-card.messages";

/** Offers a Slack channel shared with our team, or says that the invite was sent. */
export function SlackInviteCard({
  logo,
  invited,
  canManage = true,
  isRequesting = false,
  isDismissing = false,
  requestedLabel,
  failure,
  onDismiss,
  onRequest,
}: {
  /** The Slack logo. */
  logo: ReactNode;
  invited: boolean;
  canManage?: boolean;
  isRequesting?: boolean;
  isDismissing?: boolean;
  /** Says on the button that the invite was just sent. */
  requestedLabel?: string | null;
  /** Says that a button did not work, under the buttons. */
  failure?: ReactNode;
  onDismiss: () => void;
  onRequest: () => void;
}) {
  return (
    <div className="flex h-full w-full flex-col justify-between gap-3 rounded-xl border border-border bg-card p-4 lg:w-[380px] lg:shrink-0">
      <Row spacing="1u" alignY="center">
        <IconTile tone="outline" size="sm">
          {logo}
        </IconTile>
        <TypographyP minWidth="0" weight="medium" size="small" tone="content">
          {invited ? (
            <FormattedMessage {...slackInviteCardMessages.invitedTitle} />
          ) : (
            <FormattedMessage {...slackInviteCardMessages.createTitle} />
          )}
        </TypographyP>
      </Row>
      <TypographyP size="small" tone="subtle">
        {invited ? (
          <FormattedMessage {...slackInviteCardMessages.invitedDescription} />
        ) : (
          <FormattedMessage {...slackInviteCardMessages.createDescription} />
        )}
      </TypographyP>
      {canManage ? (
        <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
          <Button
            type="button"
            pending={isRequesting}
            pendingLabel={<FormattedMessage {...slackInviteCardMessages.requesting} />}
            done={requestedLabel}
            disabled={isDismissing}
            onClick={onRequest}
          >
            <FormattedMessage {...slackInviteCardMessages.requestInvite} />
          </Button>
          <Button
            type="button"
            variant="ghost"
            disabled={isDismissing || isRequesting}
            onClick={onDismiss}
          >
            <FormattedMessage {...slackInviteCardMessages.dismiss} />
          </Button>
        </Row>
      ) : null}
      {failure}
    </div>
  );
}

export function SlackInviteCardSkeleton() {
  const intl = useIntl();
  return (
    <div
      role="status"
      className="flex h-full w-full flex-col gap-3 rounded-xl border border-border bg-card p-4 lg:w-[380px] lg:shrink-0"
      aria-busy="true"
      aria-label={intl.formatMessage(slackInviteCardMessages.loadingLabel)}
    >
      <Row spacing="1.5u" alignY="start">
        <Skeleton shape="control" size={10} fixed />
        <Box display="flex" flexSize="grow" flexDirection="column" spacing="1u">
          <Skeleton height={4} width={40} maxWidth="full" />
          <Skeleton height={3} width={56} maxWidth="full" />
        </Box>
      </Row>
      <Skeleton height={9} width={32} />
    </div>
  );
}
