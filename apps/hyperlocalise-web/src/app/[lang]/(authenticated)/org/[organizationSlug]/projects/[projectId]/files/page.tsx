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
import { normalizeProjectId } from "@/lib/projects/identity/project-id";
import { pageAccess } from "../../../_components/page-access";
import { requireAppAuthContext } from "@/lib/workos/app-auth";
import { generateAuthenticatedPageMetadata } from "@/lib/seo/authenticated-page-metadata";

import { ProjectFilesPageContent } from "./_components/project-files-page-content";

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }) {
  return generateAuthenticatedPageMetadata(params, "projectFiles");
}

export default function ProjectFilesPage({
  params,
}: {
  params: Promise<{ organizationSlug: string; projectId: string }>;
}) {
  return <ProjectFilesPageLoader params={params} />;
}

async function ProjectFilesPageLoader({
  params,
}: {
  params: Promise<{ organizationSlug: string; projectId: string }>;
}) {
  const { organizationSlug, projectId: rawProjectId } = await params;
  // Next.js leaves the colons of a TMS project's id encoded, and go-svc knows no such project.
  const projectId = normalizeProjectId(rawProjectId);
  const auth = await requireAppAuthContext({ organizationSlug });

  return (
    <ProjectFilesPageContent
      organizationSlug={organizationSlug}
      projectId={projectId}
      {...pageAccess.projectFiles(auth.membership.role)}
    />
  );
}
