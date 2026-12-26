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
import { isProjectMutationAllowed } from "@/api/auth/capability-guards";
import { hasCapability, isWorkspaceOperatorRole } from "@/api/auth/policy";
import { redirect } from "next/navigation";
import { buildProjectPath } from "@/components/app-shell/navigation-config";
import { requireAppAuthContext } from "@/lib/workos/app-auth";
import { generateAuthenticatedPageMetadata } from "@/lib/seo/authenticated-page-metadata";

import { ProjectSettingsPageContent } from "./_components/project-settings-page-content";

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }) {
  return generateAuthenticatedPageMetadata(params, "projectSettings");
}

/** Project CDN distributions moved from Settings to Releases; keep old deep links working. */
const FORMER_CDN_SECTION = "cdn";
/** Repository syncs moved from Settings to the Sync page. */
const FORMER_SYNC_SECTION = "sync";

export default function ProjectSettingsPage({
  params,
  searchParams,
}: {
  params: Promise<{ organizationSlug: string; projectId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return <ProjectSettingsPageLoader params={params} searchParams={searchParams} />;
}

async function ProjectSettingsPageLoader({
  params,
  searchParams,
}: {
  params: Promise<{ organizationSlug: string; projectId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { organizationSlug, projectId } = await params;
  const { section } = await searchParams;
  if (section === FORMER_SYNC_SECTION) {
    redirect(buildProjectPath(organizationSlug, projectId, "sync"));
  }
  if (section === FORMER_CDN_SECTION) {
    redirect(`${buildProjectPath(organizationSlug, projectId, "releases")}?tab=distributions`);
  }
  const auth = await requireAppAuthContext({ organizationSlug });

  return (
    <ProjectSettingsPageContent
      organizationSlug={organizationSlug}
      projectId={projectId}
      canManageCatBehavior={isWorkspaceOperatorRole(auth.membership.role)}
      canManageSync={isProjectMutationAllowed(auth.membership.role)}
      canManageQueries={hasCapability(auth.membership.role, "projects:write")}
    />
  );
}
