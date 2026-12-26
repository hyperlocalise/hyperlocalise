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
import { http, HttpResponse } from "msw";

import type { InboxNotification } from "@/packages/inbox/following-updates/inbox-updates";

/** Answers like go-svc. What a story marks as read stays read until it is shown again. */
export function inboxHandlers(initial: readonly InboxNotification[]) {
  let notifications = [...initial];
  const read = (isRead: (id: string) => boolean) => {
    const readAt = new Date().toISOString();
    notifications = notifications.map((item) => (isRead(item.id) ? { ...item, readAt } : item));
  };
  return [
    http.get("*/v1/orgs/:slug/notifications", () =>
      HttpResponse.json({ notifications, total: notifications.length }),
    ),
    http.get("*/v1/orgs/:slug/notifications/unread-count", () =>
      HttpResponse.json({ unreadCount: notifications.filter(({ readAt }) => !readAt).length }),
    ),
    http.post("*/v1/orgs/:slug/notifications/read-all", () => {
      read(() => true);
      return HttpResponse.json({ markedCount: notifications.length });
    }),
    http.post("*/v1/orgs/:slug/notifications/:id/read", ({ params }) => {
      read((id) => id === params.id);
      return HttpResponse.json({ notification: { id: params.id } });
    }),
    http.get("*/v1/orgs/:slug/notification-preferences", () =>
      HttpResponse.json({ preferences: { emailEnabled: true, emailFormat: "immediate" } }),
    ),
  ];
}
