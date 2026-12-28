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
import {
  createDefaultWorkspaceAutomationFormState,
  createWorkspaceAutomationFormStateFromTemplate,
} from "@/lib/agents/workspace-automation-view-model";
import { getMergedWorkspaceAutomationTemplates } from "@/lib/agents/workspace-automation-templates.server";
import { autumnFeatureIds } from "@/lib/billing/autumn-ids";
import {
  evaluateWorkspaceFeatureFlags,
  getAutumnWorkspaceBooleanFeatureEnabled,
} from "@/lib/flags/workspace-flags";
import { requireAppAuthContext } from "@/lib/workos/app-auth";
import { generateAuthenticatedPageMetadata } from "@/lib/seo/authenticated-page-metadata";

import { AutomationsNewPageContent } from "../_components/automations-new-page-content";

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }) {
  return generateAuthenticatedPageMetadata(params, "automationNew");
}

export default function NewAutomationPage({
  params,
  searchParams,
}: {
  params: Promise<{ organizationSlug: string }>;
  searchParams: Promise<{ template?: string }>;
}) {
  return <NewAutomationPageLoader params={params} searchParams={searchParams} />;
}

async function NewAutomationPageLoader({
  params,
  searchParams,
}: {
  params: Promise<{ organizationSlug: string }>;
  searchParams: Promise<{ template?: string }>;
}) {
  const { organizationSlug } = await params;
  const { template } = await searchParams;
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
  const templates = getMergedWorkspaceAutomationTemplates();
  const initialForm = template
    ? (createWorkspaceAutomationFormStateFromTemplate(template, templates) ??
      createDefaultWorkspaceAutomationFormState())
    : createDefaultWorkspaceAutomationFormState();

  return (
    <AutomationsNewPageContent
      organizationSlug={organizationSlug}
      initialForm={initialForm}
      knowledgeAvailable={flags.knowledge}
      assistantEnabled={assistantEnabled}
      startsFromTemplate={Boolean(template)}
    />
  );
}
