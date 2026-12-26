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
import { generateAuthenticatedPageMetadata } from "@/lib/seo/authenticated-page-metadata";
import { hasCapability } from "@/api/auth/policy";
import { normalizeProjectId } from "@/lib/projects/identity/project-id";
import { requireAppAuthContext } from "@/lib/workos/app-auth";

import { ProjectOverviewPageContent } from "./_components/project-overview-page-content";

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }) {
  return generateAuthenticatedPageMetadata(params, "projectOverview");
}

export default function ProjectOverviewPage({
  params,
}: {
  params: Promise<{ organizationSlug: string; projectId: string }>;
}) {
  return <ProjectOverviewPageLoader params={params} />;
}

async function ProjectOverviewPageLoader({
  params,
}: {
  params: Promise<{ organizationSlug: string; projectId: string }>;
}) {
  const { organizationSlug, projectId: rawProjectId } = await params;
  // Next.js leaves the colons of `ext:{provider}:{project}` encoded.
  const projectId = normalizeProjectId(rawProjectId);
  const auth = await requireAppAuthContext({ organizationSlug });

  return (
    <ProjectOverviewPageContent
      organizationSlug={organizationSlug}
      projectId={projectId}
      canEdit={hasCapability(auth.membership.role, "projects:write")}
      canReview={hasCapability(auth.membership.role, "reviews:approve")}
    />
  );
}
