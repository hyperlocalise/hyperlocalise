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
import { FlowArrowIcon } from "@phosphor-icons/react";
import { useMemo, type ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { buildAutomationsPath } from "@/components/app-shell/navigation-config";
import { MissingPlanFeature } from "@/components/billing/plan-button";
import { Box } from "@/components/ui/layout/box";
import { PageHeader } from "@/components/ui/page-header";
import { PageShell } from "@/components/ui/page-shell";
import { PlanLimitedAction, type PlanLimitProps } from "@/components/ui/plan-limit";
import { Section } from "@/components/ui/section";
import type { WorkspaceAutomationTemplate } from "@/lib/agents/workspace-automation-templates";
import {
  RECOMMENDED_VISUAL_WORKFLOW_TEMPLATE_ID,
  TMS_VISUAL_WORKFLOW_TEMPLATE_IDS,
  VISUAL_WORKFLOW_TEMPLATE_IDS,
  type VisualWorkflowTemplateId,
} from "@/lib/visual-workflows/templates/visual-workflow-templates";
import { AutomationBuildCards } from "@/packages/automations/starting-automations/automation-build-cards";
import { AutomationTemplates } from "@/packages/automations/starting-automations/automation-templates";
import type { AutomationWorkflowAccess } from "@/packages/automations/starting-automations/workflow-access";
import type { AutomationLinkRenderer } from "@/packages/automations/tracking-automations/tracked-automation";

import { AutomationAssistantPrompt } from "./automation-assistant-prompt";
import { toAutomationTemplate } from "./automation-template-icons";
import { automationsCreatePageViewMessages as messages } from "./automations-create-page-view.messages";
import {
  defaultRenderAutomationLink,
  type AutomationsPageAssistant,
} from "./automations-page-view";
import { resolveUsableAutomationTemplates } from "./automations-page-view-model";

/**
 * Where a new automation starts: describe it to the assistant, build an agent or a workflow yourself,
 * or begin from a template. Templates open on the localisation workflows where workflows are offered,
 * with the agent template categories beside them.
 */
export function AutomationsCreatePageView({
  organizationSlug,
  projectId,
  templates,
  automationLimit,
  assistant,
  workflowAccess,
  offersTms = true,
  creatingWorkflow = false,
  creatingTemplateId = null,
  createFailure,
  onCreateWorkflow,
  renderAutomationLink = defaultRenderAutomationLink,
}: {
  organizationSlug: string;
  projectId?: string;
  templates: WorkspaceAutomationTemplate[];
  /** The automations that are left on the plan. Null while it is not known. */
  automationLimit?: PlanLimitProps | null;
  assistant?: AutomationsPageAssistant;
  workflowAccess: AutomationWorkflowAccess;
  /** False leaves out the templates that need an external TMS. */
  offersTms?: boolean;
  creatingWorkflow?: boolean;
  /** The template a workflow is being created from, while it is. */
  creatingTemplateId?: VisualWorkflowTemplateId | null;
  /** Says why no workflow was created, under the card of `creatingTemplateId`. */
  createFailure?: ReactNode;
  /** Starts a blank workflow, or one from a template. */
  onCreateWorkflow: (templateId?: VisualWorkflowTemplateId) => void;
  renderAutomationLink?: AutomationLinkRenderer;
}) {
  const intl = useIntl();
  const automationsBasePath = buildAutomationsPath(organizationSlug, { projectId });
  const usableTemplates = useMemo(
    () =>
      resolveUsableAutomationTemplates(templates).map((template) =>
        toAutomationTemplate(template, automationsBasePath),
      ),
    [automationsBasePath, templates],
  );
  const planNotice = (
    <MissingPlanFeature
      organizationSlug={organizationSlug}
      feature="automation_workflow"
      icon={<FlowArrowIcon />}
      variant="outline"
    />
  );

  return (
    <PageShell data-testid="page-automations-create">
      <PageHeader
        title={intl.formatMessage(messages.pageTitle)}
        actions={<PlanLimitedAction planLimit={automationLimit} />}
      />

      <Box
        display="flex"
        centered
        width="full"
        maxWidth="detail"
        flexDirection="column"
        spacing="5u"
      >
        {assistant ? (
          <Section
            title={<FormattedMessage {...messages.describeTitle} />}
            description={
              assistant.aiFeaturesStatus === "denied" ||
              assistant.aiFeaturesStatus === "switched_off" ? undefined : (
                <FormattedMessage {...messages.describeDescription} />
              )
            }
          >
            <AutomationAssistantPrompt
              aiFeaturesStatus={assistant.aiFeaturesStatus}
              onSubmitPrompt={assistant.onSubmitPrompt}
              organizationSlug={organizationSlug}
              pending={assistant.pending}
            />
          </Section>
        ) : null}

        <Section
          title={
            <FormattedMessage {...(assistant ? messages.buildTitle : messages.buildTitleAlone)} />
          }
        >
          <AutomationBuildCards
            agentHref={`${automationsBasePath}/new`}
            renderLink={renderAutomationLink}
            workflowAccess={workflowAccess}
            planNotice={planNotice}
            creatingWorkflow={creatingWorkflow && creatingTemplateId === null}
            disabled={creatingWorkflow}
            createFailure={creatingTemplateId === null ? createFailure : null}
            onCreateWorkflow={() => onCreateWorkflow()}
          />
        </Section>

        {workflowAccess !== "hidden" || usableTemplates.length > 0 ? (
          <AutomationTemplates
            templates={usableTemplates}
            renderLink={renderAutomationLink}
            workflows={
              workflowAccess === "hidden"
                ? undefined
                : {
                    templateIds: offersTms
                      ? VISUAL_WORKFLOW_TEMPLATE_IDS
                      : VISUAL_WORKFLOW_TEMPLATE_IDS.filter(
                          (id) => !TMS_VISUAL_WORKFLOW_TEMPLATE_IDS.has(id),
                        ),
                    recommendedId: RECOMMENDED_VISUAL_WORKFLOW_TEMPLATE_ID,
                    access: workflowAccess,
                    planNotice,
                    creatingTemplateId: creatingWorkflow ? creatingTemplateId : null,
                    failure: createFailure
                      ? { templateId: creatingTemplateId, notice: createFailure }
                      : null,
                    disabled: creatingWorkflow,
                    onCreate: onCreateWorkflow,
                  }
            }
          />
        ) : null}
      </Box>
    </PageShell>
  );
}
