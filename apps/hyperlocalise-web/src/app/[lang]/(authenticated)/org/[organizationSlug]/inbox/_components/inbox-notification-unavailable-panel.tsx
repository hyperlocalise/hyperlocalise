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

import { Button } from "@/components/ui/button";
import { TypographyH4, TypographyMuted } from "@/components/ui/typography";

import { inboxNotificationsMessages as messages } from "./inbox-notifications.messages";

/**
 * The notification in the URL cannot be shown: it is gone, or its reader lost access to what it is
 * about. With `onRetry`, loading it failed and may work the next time.
 */
export function InboxNotificationUnavailablePanel({ onRetry }: { onRetry?: () => void }) {
  const intl = useIntl();
  const title = onRetry ? messages.notificationLoadFailed : messages.notificationUnavailableTitle;

  return (
    <section
      aria-label={intl.formatMessage(title)}
      className="flex h-full min-h-0 flex-1 flex-col items-center justify-center gap-2 p-6 text-center"
    >
      {onRetry ? (
        <>
          <TypographyMuted>
            <FormattedMessage {...messages.notificationLoadFailed} />
          </TypographyMuted>
          <Button type="button" variant="outline" size="sm" onClick={onRetry}>
            <FormattedMessage {...messages.retryNotificationLoad} />
          </Button>
        </>
      ) : (
        <>
          <TypographyH4>
            <FormattedMessage {...messages.notificationUnavailableTitle} />
          </TypographyH4>
          <TypographyMuted>
            <FormattedMessage {...messages.notificationUnavailableDescription} />
          </TypographyMuted>
        </>
      )}
    </section>
  );
}
