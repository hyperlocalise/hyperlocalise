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
import { notFound } from "next/navigation";

import { isWorkspaceOperatorRole } from "@/api/auth/policy";
import { visualWorkflowIdParamSchema } from "@/api/routes/visual-workflow/visual-workflow.schema";
import { PlanFeaturePage } from "@/components/plan-feature-page/plan-feature-page";
import { canUseWorkspaceAutomationAssistant } from "@/lib/agents/workspace-automation-assistant-access";
import { autumnFeatureIds } from "@/lib/billing/autumn-ids";
import { getAutumnWorkspaceBooleanFeatureEnabled } from "@/lib/flags/workspace-flags";
import {
  getVisualWorkflowById,
  getVisualWorkflowProjectName,
} from "@/lib/visual-workflows/visual-workflows";
import { getVisualWorkflowTestSetup } from "@/lib/visual-workflows/visual-workflow-test-setup";
import { requireAppAuthContext } from "@/lib/workos/app-auth";
import { generateAuthenticatedPageMetadata } from "@/lib/seo/authenticated-page-metadata";

import { VisualWorkflowEditorPageContent } from "../../_components/visual-workflow-editor-page-content";

// The workflow is read here, so the browser must not show an earlier copy.
export const unstable_dynamicStaleTime = 0;

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }) {
  return generateAuthenticatedPageMetadata(params, "visualWorkflowDetail");
}

export default function VisualWorkflowEditorPage({
  params,
  searchParams,
}: {
  params: Promise<{ organizationSlug: string; visualWorkflowId: string }>;
  searchParams: Promise<{ run?: string | string[] }>;
}) {
  return <VisualWorkflowEditorPageLoader params={params} searchParams={searchParams} />;
}

async function VisualWorkflowEditorPageLoader({
  params,
  searchParams,
}: {
  params: Promise<{ organizationSlug: string; visualWorkflowId: string }>;
  searchParams: Promise<{ run?: string | string[] }>;
}) {
  const { organizationSlug, visualWorkflowId } = await params;
  const { run } = await searchParams;
  const auth = await requireAppAuthContext({ organizationSlug });
  const [automationsEnabled, visualWorkflowsEnabled, assistantEnabled] = await Promise.all([
    getAutumnWorkspaceBooleanFeatureEnabled(autumnFeatureIds.automations, auth),
    getAutumnWorkspaceBooleanFeatureEnabled(autumnFeatureIds.automationWorkflow, auth),
    canUseWorkspaceAutomationAssistant(auth),
  ]);

  if (!automationsEnabled) {
    return <PlanFeaturePage feature="automations" organizationSlug={organizationSlug} />;
  }

  if (!visualWorkflowsEnabled) {
    notFound();
  }

  if (!isWorkspaceOperatorRole(auth.membership.role)) {
    notFound();
  }

  if (!visualWorkflowIdParamSchema.safeParse({ visualWorkflowId }).success) {
    notFound();
  }

  const workflow = await getVisualWorkflowById({
    organizationId: auth.activeOrganization.localOrganizationId,
    visualWorkflowId,
  });

  if (!workflow || workflow.status === "archived") {
    notFound();
  }

  const [projectName, testSetup] = await Promise.all([
    assistantEnabled && workflow.projectId
      ? getVisualWorkflowProjectName({
          organizationId: auth.activeOrganization.localOrganizationId,
          projectId: workflow.projectId,
        })
      : null,
    getVisualWorkflowTestSetup({
      organizationId: auth.activeOrganization.localOrganizationId,
      visualWorkflowId,
    }),
  ]);

  return (
    <VisualWorkflowEditorPageContent
      assistantEnabled={assistantEnabled}
      organizationSlug={organizationSlug}
      projectName={projectName}
      workflow={workflow}
      testSetup={testSetup}
      runId={typeof run === "string" ? run : undefined}
    />
  );
}
