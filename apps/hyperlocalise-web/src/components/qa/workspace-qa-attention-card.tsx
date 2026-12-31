"use client";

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
import { OrgNavLink } from "@/components/app-shell/org-nav-link";

import { buildOrganizationPath, buildProjectPath } from "@/components/app-shell/navigation-config";
import { useWorkspaceQaReports } from "@/lib/qa/use-workspace-qa-reports";
import { summarizeQaAttention } from "@/packages/qa/following-scans/qa-attention";
import { QaAttentionCard } from "@/packages/qa/following-scans/qa-attention-card";

/** `QaAttentionCard` with the latest reports of the workspace, or of one project. */
export function WorkspaceQaAttentionCard({
  organizationSlug,
  projectId,
}: {
  organizationSlug: string;
  projectId?: string;
}) {
  const reportsQuery = useWorkspaceQaReports(organizationSlug);
  return (
    <QaAttentionCard
      attention={summarizeQaAttention(reportsQuery.data?.reports, projectId)}
      scope={projectId ? "project" : "workspace"}
      reviewLink={
        <OrgNavLink
          href={
            projectId
              ? buildProjectPath(organizationSlug, projectId, "qa")
              : buildOrganizationPath(organizationSlug, "qa")
          }
        />
      }
    />
  );
}
