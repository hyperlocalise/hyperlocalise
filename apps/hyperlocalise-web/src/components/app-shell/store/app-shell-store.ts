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
import { makeAutoObservable, observableRef } from "mobx";

import { ChatDockStore } from "@/components/app-shell/chat-dock/store/chat-dock-store";
import type { NavigationGroup } from "@/components/app-shell/navigation-config";
import {
  DISABLED_WORKSPACE_FEATURE_FLAGS,
  type WorkspaceFeatureFlagState,
} from "@/lib/flags/workos-flag-entities";

import { BreadcrumbStore } from "./breadcrumb-store";
import { HeaderActionsStore } from "./header-actions-store";
import { NavigationStore } from "./navigation-store";
import { SidebarStore } from "./sidebar-store";
import { TrailStore } from "./trail-store";

export class AppShellStore {
  sidebar: SidebarStore;
  navigation: NavigationStore;
  breadcrumb: BreadcrumbStore;
  headerActions: HeaderActionsStore;
  /** Outlives `resetPageScope`, because it is about the pages before the open one. */
  trail: TrailStore;
  chatDock: ChatDockStore;
  workspaceFeatureFlags: WorkspaceFeatureFlagState;
  /** Where the footer shows the progress of the open file. Null outside the content editor. */
  footerFileSlot: HTMLElement | null = null;

  constructor(
    defaultNavigationGroups: readonly NavigationGroup[],
    workspaceFeatureFlags: WorkspaceFeatureFlagState,
  ) {
    this.sidebar = new SidebarStore();
    this.navigation = new NavigationStore(defaultNavigationGroups);
    this.breadcrumb = new BreadcrumbStore();
    this.headerActions = new HeaderActionsStore();
    this.trail = new TrailStore();
    this.chatDock = new ChatDockStore();
    this.workspaceFeatureFlags = workspaceFeatureFlags;

    makeAutoObservable(
      this,
      {
        chatDock: false,
        footerFileSlot: observableRef,
      },
      { autoBind: true },
    );
  }

  /** Keeps the open pages in step after an admin switches AI off or on for the workspace. */
  setAiDisabled(aiDisabled: boolean) {
    this.workspaceFeatureFlags = { ...this.workspaceFeatureFlags, aiDisabled };
  }

  setFooterFileSlot(element: HTMLElement | null) {
    this.footerFileSlot = element;
  }

  resetPageScope() {
    this.breadcrumb.clearOverrides();
    this.headerActions.clearAll();
    this.navigation.clearCustomMode();
    this.sidebar.setForceCollapsed(false);
    this.sidebar.setPreferredOpen(null);
    this.chatDock.clearPageContext();
  }
}

export function createAppShellStore(
  defaultNavigationGroups: readonly NavigationGroup[],
  workspaceFeatureFlags: WorkspaceFeatureFlagState = DISABLED_WORKSPACE_FEATURE_FLAGS,
) {
  return new AppShellStore(defaultNavigationGroups, workspaceFeatureFlags);
}
