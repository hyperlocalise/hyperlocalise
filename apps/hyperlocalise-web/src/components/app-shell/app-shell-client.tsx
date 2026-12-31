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
import { useMemo, type ReactNode } from "react";
import { redirect, usePathname } from "next/navigation";
import { useIntl } from "react-intl";

import { Box } from "@/components/ui/layout/box";
import { PageActionsArea } from "@/components/ui/page-actions";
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
  isExternalTmsRoute,
  parseProjectRoute,
  parseContentEditorRoute,
  type NavigationGroup,
} from "./navigation-config";
import { AppConnectionSign, ConnectionGate } from "./connection/connection-provider";
import { AppUploadsSign } from "./uploads/followed-uploads";
import { AppShellHeaderActions } from "./store/app-shell-header-actions";
import { AppShellRoleProvider } from "./store/app-shell-role-context";
import { AppShellSessionProvider } from "./store/app-shell-session-context";
import { AppShellStoreProvider } from "./store/app-shell-store-context";
import { PageTrail } from "./page-trail";
import { PageTransition, useIsJustOpened } from "./page-transition";
import { SidebarStoreBridge } from "./store/sidebar-store-bridge";
import type { OrganizationCapability } from "@/api/auth/policy";
import type { OrganizationMembershipRole } from "@/lib/database/types";
import type { WorkspaceFeatureFlagState } from "@/lib/flags/workos-flag-entities";
import type { TmsUserConnectCta } from "@/lib/providers/credentials/tms-user-connection-shared";
import { useTmsUserConnectCta } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/_hooks/use-tms-user-connect-cta";
import { InboxBell } from "./inbox-bell/inbox-bell";
import { NavUser } from "./nav-user";
import { OrganizationSwitcher } from "./organization-switcher";
import { Separator } from "@/components/ui/separator";
import { AppShellFooter } from "./app-shell-footer";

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
  /** Left out when the browser has to ask. */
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
  /** Lets a page show in its own loading state before the server has answered. */
  role?: OrganizationMembershipRole;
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
  tmsUserConnectCta,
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
  role,
  user,
}: AppShellClientProps) {
  const intl = useIntl();
  const pathname = usePathname();
  const isJustOpened = useIsJustOpened();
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
  // Settings pages bring their own menu, padding and scrolling.
  const isSettingsRoute =
    isOrganizationSettingsPath(pathname) || projectRoute?.section === "settings";
  const tmsUserConnectQuery = useTmsUserConnectCta(organizationSlug, {
    enabled: workspaceFeatureFlags.externalTms && Boolean(organizationSlug),
    initialData: tmsUserConnectCta,
  });
  const resolvedTmsUserConnectCta = tmsUserConnectQuery.data;
  const currentUser = useMemo(
    () => ({
      id: user.id,
      avatarUrl: user.avatarUrl ?? null,
      email: user.email,
      name: user.name,
    }),
    [user.avatarUrl, user.email, user.id, user.name],
  );

  if (!workspaceFeatureFlags.externalTms && isExternalTmsRoute(pathname)) {
    redirect(`/org/${organizationSlug}/integrations?from=tms`);
  }

  return (
    <AppShellSessionProvider
      workspaceName={activeOrganization.name}
      canAskAgentInQueries={canAskAgentInQueries}
      canDeleteQueries={canDeleteQueries}
      canManageGuidelines={canManageGuidelines}
      canManageJobs={canManageJobs}
      canWriteProjects={canWriteProjects}
      currentUser={currentUser}
    >
      <AppShellStoreProvider
        key={`${organizationSlug}:${workspaceFeatureFlags.externalTms}`}
        defaultNavigationGroups={resolvedNavigationGroups}
        workspaceFeatureFlags={workspaceFeatureFlags}
      >
        <CommandMenuProvider storageKey={organizationSlug}>
          {workspaceFeatureFlags.externalTms ? <TmsUserOAuthErrorToast /> : null}
          <SidebarProvider
            defaultOpen={false}
            layout="window"
            measures={{
              "--app-shell-header-height": "2.75rem",
              "--app-shell-plan-footer-height": "calc(2.25rem + env(safe-area-inset-bottom))",
              "--app-shell-footer-height":
                "calc(var(--app-shell-plan-footer-height) + var(--app-shell-dock-height, 0px))",
              // The raised panel sits 6px below the header and above the footer, with a 1px border.
              "--app-shell-content-height":
                "calc(100svh - var(--app-shell-header-height) - var(--app-shell-footer-height) - 0.75rem - 2px)",
            }}
          >
            <SidebarStoreBridge />
            {/* Before the page, whose lists ask it what they showed. */}
            <PageTrail userId={user.id} />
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
                <SidebarTrigger />
                <Separator orientation="vertical" length="short" />
                <AppShellBreadcrumb organizationSlug={organizationSlug} />
              </Box>
              <Box display="flex" flexSize="fixed" alignY="center" spacing="1u">
                <AppConnectionSign />
                <AppUploadsSign />
                <AppShellHeaderActions />
                <CommandMenuTrigger shortcut={commandMenuShortcut} />
                {workspaceFeatureFlags.externalTms &&
                resolvedTmsUserConnectCta?.showConnectCta &&
                organizationSlug ? (
                  <Box hideBelow="small">
                    <TmsUserConnectButton
                      organizationSlug={organizationSlug}
                      providerKind={resolvedTmsUserConnectCta.providerKind}
                      providerDisplayName={resolvedTmsUserConnectCta.providerDisplayName}
                      connectMethod={resolvedTmsUserConnectCta.connectMethod}
                      pipesProvider={resolvedTmsUserConnectCta.pipesProvider}
                    />
                  </Box>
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
                    id: user.id,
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

              <SidebarInset tagName="div" layout="panel">
                <AppShellScopedPanel organizationSlug={organizationSlug} />
                <ConnectionGate navigationGroups={resolvedNavigationGroups}>
                  <PageActionsArea>
                    <PageTransition>
                      <div
                        data-just-opened={isJustOpened || undefined}
                        data-page-scroll={isSettingsRoute ? undefined : ""}
                        className={cn(
                          "flex min-h-0 min-w-0 flex-1 flex-col",
                          isSettingsRoute
                            ? "overflow-hidden"
                            : // Room for the bar of selected rows, so focus never lands behind it.
                              "overflow-y-auto px-4 py-4 has-data-[slot=selection-bar]:scroll-pb-24 sm:px-6 lg:px-8",
                        )}
                      >
                        <AppShellRoleProvider value={role ?? null}>{children}</AppShellRoleProvider>
                      </div>
                    </PageTransition>
                  </PageActionsArea>
                </ConnectionGate>
              </SidebarInset>
            </div>

            <AppShellFooter
              organizationSlug={organizationSlug}
              showPlan={showBillingLink && autumnConfigured}
              isContentEditor={isContentEditorWorkspaceRoute}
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
