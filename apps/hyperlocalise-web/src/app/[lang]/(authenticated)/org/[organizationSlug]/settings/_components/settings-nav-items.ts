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
import {
  ArticleIcon,
  ClockIcon,
  CreditCardIcon,
  FlaskIcon,
  FolderIcon,
  GlobeIcon,
  KeyIcon,
  PlugIcon,
  ShareNetworkIcon,
  SlidersHorizontalIcon,
  UserIcon,
  UsersIcon,
} from "@phosphor-icons/react";
import { UnicornIcon } from "@/components/unicorn-icon/unicorn-icon";

import type { SettingsNavGroupId, SettingsNavItemId } from "./settings-nav-config";
import { settingsNavMessages as messages } from "./settings-nav.messages";

export const settingsGroupMessages = {
  personal: messages.personalGroup,
  workspace: messages.workspaceGroup,
  "integrations-features": messages.integrationsFeaturesGroup,
  developer: messages.developerGroup,
} as const satisfies Record<SettingsNavGroupId, typeof messages.workspaceGroup>;

/** The name and icon of each settings page, for the settings menu and the command menu. */
export const settingsItemIcons = {
  account: UserIcon,
  preferences: SlidersHorizontalIcon,
  general: ClockIcon,
  members: UsersIcon,
  "project-templates": FolderIcon,
  "job-templates": ArticleIcon,
  billing: CreditCardIcon,
  "activity-logs": ClockIcon,
  integrations: PlugIcon,
  "ai-engine": UnicornIcon,
  domains: GlobeIcon,
  hyperlab: FlaskIcon,
  "api-keys": KeyIcon,
  webhooks: ShareNetworkIcon,
} satisfies Record<SettingsNavItemId, typeof UserIcon>;

export const settingsItemMessages = {
  general: messages.general,
  "project-templates": messages.projectTemplates,
  "job-templates": messages.jobTemplates,
  members: messages.members,
  integrations: messages.integrations,
  "ai-engine": messages.aiEngine,
  domains: messages.domains,
  hyperlab: messages.hyperlab,
  billing: messages.billing,
  "activity-logs": messages.activityLogs,
  account: messages.account,
  preferences: messages.preferences,
  "api-keys": messages.apiKeys,
  webhooks: messages.webhooks,
} as const satisfies Record<SettingsNavItemId, typeof messages.general>;
