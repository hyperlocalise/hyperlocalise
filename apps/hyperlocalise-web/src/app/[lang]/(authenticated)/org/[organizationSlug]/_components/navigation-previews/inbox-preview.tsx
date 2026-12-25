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
import { createElement } from "react";
import { useQuery } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";

import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import {
  HoverPreviewNote,
  HoverPreviewRow,
  HoverPreviewSection,
  HoverPreviewSkeleton,
} from "@/components/ui/hover-preview";
import { IconTile } from "@/components/ui/icon-tile";
import { RelativeTime } from "@/components/ui/relative-time";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { displayTimeZone } from "@/lib/time-zone/calendar-day";

import { buildInboxIndexItems } from "@/packages/inbox/browsing-inbox/inbox-list-grouping";
import { notificationPreviewText } from "@/packages/inbox/browsing-inbox/inbox-notification-preview";
import {
  groupInboxIndexItems,
  notificationAsOfNow,
  sectionInboxRows,
  stripTitleLocaleSuffix,
} from "@/packages/inbox/browsing-inbox/inbox-list-grouping";
import {
  getNotificationListItemVisual,
  INBOX_ICON_TILE_TONES,
} from "@/packages/inbox/browsing-inbox/inbox-list-item-visuals";
import {
  createInboxNotificationsApi,
  notificationsQueryKey,
} from "../../inbox/_components/inbox-notifications-api";
import { inboxNotificationsMessages } from "@/packages/inbox/browsing-inbox/inbox-notifications.messages";
import { navigationPreviewsMessages as messages } from "./navigation-previews.messages";
import { PREVIEW_ROW_LIMIT, PREVIEW_STALE_TIME_MS } from "./preview-limits";

/** Updates about one task share a row, so this many leaves enough rows after grouping. */
const UNREAD_FETCH_LIMIT = 20;

/**
 * Unread notifications, in the order of the bell: what needs the reader, then the newest. Conversations have no unread state, so they stay on the page.
 */
export function InboxPreview({ organizationSlug }: { organizationSlug: string }) {
  const intl = useIntl();
  const { client: goSvcClient } = useGoSvcClient();
  const unreadQuery = useQuery({
    // Under the Inbox's own key, so marking something read refreshes this too.
    queryKey: [...notificationsQueryKey(organizationSlug), "unread-preview"],
    staleTime: PREVIEW_STALE_TIME_MS,
    queryFn: () =>
      createInboxNotificationsApi(goSvcClient.inbox).list(organizationSlug, {
        unreadOnly: true,
        limit: UNREAD_FETCH_LIMIT,
      }),
  });

  if (!unreadQuery.data) {
    return unreadQuery.isError ? (
      <HoverPreviewNote>
        <FormattedMessage {...messages.loadFailed} />
      </HoverPreviewNote>
    ) : (
      <HoverPreviewSkeleton label={intl.formatMessage(messages.loading)} />
    );
  }

  const { notifications, total } = unreadQuery.data;
  if (notifications.length === 0) {
    return (
      <HoverPreviewNote>
        <FormattedMessage {...messages.inboxClear} />
      </HoverPreviewNote>
    );
  }

  const rows = sectionInboxRows(
    groupInboxIndexItems(buildInboxIndexItems([], notifications)),
    displayTimeZone(intl),
  ).flatMap((section) => section.rows);
  return (
    <HoverPreviewSection
      label={<FormattedMessage {...messages.unread} />}
      count={intl.formatNumber(total)}
    >
      {rows.slice(0, PREVIEW_ROW_LIMIT).map((row) => {
        if (row.kind !== "notification") return null;
        const notification = notificationAsOfNow(row.notification);
        const visual = getNotificationListItemVisual(notification.type, intl);
        const actorName =
          notification.actor?.displayName || intl.formatMessage(inboxNotificationsMessages.someone);
        return (
          <HoverPreviewRow
            key={notification.id}
            render={
              <OrgNavLink
                href={`/org/${organizationSlug}/inbox/notifications/${notification.id}`}
              />
            }
            icon={
              <IconTile
                size="2xs"
                shape="circle"
                tone={INBOX_ICON_TILE_TONES[visual.tone]}
                label={visual.typeIconLabel}
              >
                {createElement(visual.typeIcon, { size: 12, weight: "bold" })}
              </IconTile>
            }
            title={stripTitleLocaleSuffix(
              notification.payload.issueTitle,
              notification.payload.targetLocales ?? [],
            )}
            detail={notificationPreviewText(notification, actorName, intl)}
            meta={
              <RelativeTime value={notification.createdAt} format="compact" showTooltip={false} />
            }
          />
        );
      })}
    </HoverPreviewSection>
  );
}
