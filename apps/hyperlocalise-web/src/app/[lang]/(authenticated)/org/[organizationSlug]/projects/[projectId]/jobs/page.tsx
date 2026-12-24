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
import { normalizeProjectId } from "@/lib/projects/identity/project-id";
import { requireAppAuthContext } from "@/lib/workos/app-auth";

import { JobsPageContent } from "../../../jobs/_components/jobs-page-content";

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }) {
  return generateAuthenticatedPageMetadata(params, "projectJobs");
}

export default function ProjectJobsPage({
  params,
}: {
  params: Promise<{ organizationSlug: string; projectId: string }>;
}) {
  return <ProjectJobsPageLoader params={params} />;
}

async function ProjectJobsPageLoader({
  params,
}: {
  params: Promise<{ organizationSlug: string; projectId: string }>;
}) {
  const { organizationSlug, projectId: rawProjectId } = await params;
  // Next.js leaves the colons of `ext:{provider}:{project}` encoded.
  const projectId = normalizeProjectId(rawProjectId);
  await requireAppAuthContext({ organizationSlug });

  return <JobsPageContent organizationSlug={organizationSlug} projectId={projectId} />;
}
