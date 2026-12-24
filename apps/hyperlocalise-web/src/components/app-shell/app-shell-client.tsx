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
import { useMemo, type CSSProperties, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { useIntl } from "react-intl";

import { Box } from "@/components/ui/layout/box";
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import {
  COMMAND_MENU_SHORTCUT,
  CommandMenuTrigger,
} from "@/components/ui/command-menu/command-menu";
import { CommandMenuProvider } from "@/components/ui/command-menu/command-menu-context";
import { cn } from "@/lib/primitives/cn";
import { annotateNavigationByWorkspaceFlags } from "@/lib/flags/workspace-flag-navigation";
import { AppShellBreadcrumb } from "./app-shell-breadcrumb";
import { AppShellCommandMenu } from "./app-shell-command-menu";
import { AppShellRail } from "./app-shell-rail";
import { AppShellScopedPanel } from "./app-shell-scoped-panel";
import { AppShellShortcuts } from "./app-shell-shortcuts";
import { TmsUserConnectButton } from "./tms-user-connect-button";
import { TmsUserOAuthErrorToast } from "./tms-user-oauth-error-toast";
import {
  buildGlobalNavigationGroups,
  isOrganizationSettingsPath,
  parseProjectRoute,
  parseContentEditorRoute,
  type NavigationGroup,
} from "./navigation-config";
import { AppShellHeaderActions } from "./store/app-shell-header-actions";
import { AppShellSessionProvider } from "./store/app-shell-session-context";
import { AppShellStoreProvider } from "./store/app-shell-store-context";
import { SidebarStoreBridge } from "./store/sidebar-store-bridge";
import type { OrganizationCapability } from "@/api/auth/policy";
import type { WorkspaceFeatureFlagState } from "@/lib/flags/workos-flag-entities";
import type { TmsUserConnectCta } from "@/lib/providers/credentials/tms-user-connection-shared";
import { useTmsUserConnectCta } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/_hooks/use-tms-user-connect-cta";
import { InboxBell } from "./inbox-bell/inbox-bell";
import { NavUser } from "./nav-user";
import { OrganizationSwitcher } from "./organization-switcher";
import { Separator } from "@/components/ui/separator";
import { AppShellFooter } from "./app-shell-footer";
import { UpdateAnnouncer } from "./update-announcer/update-announcer";

const NO_CAPABILITIES: readonly OrganizationCapability[] = [];

type AppShellClientProps = {
  autumnConfigured?: boolean;
  children: ReactNode;
  navigationGroups?: readonly NavigationGroup[];
  workspaceFeatureFlags: WorkspaceFeatureFlagState;
  activeOrganization: {
    name: string;
    slug?: string | null;
  };
  organizations: Array<{
    name: string;
    slug?: string | null;
  }>;
  tmsUserConnectCta?: TmsUserConnectCta;
  showApiKeysLink?: boolean;
  showBillingLink?: boolean;
  showMembersLink?: boolean;
  canInviteMembers?: boolean;
  canWriteProjects?: boolean;
  /** Admins and localization managers; the Guideline pages are closed to everyone else. */
  canManageGuidelines?: boolean;
  canAskAgentInQueries?: boolean;
  canDeleteQueries?: boolean;
  /** Admins and localization managers act on many jobs at once from the jobs list. */
  canManageJobs?: boolean;
  /** Decides which settings pages and create commands the command menu has. */
  capabilities?: readonly OrganizationCapability[];
  user: {
    id: string;
    name: string;
    email: string;
    avatarUrl?: string;
  };
};

export function AppShellClient({
  autumnConfigured = false,
  children,
  navigationGroups,
  workspaceFeatureFlags,
  activeOrganization,
  organizations,
  tmsUserConnectCta = { showConnectCta: false },
  showApiKeysLink = false,
  showBillingLink = false,
  showMembersLink = false,
  canInviteMembers = false,
  canWriteProjects = false,
  canManageGuidelines = false,
  canAskAgentInQueries = false,
  canDeleteQueries = false,
  canManageJobs = false,
  capabilities = NO_CAPABILITIES,
  user,
}: AppShellClientProps) {
  const intl = useIntl();
  const pathname = usePathname();
  const organizationSlug = activeOrganization.slug ?? "";
  const resolvedNavigationGroups = useMemo(
    () =>
      navigationGroups ??
      annotateNavigationByWorkspaceFlags(
        buildGlobalNavigationGroups(organizationSlug, intl, {
          showGuideline: canManageGuidelines,
        }),
        workspaceFeatureFlags,
      ),
    [canManageGuidelines, intl, navigationGroups, organizationSlug, workspaceFeatureFlags],
  );
  const projectRoute = parseProjectRoute(pathname);
  const isContentEditorWorkspaceRoute = Boolean(parseContentEditorRoute(pathname));
  // The editor uses the same keys to find context, so there the menu opens from its button.
  const commandMenuShortcut = isContentEditorWorkspaceRoute ? null : COMMAND_MENU_SHORTCUT;
  const knowledgeEnabled = workspaceFeatureFlags.knowledge;
  const isOrgSettingsRoute = isOrganizationSettingsPath(pathname);
  const tmsUserConnectQuery = useTmsUserConnectCta(organizationSlug, {
    enabled: Boolean(organizationSlug),
    initialData: tmsUserConnectCta,
  });
  const resolvedTmsUserConnectCta = tmsUserConnectQuery.data ?? tmsUserConnectCta;
  const currentUser = useMemo(
    () => ({
      avatarUrl: user.avatarUrl ?? null,
      email: user.email,
      name: user.name,
    }),
    [user.avatarUrl, user.email, user.name],
  );

  return (
    <AppShellSessionProvider
      canAskAgentInQueries={canAskAgentInQueries}
      canDeleteQueries={canDeleteQueries}
      canManageGuidelines={canManageGuidelines}
      canManageJobs={canManageJobs}
      currentUser={currentUser}
    >
      <AppShellStoreProvider
        defaultNavigationGroups={resolvedNavigationGroups}
        workspaceFeatureFlags={workspaceFeatureFlags}
      >
        <CommandMenuProvider storageKey={organizationSlug}>
          <TmsUserOAuthErrorToast />
          <SidebarProvider
            defaultOpen={false}
            style={
              {
                "--app-shell-header-height": "2.75rem",
                "--app-shell-plan-footer-height": "calc(2.25rem + env(safe-area-inset-bottom))",
                "--app-shell-footer-height":
                  "calc(var(--app-shell-plan-footer-height) + var(--app-shell-dock-height, 0px))",
                // The raised panel sits 6px below the header and above the footer, with a 1px border.
                "--app-shell-content-height":
                  "calc(100svh - var(--app-shell-header-height) - var(--app-shell-footer-height) - 0.75rem - 2px)",
                "--sidebar-width": "15rem",
                "--sidebar-width-icon": "4rem",
              } as CSSProperties
            }
            className="h-svh max-h-svh flex-col overflow-hidden bg-sidebar text-foreground"
          >
            <SidebarStoreBridge />
            <header className="flex h-(--app-shell-header-height) shrink-0 items-center pe-4">
              <div className="flex h-full w-16 shrink-0 items-center justify-center">
                <OrganizationSwitcher
                  activeOrganization={activeOrganization}
                  organizations={organizations}
                  showMembersLink={showMembersLink}
                  canInviteMembers={canInviteMembers}
                  variant="header"
                />
              </div>
              <Box
                display="flex"
                height="full"
                minWidth="0"
                flexSize="grow"
                alignY="center"
                spacing="1.5u"
                paddingX="1.5u"
              >
                <SidebarTrigger className="size-8" />
                <Separator orientation="vertical" length="short" />
                <AppShellBreadcrumb organizationSlug={organizationSlug} />
              </Box>
              <Box display="flex" flexSize="fixed" alignY="center" spacing="1u">
                <AppShellHeaderActions />
                <CommandMenuTrigger shortcut={commandMenuShortcut} />
                {resolvedTmsUserConnectCta.showConnectCta && organizationSlug ? (
                  <TmsUserConnectButton
                    organizationSlug={organizationSlug}
                    providerKind={resolvedTmsUserConnectCta.providerKind}
                    providerDisplayName={resolvedTmsUserConnectCta.providerDisplayName}
                    connectMethod={resolvedTmsUserConnectCta.connectMethod}
                  />
                ) : null}
                {organizationSlug ? (
                  <InboxBell organizationSlug={organizationSlug} audience="member" />
                ) : null}
                <NavUser
                  organizationSlug={activeOrganization.slug ?? ""}
                  showApiKeysLink={showApiKeysLink}
                  showBillingLink={showBillingLink}
                  showMembersLink={showMembersLink}
                  user={{
                    name: user.name,
                    email: user.email,
                    avatar: user.avatarUrl ?? "",
                  }}
                />
              </Box>
            </header>

            <div className="flex min-h-0 flex-1 pb-(--app-shell-footer-height)">
              <AppShellRail
                activeOrganization={activeOrganization}
                organizations={organizations}
                organizationSlug={organizationSlug}
                showMembersLink={showMembersLink}
                canInviteMembers={canInviteMembers}
              />

              <SidebarInset
                tagName="div"
                className="mx-2 my-1.5 min-h-0 min-w-0 flex-row overflow-hidden rounded-2xl border border-border bg-surface-raised shadow-raised md:ms-0 md:me-3"
              >
                <AppShellScopedPanel organizationSlug={organizationSlug} />
                <div
                  className={cn(
                    "flex min-h-0 min-w-0 flex-1 flex-col",
                    isOrgSettingsRoute
                      ? "overflow-hidden"
                      : "overflow-y-auto px-4 py-4 sm:px-6 lg:px-8",
                  )}
                >
                  {children}
                </div>
              </SidebarInset>
            </div>

            <UpdateAnnouncer organizationSlug={organizationSlug} userId={user.id} />

            <AppShellFooter
              organizationSlug={organizationSlug}
              projectId={projectRoute?.projectId ?? null}
              showPlan={showBillingLink && autumnConfigured}
              showGlossaryGuidance={isContentEditorWorkspaceRoute}
              showIssueGuidance={isContentEditorWorkspaceRoute}
              showGuideline={knowledgeEnabled && isContentEditorWorkspaceRoute}
              showStyleGuide={!knowledgeEnabled && isContentEditorWorkspaceRoute}
              canWriteProjects={canWriteProjects}
              canManageGuidelines={canManageGuidelines}
              currentUser={organizationSlug ? currentUser : undefined}
            />
            <AppShellShortcuts
              navigationGroups={resolvedNavigationGroups}
              commandMenuShortcut={commandMenuShortcut}
              isContentEditor={isContentEditorWorkspaceRoute}
            />
            <AppShellCommandMenu
              organizationSlug={organizationSlug}
              navigationGroups={resolvedNavigationGroups}
              workspaceFeatureFlags={workspaceFeatureFlags}
              canManageGuidelines={canManageGuidelines}
              capabilities={capabilities}
              shortcut={commandMenuShortcut}
            />
          </SidebarProvider>
        </CommandMenuProvider>
      </AppShellStoreProvider>
    </AppShellSessionProvider>
  );
}
