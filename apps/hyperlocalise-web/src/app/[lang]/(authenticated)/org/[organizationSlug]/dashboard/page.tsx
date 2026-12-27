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
import { hasCapability, isWorkspaceOperatorRole } from "@/api/auth/policy";
import { autumnFeatureIds } from "@/lib/billing/autumn-ids";
import { getAutumnWorkspaceBooleanFeatureEnabled } from "@/lib/flags/workspace-flags";
import { requireAppAuthContext } from "@/lib/workos/app-auth";
import { generateAuthenticatedPageMetadata } from "@/lib/seo/authenticated-page-metadata";

import { DashboardPageContent } from "./_components/dashboard-page-content";

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }) {
  return generateAuthenticatedPageMetadata(params, "dashboard");
}

export default function OrganizationDashboardPage({
  params,
}: {
  params: Promise<{ organizationSlug: string }>;
}) {
  return <OrganizationDashboardPageContent params={params} />;
}

async function OrganizationDashboardPageContent({
  params,
}: {
  params: Promise<{ organizationSlug: string }>;
}) {
  const { organizationSlug } = await params;
  const auth = await requireAppAuthContext({ organizationSlug });
  const [hasAutomations, hasQueries] = await Promise.all([
    getAutumnWorkspaceBooleanFeatureEnabled(autumnFeatureIds.automations, auth),
    getAutumnWorkspaceBooleanFeatureEnabled(autumnFeatureIds.queriesBoard, auth),
  ]);
  const { role } = auth.membership;

  return (
    <DashboardPageContent
      organizationSlug={organizationSlug}
      userId={auth.user.localUserId}
      automationsEnabled={hasAutomations && isWorkspaceOperatorRole(role)}
      queriesEnabled={hasQueries}
      viewer={{
        isContributor: role === "translator" || role === "reviewer",
        canManageJobs: isWorkspaceOperatorRole(role),
        canCreateProject: hasCapability(role, "projects:create"),
        canAddContent: hasCapability(role, "projects:write"),
        canInviteMembers: hasCapability(role, "members:invite"),
        canImportLanguageAssets:
          hasCapability(role, "memories:write") && hasCapability(role, "glossaries:write"),
      }}
    />
  );
}
