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
import type { ReactNode } from "react";

import { hasCapability, isWorkspaceOperatorRole } from "@/api/auth/policy";
import { isInVendorTeam } from "@/api/auth/vendor-access";
import { AppShellClient } from "@/components/app-shell/app-shell-client";
import { ConnectionProvider } from "@/components/app-shell/connection/connection-provider";
import { FollowedUploadsProvider } from "./uploads/followed-uploads";
import { SyncedLists } from "@/components/app-shell/synced-lists";
import { VendorShellClient } from "@/components/app-shell/vendor-shell-client";
import {
  evaluateWorkspaceFeatureFlags,
  getWorkspaceFeatureFlagEnabled,
  workspaceHarmoniaReadsFlag,
  workspaceQueryAgentRepliesFlag,
} from "@/lib/flags/workspace-flags";
import { HarmoniaProvider } from "@/lib/harmonia/harmonia-provider";
import { getTmsProviderConnection } from "@/lib/providers/jobs/tms-provider-live";
import {
  getStoredTmsUserConnectCta,
  type TmsUserConnectCta,
} from "@/lib/providers/credentials/tms-user-connection";
import { requireAppAuthContext } from "@/lib/workos/app-auth";
import { switchableWorkspaces } from "@/lib/workos/switchable-workspaces";
import { isVendorTeamManager } from "@/lib/workos/vendor-membership";
import { OrgTmsQueryProvider } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/_components/org-tms-query-provider";
import type { ActiveTmsProviderConnection } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/_hooks/use-active-tms-provider";

export type AppShellProps = {
  autumnConfigured?: boolean;
  children: ReactNode;
  organizationSlug: string;
};

export async function AppShell({
  autumnConfigured = false,
  children,
  organizationSlug,
}: AppShellProps) {
  // The frame wraps every page, so a vendor passes here; each page then decides for itself.
  const auth = await requireAppAuthContext({ organizationSlug, allowVendor: true });
  const activeOrganizationSlug = auth.activeOrganization.slug ?? organizationSlug;

  const fullName = [auth.sessionUser.firstName, auth.sessionUser.lastName]
    .filter(Boolean)
    .join(" ");
  const displayName = fullName || auth.sessionUser.email;

  const harmoniaReadsPromise = getWorkspaceFeatureFlagEnabled(workspaceHarmoniaReadsFlag, auth);
  const withHarmonia = (shell: ReactNode, enabled: boolean) => (
    <HarmoniaProvider
      enabled={enabled}
      userId={auth.user.localUserId}
      userName={fullName}
      sessionUserId={auth.sessionUser.id}
      organizationId={auth.activeOrganization.localOrganizationId}
    >
      <ConnectionProvider>
        <FollowedUploadsProvider>{shell}</FollowedUploadsProvider>
      </ConnectionProvider>
    </HarmoniaProvider>
  );

  if (isInVendorTeam(auth)) {
    const [isVendorManager, harmoniaReads] = await Promise.all([
      isVendorTeamManager({
        organizationId: auth.activeOrganization.localOrganizationId,
        userId: auth.user.localUserId,
      }),
      harmoniaReadsPromise,
    ]);
    return withHarmonia(
      <VendorShellClient
        activeOrganization={{ name: auth.activeOrganization.name, slug: activeOrganizationSlug }}
        isVendorManager={isVendorManager}
        isOnlyWorkspace={switchableWorkspaces(auth.organizations).length <= 1}
        user={{
          id: auth.user.localUserId,
          name: displayName,
          email: auth.sessionUser.email,
          avatarUrl: auth.sessionUser.profilePictureUrl ?? undefined,
        }}
      >
        <SyncedLists organizationSlug={organizationSlug} isVendor />
        {children}
      </VendorShellClient>,
      harmoniaReads,
    );
  }

  const workspaceFeatureFlags = await evaluateWorkspaceFeatureFlags(auth);
  const tmsUserConnectCtaPromise: Promise<TmsUserConnectCta | undefined> =
    workspaceFeatureFlags.externalTms && hasCapability(auth.membership.role, "jobs:read")
      ? getStoredTmsUserConnectCta({
          organizationId: auth.activeOrganization.localOrganizationId,
          userId: auth.user.localUserId,
        })
      : Promise.resolve({ showConnectCta: false });
  const providerConnectionPromise = (async (): Promise<ActiveTmsProviderConnection | null> => {
    // The same check as GET /tms-provider/connection: members read the provider's projects too.
    if (workspaceFeatureFlags.externalTms && hasCapability(auth.membership.role, "projects:read")) {
      try {
        return await getTmsProviderConnection(auth.activeOrganization.localOrganizationId);
      } catch (error) {
        console.error("[app-shell] Failed to prefetch TMS provider connection", {
          organizationId: auth.activeOrganization.localOrganizationId,
          error,
        });
      }
    }
    return null;
  })();
  const queryAgentRepliesPromise = hasCapability(auth.membership.role, "ai_actions:run")
    ? getWorkspaceFeatureFlagEnabled(workspaceQueryAgentRepliesFlag, auth)
    : Promise.resolve(false);
  const [tmsUserConnectCta, initialTmsProviderConnection, harmoniaReads, queryAgentReplies] =
    await Promise.all([
      tmsUserConnectCtaPromise,
      providerConnectionPromise,
      harmoniaReadsPromise,
      queryAgentRepliesPromise,
    ]);

  return withHarmonia(
    <AppShellClient
      activeOrganization={auth.activeOrganization}
      autumnConfigured={autumnConfigured}
      organizations={auth.organizations}
      tmsUserConnectCta={tmsUserConnectCta}
      showApiKeysLink
      showBillingLink={hasCapability(auth.membership.role, "billing:read")}
      showMembersLink={hasCapability(auth.membership.role, "workspace:read")}
      canInviteMembers={hasCapability(auth.membership.role, "members:invite")}
      canWriteProjects={hasCapability(auth.membership.role, "projects:write")}
      canManageGuidelines={hasCapability(auth.membership.role, "workspace:update")}
      capabilities={auth.capabilities}
      role={auth.membership.role}
      canAskAgentInQueries={
        queryAgentReplies && workspaceFeatureFlags.aiFeatures && !workspaceFeatureFlags.aiDisabled
      }
      canDeleteQueries={hasCapability(auth.membership.role, "write_back:translation")}
      canManageJobs={
        isWorkspaceOperatorRole(auth.membership.role) &&
        hasCapability(auth.membership.role, "jobs:write")
      }
      user={{
        id: auth.user.localUserId,
        name: displayName,
        email: auth.sessionUser.email,
        avatarUrl: auth.sessionUser.profilePictureUrl ?? undefined,
      }}
      workspaceFeatureFlags={workspaceFeatureFlags}
    >
      <OrgTmsQueryProvider
        organizationSlug={activeOrganizationSlug}
        initialTmsProviderConnection={initialTmsProviderConnection}
      >
        <SyncedLists organizationSlug={organizationSlug} />
        {children}
      </OrgTmsQueryProvider>
    </AppShellClient>,
    harmoniaReads,
  );
}
