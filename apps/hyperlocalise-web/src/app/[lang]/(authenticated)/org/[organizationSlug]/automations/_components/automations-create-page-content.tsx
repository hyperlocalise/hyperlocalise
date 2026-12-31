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
import { useExternalTmsEnabled } from "@/components/app-shell/store/app-shell-store-context";
import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useIntl } from "react-intl";

import { usePlanLimit } from "@/components/billing/use-plan-limits";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { buildAutomationsPath } from "@/components/app-shell/navigation-config";
import type { WorkspaceAutomationTemplate } from "@/lib/agents/workspace-automation-templates";
import { useOrgRouter } from "@/lib/navigation/use-org-router";
import {
  buildVisualWorkflowTemplate,
  type VisualWorkflowTemplateId,
} from "@/lib/visual-workflows/templates/visual-workflow-templates";

import type { AutomationWorkflowAccess } from "@/packages/automations/starting-automations/workflow-access";
import type { AutomationLinkRenderer } from "@/packages/automations/tracking-automations/tracked-automation";
import { AutomationsCreatePageView } from "./automations-create-page-view";
import { automationsCreatePageViewMessages } from "./automations-create-page-view.messages";
import { useAutomationAssistantStart } from "./use-automation-assistant-start";
import { createVisualWorkflowsApi } from "./visual-workflows-api";

const visualWorkflowsApi = createVisualWorkflowsApi();

function renderProductionAutomationLink({
  href,
  children,
  className,
}: Parameters<AutomationLinkRenderer>[0]) {
  return (
    <OrgNavLink href={href} className={className}>
      {children}
    </OrgNavLink>
  );
}

export function AutomationsCreatePageContent({
  organizationSlug,
  projectId,
  templates,
  assistantEnabled = false,
  workflowAccess,
  visualWorkflowsApi: injectedVisualWorkflowsApi = visualWorkflowsApi,
}: {
  organizationSlug: string;
  projectId?: string;
  templates: WorkspaceAutomationTemplate[];
  assistantEnabled?: boolean;
  workflowAccess: AutomationWorkflowAccess;
  visualWorkflowsApi?: Pick<typeof visualWorkflowsApi, "createVisualWorkflow">;
}) {
  const intl = useIntl();
  const router = useOrgRouter();
  const queryClient = useQueryClient();
  const assistant = useAutomationAssistantStart({
    organizationSlug,
    projectId,
    enabled: assistantEnabled,
  });

  const failure = useFailureNotice();
  const offersTms = useExternalTmsEnabled();

  const createWorkflow = useMutation({
    onMutate: failure.clear,
    mutationFn: (templateId: VisualWorkflowTemplateId | undefined) =>
      templateId
        ? injectedVisualWorkflowsApi.createVisualWorkflow(organizationSlug, {
            definition: buildVisualWorkflowTemplate(templateId, { projectId }),
          })
        : injectedVisualWorkflowsApi.createVisualWorkflow(organizationSlug),
    onSuccess: (workflow) => {
      void queryClient.invalidateQueries({ queryKey: ["visual-workflows", organizationSlug] });
      router.push(`${buildAutomationsPath(organizationSlug)}/visual-workflows/${workflow.id}`);
    },
    onError: (error) => {
      failure.show(
        intl.formatMessage(automationsCreatePageViewMessages.workflowCreateFailed),
        error,
      );
    },
  });

  return (
    <AutomationsCreatePageView
      organizationSlug={organizationSlug}
      projectId={projectId}
      templates={templates}
      automationLimit={usePlanLimit(organizationSlug, "automations")}
      assistant={assistant}
      workflowAccess={workflowAccess}
      offersTms={offersTms}
      // Stays busy after success too, while the canvas opens.
      creatingWorkflow={createWorkflow.isPending || createWorkflow.isSuccess}
      creatingTemplateId={createWorkflow.variables ?? null}
      createFailure={failure.notice}
      onCreateWorkflow={(templateId) => createWorkflow.mutate(templateId)}
      renderAutomationLink={renderProductionAutomationLink}
    />
  );
}
