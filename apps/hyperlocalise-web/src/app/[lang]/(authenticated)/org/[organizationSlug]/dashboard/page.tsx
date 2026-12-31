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
import { autumnFeatureIds } from "@/lib/billing/autumn-ids";
import { getAutumnWorkspaceBooleanFeatureEnabled } from "@/lib/flags/workspace-flags";
import { pageAccess } from "../_components/page-access";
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
  const viewer = pageAccess.dashboard(auth.membership.role);

  return (
    <DashboardPageContent
      organizationSlug={organizationSlug}
      userId={auth.user.localUserId}
      automationsEnabled={hasAutomations && viewer.canManageJobs}
      queriesEnabled={hasQueries}
      viewer={viewer}
    />
  );
}
