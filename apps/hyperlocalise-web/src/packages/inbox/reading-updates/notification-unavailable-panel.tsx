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
import { FormattedMessage, useIntl } from "react-intl";

import { Box } from "@/components/ui/layout/box";
import { LoadError } from "@/components/ui/load-error";
import { Title, TypographyMuted } from "@/components/ui/typography";

import { inboxNotificationsMessages as messages } from "@/packages/inbox/browsing-inbox/inbox-notifications.messages";

/**
 * The notification in the URL cannot be shown: it is gone, or its reader lost access to what it is
 * about. With `onRetry`, loading it failed and may work the next time.
 */
export function NotificationUnavailablePanel({ onRetry }: { onRetry?: () => void }) {
  const intl = useIntl();
  const title = onRetry ? messages.notificationLoadFailed : messages.notificationUnavailableTitle;

  return (
    <Box
      tagName="section"
      aria-label={intl.formatMessage(title)}
      display="flex"
      height="full"
      minHeight="0"
      flexSize="grow"
      flexDirection="column"
      alignY="center"
      alignX="center"
      spacing="1u"
      padding="3u"
      textAlign="center"
    >
      {onRetry ? (
        <LoadError
          frame="none"
          title={<FormattedMessage {...messages.notificationLoadFailed} />}
          onRetry={onRetry}
        />
      ) : (
        <>
          <Title tagName="h2" typographyRole="section-title">
            <FormattedMessage {...messages.notificationUnavailableTitle} />
          </Title>
          <TypographyMuted>
            <FormattedMessage {...messages.notificationUnavailableDescription} />
          </TypographyMuted>
        </>
      )}
    </Box>
  );
}
