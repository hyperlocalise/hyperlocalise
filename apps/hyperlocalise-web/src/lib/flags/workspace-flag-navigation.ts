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
import type { NavigationGroup, NavigationItem } from "@/components/app-shell/navigation-config";

import {
  WORKSPACE_AUTOMATIONS_FLAG,
  WORKSPACE_AUTOMATION_WORKFLOW_FLAG,
  WORKSPACE_DOMAIN_SEARCH_DATA_FLAG,
  WORKSPACE_GLOSSARY_SEARCH_FLAG,
  WORKSPACE_KNOWLEDGE_FLAG,
  WORKSPACE_QUERIES_BOARD_FLAG,
  WORKSPACE_UX_AUDIT_FLAG,
  WORKSPACE_VISUAL_MOCK_FLAG,
  type WorkspaceFeatureFlagState,
} from "./workos-flag-entities";

function workspaceFlagEnabledByKey(flags: WorkspaceFeatureFlagState): Record<string, boolean> {
  return {
    [WORKSPACE_AUTOMATIONS_FLAG]: flags.automations,
    [WORKSPACE_KNOWLEDGE_FLAG]: flags.knowledge,
    [WORKSPACE_VISUAL_MOCK_FLAG]: flags.visualMock,
    [WORKSPACE_AUTOMATION_WORKFLOW_FLAG]: flags.visualWorkflows,
    [WORKSPACE_QUERIES_BOARD_FLAG]: flags.queriesBoard,
    [WORKSPACE_DOMAIN_SEARCH_DATA_FLAG]: flags.domainSearchData,
    [WORKSPACE_GLOSSARY_SEARCH_FLAG]: flags.glossarySearch,
    [WORKSPACE_UX_AUDIT_FLAG]: flags.uxAudit,
  };
}

/**
 * Pages of features that aren't released. Without the flag their item is left out, where other
 * items stay as a preview of what a plan adds.
 */
const UNRELEASED_FLAGS: ReadonlySet<string> = new Set([WORKSPACE_UX_AUDIT_FLAG]);

function annotateNavigationItems(
  items: readonly NavigationItem[],
  enabledByKey: Record<string, boolean>,
): readonly NavigationItem[] {
  return items
    .filter(
      ({ featureFlagKey }) =>
        !featureFlagKey || !UNRELEASED_FLAGS.has(featureFlagKey) || enabledByKey[featureFlagKey],
    )
    .map((item) => annotateNavigationItemWithWorkspaceFlags(item, enabledByKey));
}

function annotateNavigationItemWithWorkspaceFlags(
  item: NavigationItem,
  enabledByKey: Record<string, boolean>,
): NavigationItem {
  if (!item.featureFlagKey || !(item.featureFlagKey in enabledByKey)) {
    return item;
  }

  const enabled = enabledByKey[item.featureFlagKey] ?? false;
  if (enabled) {
    return { ...item, preview: false };
  }

  return { ...item, preview: true };
}

export function annotateNavigationItemsWithWorkspaceFlags(
  items: readonly NavigationItem[],
  flags: WorkspaceFeatureFlagState,
): readonly NavigationItem[] {
  return annotateNavigationItems(items, workspaceFlagEnabledByKey(flags));
}

export function annotateNavigationByWorkspaceFlags(
  groups: readonly NavigationGroup[],
  flags: WorkspaceFeatureFlagState,
): readonly NavigationGroup[] {
  const enabledByKey = workspaceFlagEnabledByKey(flags);

  return groups.map((group) => ({
    ...group,
    items: annotateNavigationItems(group.items, enabledByKey),
  }));
}

export function groupPreviewNavigationGroups(
  groups: readonly NavigationGroup[],
  tryLabel: string,
): readonly NavigationGroup[] {
  const previewItems: NavigationItem[] = [];
  const remainingGroups = groups
    .map((group) => {
      const items = group.items.filter((item) => {
        if (item.preview) {
          previewItems.push(item);
          return false;
        }

        return true;
      });

      return { ...group, items };
    })
    .filter((group) => group.items.length > 0);

  if (previewItems.length === 0) {
    return remainingGroups;
  }

  return [...remainingGroups, { label: tryLabel, items: previewItems }];
}

/** @deprecated Use annotateNavigationItemsWithWorkspaceFlags — kept for tests during migration. */
export function filterNavigationItemsByWorkspaceFlags(
  items: readonly NavigationItem[],
  flags: WorkspaceFeatureFlagState,
): readonly NavigationItem[] {
  const enabledByKey = workspaceFlagEnabledByKey(flags);
  return items.filter((item) => {
    if (!item.featureFlagKey) {
      return true;
    }

    if (!(item.featureFlagKey in enabledByKey)) {
      return true;
    }

    return enabledByKey[item.featureFlagKey] ?? false;
  });
}

/** @deprecated Use annotateNavigationByWorkspaceFlags — kept for tests during migration. */
export function filterNavigationByWorkspaceFlags(
  groups: readonly NavigationGroup[],
  flags: WorkspaceFeatureFlagState,
): readonly NavigationGroup[] {
  const enabledByKey = workspaceFlagEnabledByKey(flags);

  return groups
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => {
        if (!item.featureFlagKey) {
          return true;
        }

        if (!(item.featureFlagKey in enabledByKey)) {
          return true;
        }

        return enabledByKey[item.featureFlagKey] ?? false;
      }),
    }))
    .filter((group) => group.items.length > 0);
}
