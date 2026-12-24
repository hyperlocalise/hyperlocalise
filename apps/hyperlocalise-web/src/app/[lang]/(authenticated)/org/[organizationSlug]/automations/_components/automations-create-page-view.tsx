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
import { useMemo, useState, type ReactNode } from "react";
import { LockSimpleIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { buildAutomationsPath } from "@/components/app-shell/navigation-config";
import { UpgradePlanButton } from "@/components/billing/upgrade-plan-button";
import { Grid } from "@/components/ui/layout/grid";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Text, Title, TypographyP } from "@/components/ui/typography";
import {
  workspaceAutomationTemplateMatchesCategory,
  type WorkspaceAutomationTemplate,
  type WorkspaceAutomationTemplateCategory,
} from "@/lib/agents/workspace-automation-templates";
import { cn } from "@/lib/primitives/cn";
import type { VisualWorkflowTemplateId } from "@/lib/visual-workflows/templates/visual-workflow-templates";

import { PageHeader } from "@/components/ui/page-header";
import { PageShell } from "@/components/ui/page-shell";
import { AutomationAssistantPrompt } from "./automation-assistant-prompt";
import { AutomationIconTile } from "./automation-icon-tile";
import {
  AutomationTemplateCard,
  defaultRenderAutomationLink,
  type AutomationsLinkRenderer,
} from "./automation-template-card";
import { automationsCreatePageViewMessages as messages } from "./automations-create-page-view.messages";
import { AUTOMATION_TYPE_ICONS, type AutomationsPageAssistant } from "./automations-page-view";
import { automationsPageViewMessages } from "./automations-page-view.messages";
import {
  resolveTemplateCategoryTabs,
  resolveUsableAutomationTemplates,
} from "./automations-page-view-model";
import { WorkflowTemplateCards } from "./workflow-template-cards";

/** The Templates tab that lists workflow templates; the other tabs are agent template categories. */
const WORKFLOW_TEMPLATES_TAB = "workflows";

type TemplateTab = WorkspaceAutomationTemplateCategory | typeof WORKFLOW_TEMPLATES_TAB;

/** How many templates show before "Show all", so the page stays a choice and not a catalogue. */
const COLLAPSED_TEMPLATE_COUNT = 6;

const TEMPLATE_CATEGORY_MESSAGES = {
  popular: automationsPageViewMessages.categoryPopular,
  "source-content": automationsPageViewMessages.categorySourceContent,
  marketing: automationsPageViewMessages.categoryMarketing,
  "translation-delivery": automationsPageViewMessages.categoryTranslationDelivery,
  quality: automationsPageViewMessages.categoryQuality,
  release: automationsPageViewMessages.categoryRelease,
} as const;

/**
 * Whether this person can start a workflow: on a plan without workflows the card offers an
 * upgrade, and a role that cannot create them sees why. A project's page leaves the card out.
 */
export type AutomationWorkflowAccess = "available" | "upgrade" | "restricted" | "hidden";

const BUILD_CARD_CLASS =
  "flex h-full flex-col gap-3 rounded-xl border border-border bg-card px-5 py-5 text-start";
const BUILD_CARD_INTERACTIVE_CLASS =
  "transition-colors outline-none hover:bg-accent-muted focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring";

function BuildCardBody({
  type,
  title,
  badge,
  description,
  bestFor,
  footer,
}: {
  type: "agent" | "workflow";
  title: ReactNode;
  badge?: ReactNode;
  description: ReactNode;
  bestFor: ReactNode;
  footer?: ReactNode;
}) {
  const TypeIcon = AUTOMATION_TYPE_ICONS[type];

  return (
    <>
      <Row spacing="1.5u" alignY="center" width="auto">
        <AutomationIconTile tone="builtIn" className="size-9 rounded-lg">
          <TypeIcon className="size-5" />
        </AutomationIconTile>
        <Title tagName="span" size="xsmall" weight="medium" tone="content">
          {title}
        </Title>
        {badge}
      </Row>
      <Text size="small" wrapStyle="pretty" tone="content">
        {description}
      </Text>
      <Text size="xsmall" wrapStyle="pretty" tone="subtle">
        {bestFor}
      </Text>
      {footer ? <div className="mt-auto pt-1">{footer}</div> : null}
    </>
  );
}

