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
import {
  evaluateWorkspaceFeatureFlags,
  getAutumnWorkspaceBooleanFeatureEnabled,
} from "@/lib/flags/workspace-flags";
import { requireAppAuthContext } from "@/lib/workos/app-auth";
import { generateAuthenticatedPageMetadata } from "@/lib/seo/authenticated-page-metadata";

import { AutomationDetailPageContent } from "../_components/automation-detail-page-content";

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }) {
  return generateAuthenticatedPageMetadata(params, "automationDetail");
}

export default function AutomationDetailPage({
  params,
}: {
  params: Promise<{ organizationSlug: string; automationId: string }>;
}) {
  return <AutomationDetailPageLoader params={params} />;
}

async function AutomationDetailPageLoader({
  params,
}: {
  params: Promise<{ organizationSlug: string; automationId: string }>;
}) {
  const { organizationSlug, automationId } = await params;
  const auth = await requireAppAuthContext({ organizationSlug });
  const automationsEnabled = await getAutumnWorkspaceBooleanFeatureEnabled(
    autumnFeatureIds.automations,
    auth,
  );

  if (!automationsEnabled) {
    return <PlanFeaturePage feature="automations" organizationSlug={organizationSlug} />;
  }

  const [flags, assistantEnabled] = await Promise.all([
    evaluateWorkspaceFeatureFlags(auth),
    canUseWorkspaceAutomationAssistant(auth),
  ]);

  return (
    <AutomationDetailPageContent
      organizationSlug={organizationSlug}
      automationId={automationId}
      knowledgeAvailable={flags.knowledge}
      assistantEnabled={assistantEnabled}
    />
  );
}
