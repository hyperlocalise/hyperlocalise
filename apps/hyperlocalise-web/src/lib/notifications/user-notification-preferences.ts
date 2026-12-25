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
import type {
  NotificationGroup,
  ProjectNotificationLevel,
  UserNotificationEmailFormat,
} from "@/lib/database/schema/issue-sheet";

export type UserNotificationPreferences = {
  emailEnabled: boolean;
  emailFormat: UserNotificationEmailFormat;
  /** Whether to hear about tasks the person can claim. On unless turned off. */
  availableTasks?: boolean;
  /** Groups turned off in the Inbox, in email and in Slack. Left out of a save, they stay as they are. */
  inboxOff?: NotificationGroup[];
  emailOff?: NotificationGroup[];
  slackOff?: NotificationGroup[];
};

/** As go-svc answers it: with the projects of the workspace that someone hears less of. */
export type WorkspaceNotificationPreferences = UserNotificationPreferences & {
  projectLevels?: Record<string, ProjectNotificationLevel>;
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
