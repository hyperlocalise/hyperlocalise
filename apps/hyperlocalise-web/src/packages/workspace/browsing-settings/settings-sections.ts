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
export const settingsNavItemIds = [
  "general",
  "project-templates",
  "job-templates",
  "custom-fields",
  "notification-emails",
  "activity-logs",
  "members",
  "sign-in",
  "integrations",
  "ai-engine",
  "domains",
  "hyperlab",
  "billing",
  "api-keys",
  "webhooks",
  "account",
  "preferences",
] as const;

export type SettingsNavItemId = (typeof settingsNavItemIds)[number];

export const settingsNavGroupIds = [
  "personal",
  "workspace",
  "integrations-features",
  "developer",
] as const;

export type SettingsNavGroupId = (typeof settingsNavGroupIds)[number];