function WorkflowCard({
  access,
  organizationSlug,
  creating,
  disabled,
  onCreate,
}: {
  access: Exclude<AutomationWorkflowAccess, "hidden">;
  organizationSlug: string;
  creating: boolean;
  /** Another workflow, such as one from a template, is being created. */
  disabled: boolean;
  onCreate: () => void;
}) {
  const body = {
    type: "workflow" as const,
    title: <FormattedMessage {...messages.workflowTitle} />,
    description: <FormattedMessage {...messages.workflowDescription} />,
    bestFor: <FormattedMessage {...messages.workflowBestFor} />,
  };

  if (access === "available") {
    return (
      <button
        type="button"
        className={cn(BUILD_CARD_CLASS, BUILD_CARD_INTERACTIVE_CLASS, "disabled:opacity-60")}
        disabled={disabled}
        aria-busy={creating}
        onClick={() => onCreate()}
      >
        <BuildCardBody
          {...body}
          footer={
            creating ? (
              <Text tagName="span" size="xsmall" tone="subtle">
                <FormattedMessage {...messages.workflowCreating} />
              </Text>
            ) : null
          }
        />
      </button>
    );
  }

  return (
    <div className={cn(BUILD_CARD_CLASS, "bg-muted-faint")}>
      <BuildCardBody
        {...body}
        badge={
          access === "upgrade" ? (
            <Badge variant="outline">
              <FormattedMessage {...messages.workflowUpgrade} />
            </Badge>
          ) : (
            <LockSimpleIcon aria-hidden className="size-4 text-muted-foreground" />
          )
        }
        footer={
          access === "upgrade" ? (
            <Rows spacing="1u" alignX="start">
              <Text tagName="span" size="xsmall" tone="subtle">
                <FormattedMessage {...messages.workflowUpgradeNote} />
              </Text>
              <UpgradePlanButton organizationSlug={organizationSlug} />
            </Rows>
          ) : (
            <Text tagName="span" size="xsmall" tone="subtle">
              <FormattedMessage {...messages.workflowRestrictedNote} />
            </Text>
          )
        }
      />
    </div>
  );
}

/**
 * Where a new automation starts: describe it to the assistant, build an agent or a workflow yourself,
 * or begin from a template. Templates open on the localisation workflows where workflows are offered,
 * with the agent template categories beside them.
 */
