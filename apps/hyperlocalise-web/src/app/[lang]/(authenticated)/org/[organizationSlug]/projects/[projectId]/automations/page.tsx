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
import { canUseWorkspaceAutomationAssistant } from "@/lib/agents/workspace-automation-assistant-access";
import { PlanFeaturePage } from "@/components/plan-feature-page/plan-feature-page";
import { autumnFeatureIds } from "@/lib/billing/autumn-ids";
import { getAutumnWorkspaceBooleanFeatureEnabled } from "@/lib/flags/workspace-flags";
import { requireAppAuthContext } from "@/lib/workos/app-auth";
import { generateAuthenticatedPageMetadata } from "@/lib/seo/authenticated-page-metadata";

import { AutomationsPageContent } from "../../../automations/_components/automations-page-content";

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }) {
  return generateAuthenticatedPageMetadata(params, "projectAutomations");
}

export default function ProjectAutomationsPage({
  params,
}: {
  params: Promise<{ organizationSlug: string; projectId: string }>;
}) {
  return <ProjectAutomationsPageLoader params={params} />;
}

async function ProjectAutomationsPageLoader({
  params,
}: {
  params: Promise<{ organizationSlug: string; projectId: string }>;
}) {
  const { organizationSlug, projectId } = await params;
  const auth = await requireAppAuthContext({ organizationSlug });
  const automationsEnabled = await getAutumnWorkspaceBooleanFeatureEnabled(
    autumnFeatureIds.automations,
    auth,
  );

  if (!automationsEnabled) {
    return <PlanFeaturePage feature="automations" organizationSlug={organizationSlug} />;
  }

  const assistantEnabled = await canUseWorkspaceAutomationAssistant(auth);

  return (
    <AutomationsPageContent
      organizationSlug={organizationSlug}
      projectId={projectId}
      assistantEnabled={assistantEnabled}
    />
  );
}
