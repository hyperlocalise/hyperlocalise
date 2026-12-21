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
import { getWorkspaceFeatureFlagEnabled, workspaceHyperlabFlag } from "@/lib/flags/workspace-flags";
import { generateAuthenticatedPageMetadata } from "@/lib/seo/authenticated-page-metadata";
import { requireAppAuthContext } from "@/lib/workos/app-auth";

import { resolveReleasesAccess } from "./_components/releases-access";
import { ReleasesOverviewPageContent } from "./_components/releases-overview-page-content";

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }) {
  return generateAuthenticatedPageMetadata(params, "projectReleases");
}

export default function ProjectReleasesPage({
  params,
}: {
  params: Promise<{ organizationSlug: string; projectId: string }>;
}) {
  return <ProjectReleasesLoader params={params} />;
}

async function ProjectReleasesLoader({
  params,
}: {
  params: Promise<{ organizationSlug: string; projectId: string }>;
}) {
  const { organizationSlug, projectId: rawProjectId } = await params;
  const projectId = decodeProjectId(rawProjectId);
  const auth = await requireAppAuthContext({ organizationSlug });
  const hyperlabFeatureEnabled = await getWorkspaceFeatureFlagEnabled(workspaceHyperlabFlag, auth);

  return (
    <ReleasesOverviewPageContent
      organizationSlug={organizationSlug}
      projectId={projectId}
      access={resolveReleasesAccess({
        projectId,
        role: auth.membership.role,
        hyperlabFeatureEnabled,
      })}
    />
  );
}

/** Encoded external TMS ids (`ext:provider:id`) may still be percent-encoded in the segment. */
function decodeProjectId(value: string) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}
