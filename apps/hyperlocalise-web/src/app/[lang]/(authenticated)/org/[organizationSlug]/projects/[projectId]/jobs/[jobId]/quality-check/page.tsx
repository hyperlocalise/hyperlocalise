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
import { generateAuthenticatedPageMetadata } from "@/lib/seo/authenticated-page-metadata";
import { requireAppAuthContext } from "@/lib/workos/app-auth";

import { QualityCheckPageContent } from "./_components/quality-check-page-content";

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }) {
  return generateAuthenticatedPageMetadata(params, "projectJobQualityCheck");
}

export default async function ProjectJobQualityCheckPage({
  params,
}: {
  params: Promise<{ organizationSlug: string; projectId: string; jobId: string }>;
}) {
  const { organizationSlug, projectId, jobId } = await params;
  // Open to vendors, who read the result of a check of their own task. go-svc decides who sees which
  // check, and the page has nothing without its answer.
  await requireAppAuthContext({ organizationSlug, allowVendor: true });
  return (
    <QualityCheckPageContent
      organizationSlug={organizationSlug}
      projectId={normalizeProjectId(projectId)}
      jobId={jobId}
    />
  );
}
