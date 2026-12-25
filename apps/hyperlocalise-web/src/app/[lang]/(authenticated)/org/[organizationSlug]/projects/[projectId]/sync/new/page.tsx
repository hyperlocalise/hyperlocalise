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
import { isWorkspaceOperatorRole } from "@/api/auth/policy";
import { redirect } from "next/navigation";

import { buildProjectPath } from "@/components/app-shell/navigation-config";
import { normalizeProjectId } from "@/lib/projects/identity/project-id";
import { parseProviderProjectId } from "@/lib/providers/jobs/tms-provider-resource-id";
import { generateAuthenticatedPageMetadata } from "@/lib/seo/authenticated-page-metadata";
import { requireAppAuthContext } from "@/lib/workos/app-auth";

import { ProjectSyncPageContent } from "../_components/project-sync-page-content";

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }) {
  return generateAuthenticatedPageMetadata(params, "projectSync");
}

/** The Sync page with the dialog for a new repository sync open. */
export default function NewProjectRepositorySyncPage({
  params,
}: {
  params: Promise<{ organizationSlug: string; projectId: string }>;
}) {
  return <NewProjectRepositorySyncPageLoader params={params} />;
}

async function NewProjectRepositorySyncPageLoader({
  params,
}: {
  params: Promise<{ organizationSlug: string; projectId: string }>;
}) {
  const { organizationSlug, projectId: rawProjectId } = await params;
  const projectId = normalizeProjectId(rawProjectId);
  const auth = await requireAppAuthContext({ organizationSlug });
  // The content of a project in another TMS comes from there.
  if (parseProviderProjectId(projectId)) {
    redirect(buildProjectPath(organizationSlug, projectId, "files"));
  }
  const canManage = isProjectMutationAllowed(auth.membership.role);
  if (!canManage) {
    redirect(buildProjectPath(organizationSlug, projectId, "sync"));
  }

  return (
    <ProjectSyncPageContent
      organizationSlug={organizationSlug}
      projectId={projectId}
      canManage={canManage}
      canManageWorkspace={isWorkspaceOperatorRole(auth.membership.role)}
      isAddingSync
    />
  );
}
