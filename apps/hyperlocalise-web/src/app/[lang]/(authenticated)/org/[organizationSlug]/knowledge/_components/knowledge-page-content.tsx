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
import { buildOrganizationPath } from "@/components/app-shell/navigation-config";
import { GuidelineDocumentsSection } from "./guideline-documents-section";
import { WorkspacePageShell } from "../../_components/workspace-resource-shared";

export function KnowledgePageContent({
  organizationSlug,
  projectId,
  canUpdateKnowledgeMemory,
}: {
  organizationSlug: string;
  projectId?: string;
  canUpdateKnowledgeMemory: boolean;
}) {
  const uploadHref = projectId
    ? `${buildOrganizationPath(organizationSlug, "knowledge/upload")}?project=${encodeURIComponent(projectId)}`
    : buildOrganizationPath(organizationSlug, "knowledge/upload");
  // Project-scoped guidelines are retired; project pages are readonly and
  // creation flows through the org upload page with the project preselected.
  // Writers still get the upload link; only the document list is readonly.
  const canUpdate = projectId ? false : canUpdateKnowledgeMemory;

  return (
    <WorkspacePageShell data-testid="page-guidelines">
      <GuidelineDocumentsSection
        organizationSlug={organizationSlug}
        projectId={projectId}
        canUpdate={canUpdate}
        canAssignGuideline={Boolean(projectId && canUpdateKnowledgeMemory)}
        createGuidelineHref={canUpdateKnowledgeMemory ? uploadHref : undefined}
      />
    </WorkspacePageShell>
  );
}
