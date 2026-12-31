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

import type { OrganizationCapability } from "@/api/auth/policy";
import type {
  SettingsNavGroupId,
  SettingsNavItemId,
} from "@/packages/workspace/browsing-settings/settings-sections";
import { stripAppLocalePrefix } from "@/components/app-shell/navigation-config";

export type SettingsNavItemConfig = {
  id: SettingsNavItemId;
  href: string;
  /** Any one of these shows the item. */
  requiredCapability?: OrganizationCapability | readonly OrganizationCapability[];
};

export type SettingsNavGroupConfig = {
  id: SettingsNavGroupId;
  items: readonly SettingsNavItemConfig[];
};

export const settingsNavGroups: readonly SettingsNavGroupConfig[] = [
  {
    id: "personal",
    items: [
      { id: "account", href: "account" },
      { id: "preferences", href: "preferences" },
    ],
  },
  {
    id: "workspace",
    items: [
      { id: "general", href: "" },
      { id: "members", href: "members" },
      { id: "sign-in", href: "sign-in", requiredCapability: "workspace:manage" },
      {
        id: "project-templates",
        href: "project-templates",
        requiredCapability: "projects:read",
      },
      {
        id: "job-templates",
        href: "job-templates",
        requiredCapability: "projects:read",
      },
      { id: "custom-fields", href: "custom-fields", requiredCapability: "projects:read" },
      {
        id: "notification-emails",
        href: "notification-emails",
        requiredCapability: "workspace:update",
      },
      { id: "billing", href: "billing", requiredCapability: "billing:read" },
      { id: "activity-logs", href: "activity-logs", requiredCapability: "activity_logs:read" },
    ],
  },
  {
    id: "integrations-features",
    items: [
      {
        id: "integrations",
        href: "integrations",
        // Everyone who approves translations connects their own Linear account there.
        requiredCapability: ["integrations:read", "reviews:approve"],
      },
      { id: "ai-engine", href: "ai-engine" },
      { id: "domains", href: "domains" },
      { id: "hyperlab", href: "hyperlab", requiredCapability: "experiments:read" },
    ],
  },
  {
    id: "developer",
    items: [
      { id: "api-keys", href: "api-keys" },
      { id: "webhooks", href: "webhooks", requiredCapability: "api_keys:read" },
    ],
  },
];

export function buildSettingsItemHref(organizationSlug: string, href: string) {
  if (href.startsWith("/")) {
    return `/org/${organizationSlug}${href}`;
  }
  return href ? `/org/${organizationSlug}/settings/${href}` : `/org/${organizationSlug}/settings`;
}

export function filterVisibleSettingsNavGroups(
  groups: readonly SettingsNavGroupConfig[],
  capabilities: readonly OrganizationCapability[],
): SettingsNavGroupConfig[] {
  return groups.flatMap((group) => {
    const items = group.items.filter((item) => {
      if (!item.requiredCapability) {
        return true;
      }
      return [item.requiredCapability]
        .flat()
        .some((capability) => capabilities.includes(capability));
    });

    if (items.length === 0) {
      return [];
    }

    return [{ ...group, items }];
  });
}

export function resolveActiveSettingsNavItem(
  pathname: string | null,
  organizationSlug: string,
): SettingsNavItemId {
  const normalizedPath = stripAppLocalePrefix(pathname);
  const settingsRoot = `/org/${organizationSlug}/settings`;
  const orgRoot = `/org/${organizationSlug}`;

  if (
    normalizedPath.startsWith(`${settingsRoot}/members`) ||
    normalizedPath.startsWith(`${settingsRoot}/teams`)
  ) {
    return "members";
  }

  if (
    normalizedPath.startsWith(`${settingsRoot}/integrations`) ||
    normalizedPath.startsWith(`${orgRoot}/integrations`)
  ) {
    return "integrations";
  }

  if (
    normalizedPath.startsWith(`${settingsRoot}/ai-engine`) ||
    normalizedPath.startsWith(`${orgRoot}/ai-engine`)
  ) {
    return "ai-engine";
  }

  if (
    normalizedPath.startsWith(`${settingsRoot}/domains`) ||
    normalizedPath.startsWith(`${settingsRoot}/linked-domains`) ||
    normalizedPath === `${orgRoot}/domains` ||
    normalizedPath.startsWith(`${orgRoot}/domains/`)
  ) {
    return "domains";
  }

  if (
    normalizedPath.startsWith(`${settingsRoot}/hyperlab`) ||
    normalizedPath.startsWith(`${orgRoot}/hyperlab`)
  ) {
    return "hyperlab";
  }

  if (normalizedPath === settingsRoot) {
    return "general";
  }

  if (normalizedPath.startsWith(`${settingsRoot}/sign-in`)) {
    return "sign-in";
  }

  if (normalizedPath.startsWith(`${settingsRoot}/project-templates`)) {
    return "project-templates";
  }

  if (normalizedPath.startsWith(`${settingsRoot}/job-templates`)) {
    return "job-templates";
  }

  if (normalizedPath.startsWith(`${settingsRoot}/custom-fields`)) {
    return "custom-fields";
  }

  if (normalizedPath.startsWith(`${settingsRoot}/notification-emails`)) {
    return "notification-emails";
  }

  if (normalizedPath.startsWith(`${settingsRoot}/billing`)) {
    return "billing";
  }

  if (normalizedPath.startsWith(`${settingsRoot}/activity-logs`)) {
    return "activity-logs";
  }

  if (normalizedPath.startsWith(`${settingsRoot}/account`)) {
    return "account";
  }

  if (normalizedPath.startsWith(`${settingsRoot}/preferences`)) {
    return "preferences";
  }

  if (normalizedPath.startsWith(`${settingsRoot}/api-keys`)) {
    return "api-keys";
  }

  if (normalizedPath.startsWith(`${settingsRoot}/webhooks`)) {
    return "webhooks";
  }

  return "general";
}
