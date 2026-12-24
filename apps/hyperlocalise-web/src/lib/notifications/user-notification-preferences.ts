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
import type { UserNotificationEmailFormat } from "@/lib/database/schema/issue-sheet";

export type UserNotificationPreferences = {
  emailEnabled: boolean;
  emailFormat: UserNotificationEmailFormat;
  /** Whether to hear about tasks the person can claim. On unless turned off. */
  availableTasks?: boolean;
};

/** For someone who has no saved settings: accounts made before new ones started with email on. */
export const DEFAULT_USER_NOTIFICATION_PREFERENCES: UserNotificationPreferences = {
  emailEnabled: false,
  emailFormat: "digest",
  availableTasks: true,
};

/** Saved for every new account. Keep the same as `syncSessionUser` in go-svc. */
export const NEW_ACCOUNT_EMAIL_PREFERENCES = {
  emailEnabled: true,
  emailFormat: "digest",
} as const satisfies Partial<UserNotificationPreferences>;
