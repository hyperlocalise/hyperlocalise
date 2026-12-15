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
  Sidebar,
  SidebarContent,
  SidebarHeader,
  SidebarRail,
  useSidebar,
} from "@/components/ui/sidebar";

import { AppShellNavigation } from "./app-shell-navigation";
import { OrganizationSwitcher } from "./organization-switcher";

type OrganizationOption = {
  name: string;
  slug?: string | null;
};

/**
 * The workspace navigation down the left edge. On desktop it is a 64px icon rail between the
 * header and footer that the sidebar toggle widens to show labels. On small screens it opens as
 * a sheet that also holds the workspace switcher and the page's project or domain menu.
 */
export function AppShellRail({
  activeOrganization,
  organizations,
  organizationSlug,
  showMembersLink,
  canInviteMembers,
}: {
  activeOrganization: OrganizationOption;
  organizations: OrganizationOption[];
  organizationSlug: string;
  showMembersLink: boolean;
  canInviteMembers: boolean;
}) {
  const { isMobile } = useSidebar();

  return (
    <Sidebar
      variant="sidebar"
      collapsible="icon"
      className="group-data-[side=left]:border-e-0"
      style={
        isMobile
          ? undefined
          : {
              viewTransitionName: "app-shell-sidebar",
              top: "var(--app-shell-header-height)",
              bottom: "var(--app-shell-footer-height)",
              height: "auto",
            }
      }
    >
      {isMobile ? (
        <SidebarHeader className="h-14 shrink-0 justify-center border-b border-sidebar-border px-2 py-0">
          <OrganizationSwitcher
            activeOrganization={activeOrganization}
            organizations={organizations}
            showMembersLink={showMembersLink}
            canInviteMembers={canInviteMembers}
          />
        </SidebarHeader>
      ) : null}

      <SidebarContent className="gap-0 px-2 py-1.5 group-data-[collapsible=icon]:overflow-y-auto group-data-[collapsible=icon]:px-3.5">
        <AppShellNavigation
          organizationSlug={organizationSlug}
          scope={isMobile ? "all" : "global"}
        />
      </SidebarContent>

      <SidebarRail />
    </Sidebar>
  );
}
