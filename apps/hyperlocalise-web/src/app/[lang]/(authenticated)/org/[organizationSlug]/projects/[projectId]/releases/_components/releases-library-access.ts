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
import { redirect } from "next/navigation";

import { buildProjectPath } from "@/components/app-shell/navigation-config";
import { getWorkspaceFeatureFlagEnabled, workspaceHyperlabFlag } from "@/lib/flags/workspace-flags";
import { requireAppAuthContext } from "@/lib/workos/app-auth";

import { decodeProjectId, resolveReleasesAccess } from "./releases-access";

/**
 * Checks that this member can open a shared Hyperlab item from a project's Releases. Without
 * access, the library tab explains why, so this sends them there.
 */
export async function requireReleasesLibraryAccess(
  params: { organizationSlug: string; projectId: string },
  resource: "audiences" | "flags",
) {
  const { organizationSlug } = params;
  const projectId = decodeProjectId(params.projectId);
  const auth = await requireAppAuthContext({ organizationSlug });
  const access = resolveReleasesAccess({
    projectId,
    role: auth.membership.role,
    hyperlabFeatureEnabled: await getWorkspaceFeatureFlagEnabled(workspaceHyperlabFlag, auth),
  });
  if (access.kind !== "ready" || access.hyperlab !== "enabled") {
    redirect(`${buildProjectPath(organizationSlug, projectId, "releases")}?tab=${resource}`);
  }
  return { organizationSlug, projectId, canWrite: access.canManageExperiments };
}
