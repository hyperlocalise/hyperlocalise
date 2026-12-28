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

/** Every list of notifications starts with this key, so refreshing it refreshes them all. */
export function notificationsQueryKey(organizationSlug: string) {
  return ["issue-notifications", organizationSlug] as const;
}

export function notificationsUnreadCountQueryKey(organizationSlug: string) {
  return ["issue-notifications-unread-count", organizationSlug] as const;
}