export function AutomationsCreatePageView({
  organizationSlug,
  projectId,
  templates,
  assistant,
  workflowAccess,
  creatingWorkflow = false,
  creatingTemplateId = null,
  onCreateWorkflow,
  renderAutomationLink = defaultRenderAutomationLink,
}: {
  organizationSlug: string;
  projectId?: string;
  templates: WorkspaceAutomationTemplate[];
  assistant?: AutomationsPageAssistant;
  workflowAccess: AutomationWorkflowAccess;
  creatingWorkflow?: boolean;
  /** The template a workflow is being created from, while it is. */
  creatingTemplateId?: VisualWorkflowTemplateId | null;
  /** Starts a blank workflow, or one from a template. */
  onCreateWorkflow: (templateId?: VisualWorkflowTemplateId) => void;
  renderAutomationLink?: AutomationsLinkRenderer;
}) {
  const intl = useIntl();
  const automationsBasePath = buildAutomationsPath(organizationSlug, { projectId });
  const showWorkflowTemplates = workflowAccess !== "hidden";
  const [templateTab, setTemplateTab] = useState<TemplateTab>(
    showWorkflowTemplates ? WORKFLOW_TEMPLATES_TAB : "popular",
  );
  const [showAllTemplates, setShowAllTemplates] = useState(false);

  const usableTemplates = useMemo(() => resolveUsableAutomationTemplates(templates), [templates]);
  const templateCategoryTabs = useMemo(
    () => resolveTemplateCategoryTabs(usableTemplates),
    [usableTemplates],
  );
  const categoryTemplates = useMemo(
    () =>
      templateTab === WORKFLOW_TEMPLATES_TAB
        ? []
        : usableTemplates.filter((template) =>
            workspaceAutomationTemplateMatchesCategory(template, templateTab),
          ),
    [templateTab, usableTemplates],
  );
  const tabCount = templateCategoryTabs.length + (showWorkflowTemplates ? 1 : 0);
  const shownTemplates = showAllTemplates
    ? categoryTemplates
    : categoryTemplates.slice(0, COLLAPSED_TEMPLATE_COUNT);

  return (
    <PageShell data-testid="page-automations-create">
      <PageHeader title={intl.formatMessage(messages.pageTitle)} />

      <Box
        display="flex"
        centered
        width="full"
        maxWidth="detail"
        flexDirection="column"
        spacing="5u"
      >
        {assistant ? (
          <Rows tagName="section" aria-labelledby="describe-automation-title" spacing="2u">
            <Rows spacing="0.5u">
              <Title
                tagName="h2"
                id="describe-automation-title"
                typographyRole="card-title"
                weight="medium"
                wrapStyle="balance"
                tone="content"
              >
                <FormattedMessage {...messages.describeTitle} />
              </Title>
              {assistant.aiFeaturesStatus === "denied" ? null : (
                <TypographyP tone="subtle">
                  <FormattedMessage {...messages.describeDescription} />
                </TypographyP>
              )}
            </Rows>
            <AutomationAssistantPrompt
              aiFeaturesStatus={assistant.aiFeaturesStatus}
              onSubmitPrompt={assistant.onSubmitPrompt}
              organizationSlug={organizationSlug}
              pending={assistant.pending}
            />
          </Rows>
        ) : null}

        <Rows tagName="section" aria-labelledby="build-automation-title" spacing="2u">
          <Title
            tagName="h2"
            id="build-automation-title"
            typographyRole="card-title"
            weight="medium"
            wrapStyle="balance"
            tone="content"
          >
            <FormattedMessage {...(assistant ? messages.buildTitle : messages.buildTitleAlone)} />
          </Title>
          <Grid columns={{ base: 1, small: 2 }} spacing="2u">
            {renderAutomationLink({
              href: `${automationsBasePath}/new`,
              className: cn(BUILD_CARD_CLASS, BUILD_CARD_INTERACTIVE_CLASS),
              children: (
                <BuildCardBody
                  type="agent"
                  title={<FormattedMessage {...messages.agentTitle} />}
                  badge={
                    <Badge variant="secondary">
                      <FormattedMessage {...messages.recommended} />
                    </Badge>
                  }
                  description={<FormattedMessage {...messages.agentDescription} />}
                  bestFor={<FormattedMessage {...messages.agentBestFor} />}
                />
              ),
            })}
            {workflowAccess === "hidden" ? null : (
              <WorkflowCard
                access={workflowAccess}
                organizationSlug={organizationSlug}
                creating={creatingWorkflow && creatingTemplateId === null}
                disabled={creatingWorkflow}
                onCreate={onCreateWorkflow}
              />
            )}
          </Grid>
        </Rows>

        {showWorkflowTemplates || usableTemplates.length > 0 ? (
          <Rows tagName="section" aria-labelledby="automation-templates-title" spacing="2u">
            <Rows spacing="0.5u">
              <Title
                tagName="h2"
                id="automation-templates-title"
                typographyRole="card-title"
                weight="medium"
                wrapStyle="balance"
                tone="content"
              >
                <FormattedMessage {...messages.templatesTitle} />
              </Title>
              <TypographyP tone="subtle">
                <FormattedMessage
                  {...(showWorkflowTemplates
                    ? messages.templatesDescription
                    : messages.templatesAgentDescription)}
                />
              </TypographyP>
            </Rows>
            <Tabs
              value={templateTab}
              onValueChange={(value) => {
                setTemplateTab(value as TemplateTab);
                setShowAllTemplates(false);
              }}
              spacing="2.5u"
            >
              {tabCount > 1 ? (
                <TabsList>
                  {showWorkflowTemplates ? (
                    <TabsTrigger value={WORKFLOW_TEMPLATES_TAB}>
                      <FormattedMessage {...messages.workflowTemplatesTab} />
                    </TabsTrigger>
                  ) : null}
                  {templateCategoryTabs.map((category) => (
                    <TabsTrigger key={category.id} value={category.id}>
                      <FormattedMessage {...TEMPLATE_CATEGORY_MESSAGES[category.id]} />
                    </TabsTrigger>
                  ))}
                </TabsList>
              ) : null}
              {templateTab === WORKFLOW_TEMPLATES_TAB && showWorkflowTemplates ? (
                <WorkflowTemplateCards
                  access={workflowAccess}
                  organizationSlug={organizationSlug}
                  creatingTemplateId={creatingWorkflow ? creatingTemplateId : null}
                  disabled={creatingWorkflow}
                  onCreate={onCreateWorkflow}
                />
              ) : (
                <Grid columns={{ base: 1, medium: 2 }} spacing="2u">
                  {shownTemplates.map((template) => (
                    <AutomationTemplateCard
                      key={template.id}
                      automationsBasePath={automationsBasePath}
                      renderAutomationLink={renderAutomationLink}
                      template={template}
                    />
                  ))}
                </Grid>
              )}
            </Tabs>
            {categoryTemplates.length > COLLAPSED_TEMPLATE_COUNT ? (
              <Box>
                <Button variant="outline" onClick={() => setShowAllTemplates((shown) => !shown)}>
                  {showAllTemplates ? (
                    <FormattedMessage {...messages.showFewerTemplates} />
                  ) : (
                    <FormattedMessage
                      {...messages.showAllTemplates}
                      values={{ count: categoryTemplates.length }}
                    />
                  )}
                </Button>
              </Box>
            ) : null}
          </Rows>
        ) : null}
      </Box>
    </PageShell>
  );
}
