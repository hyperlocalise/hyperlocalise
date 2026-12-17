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
import { redirect, usePathname } from "next/navigation";
import { useIntl } from "react-intl";

import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { cn } from "@/lib/primitives/cn";
import { annotateNavigationByWorkspaceFlags } from "@/lib/flags/workspace-flag-navigation";
import { AppShellBreadcrumb } from "./app-shell-breadcrumb";
import { AppShellRail } from "./app-shell-rail";
import { AppShellScopedPanel } from "./app-shell-scoped-panel";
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
import { AppShellHeaderActions } from "./store/app-shell-header-actions";
import { AppShellSessionProvider } from "./store/app-shell-session-context";
import { AppShellStoreProvider } from "./store/app-shell-store-context";
import { SidebarStoreBridge } from "./store/sidebar-store-bridge";
import type { WorkspaceFeatureFlagState } from "@/lib/flags/workos-flag-entities";
import type { TmsUserConnectCta } from "@/lib/providers/credentials/tms-user-connection-shared";
import { useTmsUserConnectCta } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/_hooks/use-tms-user-connect-cta";
import { NavUser } from "./nav-user";
import { OrganizationSwitcher } from "./organization-switcher";
import { Separator } from "@/components/ui/separator";
import { AppShellFooter } from "./app-shell-footer";
import { UpdateAnnouncer } from "./update-announcer/update-announcer";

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
  canDeleteQueries?: boolean;
  /** Admins and localization managers act on many jobs at once from the jobs list. */
  canManageJobs?: boolean;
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
  canDeleteQueries = false,
  canManageJobs = false,
  user,
}: AppShellClientProps) {
  const intl = useIntl();
  const pathname = usePathname();
  const organizationSlug = activeOrganization.slug ?? "";
  const resolvedNavigationGroups = useMemo(
    () =>
      navigationGroups ??
      annotateNavigationByWorkspaceFlags(
        buildGlobalNavigationGroups(organizationSlug, intl),
        workspaceFeatureFlags,
      ),
    [intl, navigationGroups, organizationSlug, workspaceFeatureFlags],
  );
  const projectRoute = parseProjectRoute(pathname);
  const isContentEditorWorkspaceRoute = Boolean(parseContentEditorRoute(pathname));
  const knowledgeEnabled = workspaceFeatureFlags.knowledge;
  const isOrgSettingsRoute = isOrganizationSettingsPath(pathname);
  const tmsUserConnectQuery = useTmsUserConnectCta(organizationSlug, {
    enabled: workspaceFeatureFlags.externalTms && Boolean(organizationSlug),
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

  if (!workspaceFeatureFlags.externalTms && isExternalTmsRoute(pathname)) {
    redirect(`/org/${organizationSlug}/integrations`);
  }

  return (
    <AppShellSessionProvider
      canDeleteQueries={canDeleteQueries}
      canManageJobs={canManageJobs}
      currentUser={currentUser}
    >
      <AppShellStoreProvider
        key={`${organizationSlug}:${workspaceFeatureFlags.externalTms}`}
        defaultNavigationGroups={resolvedNavigationGroups}
        workspaceFeatureFlags={workspaceFeatureFlags}
      >
        {workspaceFeatureFlags.externalTms ? <TmsUserOAuthErrorToast /> : null}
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
          <header
            className="flex h-(--app-shell-header-height) shrink-0 items-center pe-4"
            style={{ viewTransitionName: "app-shell-header" }}
          >
            <div className="flex h-full w-16 shrink-0 items-center justify-center">
              <OrganizationSwitcher
                activeOrganization={activeOrganization}
                organizations={organizations}
                showMembersLink={showMembersLink}
                canInviteMembers={canInviteMembers}
                variant="header"
              />
            </div>
            <div className="flex h-full min-w-0 flex-1 items-center gap-3 px-3">
              <SidebarTrigger className="size-8" />
              <Separator
                orientation="vertical"
                className="data-vertical:h-4 data-vertical:self-auto"
              />
              <AppShellBreadcrumb organizationSlug={organizationSlug} />
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <AppShellHeaderActions />
              {workspaceFeatureFlags.externalTms &&
              resolvedTmsUserConnectCta.showConnectCta &&
              organizationSlug ? (
                <TmsUserConnectButton
                  organizationSlug={organizationSlug}
                  providerKind={resolvedTmsUserConnectCta.providerKind}
                  providerDisplayName={resolvedTmsUserConnectCta.providerDisplayName}
                  connectMethod={resolvedTmsUserConnectCta.connectMethod}
                />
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
            </div>
          </header>

          <div className="flex min-h-0 flex-1 pb-(--app-shell-footer-height)">
            <AppShellRail
              activeOrganization={activeOrganization}
              organizations={organizations}
              organizationSlug={organizationSlug}
              showMembersLink={showMembersLink}
              canInviteMembers={canInviteMembers}
            />

            <SidebarInset className="mx-2 my-1.5 min-h-0 min-w-0 flex-row overflow-hidden rounded-2xl border border-border bg-surface-raised shadow-raised md:ms-0 md:me-3">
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
            currentUser={organizationSlug ? currentUser : undefined}
          />
        </SidebarProvider>
      </AppShellStoreProvider>
    </AppShellSessionProvider>
  );
}
