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
import type { IssueNotificationType } from "@/lib/database/schema/issue-sheet";
import type { GoSvcInboxApi } from "@/lib/go-svc/go-svc-inbox-api";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-request";

import type { InboxIssueNotification } from "@/packages/inbox/browsing-inbox/inbox-notification";

/** As go-svc sends it. A kind the Inbox doesn't know yet fails the type check below. */
type StoredNotification = Omit<InboxIssueNotification, "type"> & { type: IssueNotificationType };

export type InboxNotificationsApi = {
  list(
    organizationSlug: string,
    options?: { unreadOnly?: boolean; limit?: number; offset?: number },
  ): Promise<{ notifications: InboxIssueNotification[]; total: number }>;
  unreadCount(organizationSlug: string): Promise<number>;
  markRead(
    organizationSlug: string,
    notificationId: string,
  ): Promise<{ id: string; readAt: string | null }>;
  markAllRead(organizationSlug: string): Promise<number>;
  /** Null when the notification does not exist, or its reader can no longer open what it is about. */
  getById(organizationSlug: string, notificationId: string): Promise<InboxIssueNotification | null>;
};

export function createInboxNotificationsApi(client: GoSvcInboxApi): InboxNotificationsApi {
  return {
    async list(organizationSlug, options = {}) {
      return client.listNotifications<StoredNotification>(organizationSlug, {
        limit: options.limit ?? 50,
        offset: options.offset ?? 0,
        ...(options.unreadOnly ? { unreadOnly: true } : {}),
      });
    },

    async unreadCount(organizationSlug) {
      const body = await client.unreadCount(organizationSlug);
      return body.unreadCount;
    },

    async markRead(organizationSlug, notificationId) {
      const body = await client.markNotificationRead<{ id: string; readAt: string | null }>(
        organizationSlug,
        notificationId,
      );
      return body.notification;
    },

    async markAllRead(organizationSlug) {
      const body = await client.markAllNotificationsRead(organizationSlug);
      return body.markedCount;
    },

    async getById(organizationSlug, notificationId) {
      try {
        const body = await client.getNotification<StoredNotification>(
          organizationSlug,
          notificationId,
        );
        return body.notification;
      } catch (error) {
        // 400: the id in the URL is not an id at all. 404: gone, or no longer the reader's to see.
        if (error instanceof GoSvcClientError && (error.status === 400 || error.status === 404)) {
          return null;
        }
        throw error;
      }
    },
  };
}

export {
  notificationsQueryKey,
  notificationsUnreadCountQueryKey,
} from "@/lib/notifications/inbox-query-keys";
