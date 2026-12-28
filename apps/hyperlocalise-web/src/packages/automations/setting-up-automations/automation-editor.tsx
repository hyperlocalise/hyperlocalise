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
"use client";

import { useEffect, useState, type ReactNode } from "react";
import {
  ArrowClockwiseIcon,
  BinocularsIcon,
  BrainIcon,
  CaretDownIcon,
  EnvelopeIcon,
  FoldersIcon,
  GlobeIcon,
  type Icon,
  ListMagnifyingGlassIcon,
  MegaphoneIcon,
  PlusIcon,
  TranslateIcon,
  TrashIcon,
  XIcon,
} from "@phosphor-icons/react";
import { FormattedMessage, useIntl, type IntlShape, type MessageDescriptor } from "react-intl";
import type { SimpleIcon } from "simple-icons";
import {
  siGithub,
  siCrowdin,
  siContentful,
  siIntercom,
  siSanity,
  siStoryblok,
  siZendesk,
  siNotion,
  siWebflow,
} from "simple-icons";

import { IntegrationLogo } from "@/components/integration-logo/integration-logo";
import { SimpleBrandIcon } from "@/components/integration-logo/simple-brand-icon";
import { JobsIcon, QueriesIcon } from "@/components/ui/app-icons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuHint,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useFailureNotice, type FailureNoticeState } from "@/components/ui/failure-notice";
import { FieldError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Box } from "@/components/ui/layout/box";
import { Column } from "@/components/ui/layout/column";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Skeleton } from "@/components/ui/skeleton";
import { Checkbox } from "@/components/ui/checkbox";
import { SaveForm, type SaveFormProps } from "@/components/ui/save-form";
import { UnsavedMark } from "@/components/ui/unsaved-mark";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Text } from "@/components/ui/typography";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { UnicornIcon } from "@/components/unicorn-icon/unicorn-icon";
import { collectCrowdinProjects } from "./crowdin-projects";
import { automationEditorMessages } from "./automation-editor.messages";
import {
  addSkillToWorkspaceAutomationForm,
  removeSkillFromWorkspaceAutomationForm,
  resolveWorkspaceAutomationSkillAvailability,
  type WorkspaceAutomationSkillDefaults,
} from "@/lib/agents/workspace-automation-skill-form";
import {
  getWorkspaceAutomationSkill,
  listMissingWorkspaceAutomationSkillIntegrations,
  resolveWorkspaceAutomationSkills,
  WORKSPACE_AUTOMATION_SKILLS,
  type WorkspaceAutomationSkillConnections,
  type WorkspaceAutomationSkillIntegration,
  WORKSPACE_AUTOMATION_SKILL_CATEGORIES,
  type WorkspaceAutomationSkill,
  type WorkspaceAutomationSkillCategory,
  type WorkspaceAutomationSkillTool,
} from "@/lib/agents/workspace-automation-skills";
import {
  addSuggestedToolToWorkspaceAutomationForm,
  suggestWorkspaceAutomationAdditions,
  type WorkspaceAutomationSuggestedToolId,
  type WorkspaceAutomationSuggestion,
} from "@/lib/agents/workspace-automation-suggestions";
import {
  WORKSPACE_AUTOMATION_MODELS,
  type WorkspaceAutomationRunRecord,
} from "@/lib/agents/workspace-automation-types";
import type {
  WorkspaceAutomationFormPart,
  WorkspaceAutomationFormState,
} from "@/lib/agents/workspace-automation-view-model";
import {
  applyWorkspaceAutomationProjectSelection,
  workspaceAutomationFormCanActivate,
} from "@/lib/agents/workspace-automation-view-model";
import { cn } from "@/lib/primitives/cn";
import { choosingTriggersMessages } from "@/packages/automations/choosing-triggers/choosing-triggers.messages";
import { type GithubRepositoryOption } from "@/packages/automations/choosing-triggers/github-repository";
import { RunHistoryTable } from "@/packages/automations/following-runs/run-history";
import {
  AUTOMATION_ICON_GLYPH_TONES,
  AutomationIconTile,
  type AutomationIconTone,
} from "@/packages/automations/tracking-automations/automation-icon-tile";
import { AUTOMATION_WEEKDAY_MESSAGE_BY_VALUE } from "@/packages/integrations/automating-repositories/github-repository-automation-view-model.messages";

import type { AutomationConnections, ProjectOption } from "./automation-connections";
import { EditorSection } from "./editor-section";
import { AUTOMATION_TOOLS } from "./automation-tools";
import {
  defaultCrowdinProjectId,
  resolveDefaultBitbucketRepository,
  resolveDefaultGithubRepositoryId,
  resolveDefaultGitlabProject,
} from "./tool-defaults";
import { ToolsSettings, type ConnectedToolParts } from "./tools-settings";
import { useScrollToFirstFieldError } from "./use-scroll-to-first-field-error";

const NOTHING_UNSAVED: ReadonlySet<WorkspaceAutomationFormPart> = new Set();

export type AutomationEditorTab = "settings" | "history";

const AUTOMATION_MODEL_MESSAGES = {
  "openai/gpt-6.2-astra": automationEditorMessages.modelGpt62Astra,
  "openai/gpt-6.2-astra-fast": automationEditorMessages.modelGpt62AstraFast,
  "openai/gpt-6.2-sol": automationEditorMessages.modelGpt62Sol,
  "openai/gpt-6.2-sol-fast": automationEditorMessages.modelGpt62SolFast,
  "openai/gpt-6.1-sol": automationEditorMessages.modelGpt61Sol,
  "openai/gpt-6.1-sol-fast": automationEditorMessages.modelGpt61SolFast,
  "openai/gpt-6-luna": automationEditorMessages.modelGpt6Luna,
  "openai/gpt-6-luna-fast": automationEditorMessages.modelGpt6LunaFast,
  "openai/gpt-6-astra": automationEditorMessages.modelGpt6Astra,
  "openai/gpt-6-astra-fast": automationEditorMessages.modelGpt6AstraFast,
  "openai/gpt-6-sol": automationEditorMessages.modelGpt6Sol,
  "openai/gpt-6-sol-fast": automationEditorMessages.modelGpt6SolFast,
  "openai/gpt-5.6-luna": automationEditorMessages.modelGpt56Luna,
  "openai/gpt-5.6-terra": automationEditorMessages.modelGpt56Terra,
  "openai/gpt-5.6-terra-fast": automationEditorMessages.modelGpt56TerraFast,
  "openai/gpt-5.6-sol": automationEditorMessages.modelGpt56Sol,
  "openai/gpt-5.6-sol-fast": automationEditorMessages.modelGpt56SolFast,
  "anthropic/claude-sonnet-5": automationEditorMessages.modelClaudeSonnet5,
  "anthropic/claude-opus-5.5": automationEditorMessages.modelClaudeOpus55,
  "anthropic/claude-opus-5": automationEditorMessages.modelClaudeOpus5,
  "google/gemini-4-neon": automationEditorMessages.modelGemini4Neon,
  "google/gemini-4-carbon": automationEditorMessages.modelGemini4Carbon,
  "google/gemini-4-argon": automationEditorMessages.modelGemini4Argon,
  "google/gemini-4-hydrogen": automationEditorMessages.modelGemini4Hydrogen,
  "google/gemini-3.8-flash": automationEditorMessages.modelGemini38Flash,
  "google/gemini-3.7-flash": automationEditorMessages.modelGemini37Flash,
  "google/gemini-3.6-flash": automationEditorMessages.modelGemini36Flash,
  "google/gemini-3.5-flash": automationEditorMessages.modelGemini35Flash,
  "google/gemini-3.1-pro-preview": automationEditorMessages.modelGemini31ProPreview,
} as const;

/** Brand marks keep their colour, except in a disabled menu item, where they go grey. */
const BRAND_ICON_CLASS = "size-4 in-data-disabled:grayscale";

const BUILT_IN_MENU_ICON_CLASS = cn("size-4", AUTOMATION_ICON_GLYPH_TONES.builtIn);

function BrazeToolIcon({ className }: { className?: string }) {
  return (
    <IntegrationLogo src="/images/braze-logo.svg" className={cn(BRAND_ICON_CLASS, className)} />
  );
}

function CustomerIoToolIcon({ className }: { className?: string }) {
  return (
    <IntegrationLogo
      src="/images/customerio-logo.svg"
      className={cn(BRAND_ICON_CLASS, className)}
    />
  );
}

function IterableToolIcon({ className }: { className?: string }) {
  return (
    <IntegrationLogo src="/images/iterable-logo.png" className={cn(BRAND_ICON_CLASS, className)} />
  );
}

function LoopsToolIcon({ className }: { className?: string }) {
  return (
    <IntegrationLogo src="/images/loops-logo.png" className={cn(BRAND_ICON_CLASS, className)} />
  );
}

function HubspotToolIcon({ className }: { className?: string }) {
  return (
    <IntegrationLogo src="/images/hubspot-logo.svg" className={cn(BRAND_ICON_CLASS, className)} />
  );
}

function MailchimpToolIcon({ className }: { className?: string }) {
  return (
    <IntegrationLogo src="/images/mailchimp-logo.svg" className={cn(BRAND_ICON_CLASS, className)} />
  );
}

function SlackToolIcon({ className }: { className?: string }) {
  return (
    <IntegrationLogo src="/images/slack-logo.svg" className={cn(BRAND_ICON_CLASS, className)} />
  );
}

const METADATA_SEPARATOR = "|";

function MetadataSeparator() {
  return (
    <span aria-hidden className="text-border">
      {METADATA_SEPARATOR}
    </span>
  );
}

function EditorPanel({ children }: { children: ReactNode }) {
  return (
    <Box overflow="hidden" borderRadius="panel" border="standard" background="surface">
      <Rows spacing="0" dividers>
        {children}
      </Rows>
    </Box>
  );
}

function EditorRow({
  icon,
  title,
  description,
  children,
  action,
  tone,
}: {
  icon: ReactNode;
  /** What the icon's colour says about the row; left out, the icon stays grey. */
  tone?: AutomationIconTone;
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <Box
      display="flex"
      minHeight="header"
      alignY="center"
      spacing="1.5u"
      collapseBelow="medium"
      paddingX="1.5u"
      paddingY="1.5u"
    >
      <div className="flex min-w-0 flex-1 items-start gap-3 md:items-center">
        <AutomationIconTile tone={tone}>{icon}</AutomationIconTile>
        <Box display="flex" flexDirection="column" spacing="0.5u" minWidth="0" flexSize="grow">
          <Row
            spacing="1u"
            alignY="center"
            wrap="wrap"
            constrainChildren={false}
            textSize="small"
            textTone="content"
          >
            {title}
          </Row>
          {description ? (
            <Text tagName="div" size="xsmall" wrapStyle="pretty" tone="subtle">
              {description}
            </Text>
          ) : null}
        </Box>
      </div>
      {children ? <div className="min-w-0 md:max-w-xl md:flex-1">{children}</div> : null}
      {action ? (
        <Box display="flex" flexSize="fixed" alignY="center" alignX="end" spacing="1u">
          {action}
        </Box>
      ) : null}
    </Box>
  );
}

function DeleteToolButton({
  disabled,
  label,
  onClick,
  requiredBySkills = [],
}: {
  disabled?: boolean;
  label: string;
  onClick: () => void;
  /** Attached skills that need the tool. It is then removed by removing those skills. */
  requiredBySkills?: string[];
}) {
  const intl = useIntl();

  if (requiredBySkills.length > 0) {
    return (
      <Tooltip>
        <TooltipTrigger
          render={
            <Badge variant="secondary" tabIndex={0}>
              <FormattedMessage
                {...automationEditorMessages.requiredForSkillBadge}
                values={{ count: requiredBySkills.length }}
              />
            </Badge>
          }
        />
        <TooltipContent side="top" align="end">
          {intl.formatMessage(automationEditorMessages.requiredForSkillTooltip, {
            skills: intl.formatList(requiredBySkills, { type: "conjunction" }),
          })}
        </TooltipContent>
      </Tooltip>
    );
  }

  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-sm"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      tone="critical-on-hover"
    >
      <TrashIcon />
    </Button>
  );
}

function formatHour(hourUtc: number) {
  return `${String(hourUtc).padStart(2, "0")}:00`;
}

function triggerSummary(
  intl: IntlShape,
  form: WorkspaceAutomationFormState,
  repositories: GithubRepositoryOption[] = [],
  projects: ProjectOption[] = [],
) {
  if (form.triggerMode === "scheduled") {
    if (form.scheduledCadence === "hourly") {
      // Hourly runs start on the hour whatever the timezone, so the summary leaves it out.
      return intl.formatMessage(automationEditorMessages.scheduledTriggerHourly);
    }

    if (form.scheduledCadence === "weekly") {
      const weekdayMessage =
        AUTOMATION_WEEKDAY_MESSAGE_BY_VALUE[
          form.scheduledDayOfWeek as keyof typeof AUTOMATION_WEEKDAY_MESSAGE_BY_VALUE
        ];
      const weekday = weekdayMessage
        ? intl.formatMessage(weekdayMessage)
        : intl.formatMessage(AUTOMATION_WEEKDAY_MESSAGE_BY_VALUE[1]);
      return intl.formatMessage(automationEditorMessages.scheduledTriggerWeekly, {
        weekday,
        time: formatHour(form.scheduledHourUtc),
        timezone: form.scheduledTimezone,
      });
    }

    return intl.formatMessage(automationEditorMessages.scheduledTriggerDaily, {
      time: formatHour(form.scheduledHourUtc),
      timezone: form.scheduledTimezone,
    });
  }

  if (form.triggerMode === "github") {
    const repository = repositories.find(
      (entry) => entry.id === form.githubInstallationRepositoryId,
    );
    const repositoryLabel =
      repository?.fullName ?? intl.formatMessage(automationEditorMessages.repositoryRequired);
    const branchLabel =
      form.pushBranches.join(", ") || intl.formatMessage(automationEditorMessages.branchesRequired);
    const listensToPush = form.githubEvents.includes("push");
    const listensToPullRequest = form.githubEvents.includes("pull_request");
    const summaryMessage =
      listensToPush && listensToPullRequest
        ? automationEditorMessages.githubPushAndPullRequestSummary
        : listensToPullRequest
          ? automationEditorMessages.githubPullRequestSummary
          : automationEditorMessages.githubPushSummary;
    return intl.formatMessage(summaryMessage, {
      repository: repositoryLabel,
      branches: branchLabel,
    });
  }

  if (form.triggerMode === "contentful") {
    return intl.formatMessage(automationEditorMessages.contentfulWebhook);
  }

  if (form.triggerMode === "source_upload") {
    const project = projects.find((entry) => entry.id === form.projectId);
    return project?.name
      ? intl.formatMessage(automationEditorMessages.sourceUploadSummary, {
          project: project.name,
        })
      : intl.formatMessage(automationEditorMessages.sourceUploadProjectRequired);
  }

  if (form.triggerMode === "web_chat") {
    return intl.formatMessage(automationEditorMessages.webChatSummary);
  }

  return "";
}

function toolCount(form: WorkspaceAutomationFormState) {
  return AUTOMATION_TOOLS.filter((tool) => tool.isAdded(form)).length;
}

function HeaderModelSelector({
  disabled,
  form,
  onChange,
}: {
  disabled?: boolean;
  form: WorkspaceAutomationFormState;
  onChange: (next: WorkspaceAutomationFormState) => void;
}) {
  const intl = useIntl();

  return (
    <DropdownMenu>
      <Tooltip>
        <TooltipTrigger
          render={
            <DropdownMenuTrigger
              disabled={disabled}
              render={<Button type="button" variant="link" tone="muted" weight="regular" />}
            />
          }
        >
          <BrainIcon className="size-4" />
          <VisuallyHidden>
            <FormattedMessage {...automationEditorMessages.modelLabel} />:{" "}
          </VisuallyHidden>
          <FormattedMessage {...AUTOMATION_MODEL_MESSAGES[form.model]} />
          <CaretDownIcon className="size-4" />
        </TooltipTrigger>
        <TooltipContent>
          {intl.formatMessage(automationEditorMessages.modelDescription)}
        </TooltipContent>
      </Tooltip>
      <DropdownMenuContent minWidth="xs" align="start">
        <DropdownMenuGroup>
          <DropdownMenuLabel>
            <FormattedMessage {...automationEditorMessages.modelLabel} />
          </DropdownMenuLabel>
          {WORKSPACE_AUTOMATION_MODELS.map((model) => (
            <DropdownMenuItem
              key={model}
              onClick={() =>
                onChange({
                  ...form,
                  model,
                })
              }
            >
              <FormattedMessage {...AUTOMATION_MODEL_MESSAGES[model]} />
              {form.model === model ? (
                <DropdownMenuHint>
                  <FormattedMessage {...automationEditorMessages.selectedShortcut} />
                </DropdownMenuHint>
              ) : null}
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function HeaderProjectSelector({
  disabled,
  form,
  isError,
  isLoading,
  onChange,
  projects,
}: {
  disabled?: boolean;
  form: WorkspaceAutomationFormState;
  isError: boolean;
  isLoading: boolean;
  onChange: (next: WorkspaceAutomationFormState) => void;
  projects: ProjectOption[];
}) {
  const intl = useIntl();
  const usesTranslationProject =
    form.triggerMode === "source_upload" ||
    ((form.createNativeTmsJobEnabled || form.assignTranslateWithAgentEnabled) &&
      (form.triggerMode !== "github" || !form.githubEnabled));
  const selectableProjects = usesTranslationProject
    ? projects.filter((project) => project.source !== "external_tms")
    : projects;
  const activeProjectId = form.projectId;
  const selectedProject = selectableProjects.find((project) => project.id === activeProjectId);
  const triggerLabel =
    selectedProject?.name ??
    (activeProjectId
      ? intl.formatMessage(automationEditorMessages.unknownProject)
      : intl.formatMessage(automationEditorMessages.selectProject));

  function handleProjectSelect(projectId: string) {
    const project = projects.find((entry) => entry.id === projectId);
    onChange(
      applyWorkspaceAutomationProjectSelection(
        form,
        projectId,
        project
          ? {
              sourceLocale: project.sourceLocale,
              targetLocales: project.targetLocales,
            }
          : undefined,
      ),
    );
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        disabled={disabled || isLoading}
        render={
          <Button
            type="button"
            variant="link"
            aria-label={
              isLoading ? intl.formatMessage(automationEditorMessages.projectsMenu) : undefined
            }
            tone="muted"
            weight="regular"
          />
        }
      >
        <FoldersIcon />
        {isLoading ? <Skeleton shape="round" height={3.5} width={20} /> : triggerLabel}
        <CaretDownIcon />
      </DropdownMenuTrigger>
      <DropdownMenuContent minWidth="xs" align="start">
        <DropdownMenuGroup>
          <DropdownMenuLabel>
            <FormattedMessage {...automationEditorMessages.projectsMenu} />
          </DropdownMenuLabel>
          {isError ? (
            <DropdownMenuItem disabled>
              <FormattedMessage {...automationEditorMessages.unableToLoadProjects} />
            </DropdownMenuItem>
          ) : null}
          {!isLoading && selectableProjects.length === 0 ? (
            <DropdownMenuItem disabled>
              <FormattedMessage {...automationEditorMessages.noProjectsFound} />
            </DropdownMenuItem>
          ) : null}
          {selectableProjects.map((project) => (
            <DropdownMenuItem key={project.id} onClick={() => handleProjectSelect(project.id)}>
              <FoldersIcon />
              {project.name}
              {activeProjectId === project.id ? (
                <DropdownMenuHint>
                  <FormattedMessage {...automationEditorMessages.selectedShortcut} />
                </DropdownMenuHint>
              ) : null}
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

const SKILL_INTEGRATION_LABELS: Record<WorkspaceAutomationSkillIntegration, MessageDescriptor> = {
  github: automationEditorMessages.skillIntegrationGithub,
  crowdin: automationEditorMessages.skillIntegrationCrowdin,
  contentful: automationEditorMessages.skillIntegrationContentful,
  intercom: automationEditorMessages.skillIntegrationIntercom,
  sanity: automationEditorMessages.skillIntegrationSanity,
  webflow: automationEditorMessages.skillIntegrationWebflow,
  storyblok: automationEditorMessages.skillIntegrationStoryblok,
  zendesk: automationEditorMessages.skillIntegrationZendesk,
  notion: automationEditorMessages.skillIntegrationNotion,
  google_drive: automationEditorMessages.skillIntegrationGoogleDrive,
  braze: automationEditorMessages.skillIntegrationBraze,
  customer_io: automationEditorMessages.skillIntegrationCustomerIo,
  iterable: automationEditorMessages.skillIntegrationIterable,
  loops: automationEditorMessages.skillIntegrationLoops,
  hubspot: automationEditorMessages.skillIntegrationHubspot,
  mailchimp: automationEditorMessages.skillIntegrationMailchimp,
  slack: automationEditorMessages.skillIntegrationSlack,
  email: automationEditorMessages.skillIntegrationEmail,
};

function formatSkillConnectFirstHint(
  intl: IntlShape,
  integrations: WorkspaceAutomationSkillIntegration[],
) {
  return intl.formatMessage(automationEditorMessages.skillConnectFirstHint, {
    integrations: intl.formatList(
      integrations.map((integration) => intl.formatMessage(SKILL_INTEGRATION_LABELS[integration])),
      { type: "conjunction" },
    ),
  });
}

const SKILL_CATEGORY_LABELS: Record<WorkspaceAutomationSkillCategory, MessageDescriptor> = {
  review: automationEditorMessages.skillCategoryReview,
  research: automationEditorMessages.skillCategoryResearch,
  translate: automationEditorMessages.skillCategoryTranslate,
  report: automationEditorMessages.skillCategoryReport,
};

const SKILL_CATEGORY_ICONS: Record<WorkspaceAutomationSkillCategory, Icon> = {
  review: ListMagnifyingGlassIcon,
  research: BinocularsIcon,
  translate: TranslateIcon,
  report: MegaphoneIcon,
};

const SKILL_BRAND_ICONS: Partial<Record<WorkspaceAutomationSkillTool, SimpleIcon>> = {
  use_github_repository: siGithub,
  notify_github_comment: siGithub,
  use_crowdin: siCrowdin,
  run_contentful_translation: siContentful,
  import_intercom_articles: siIntercom,
  push_intercom_translations: siIntercom,
  import_sanity_documents: siSanity,
  push_sanity_translations: siSanity,
  import_webflow_items: siWebflow,
  push_webflow_translations: siWebflow,
  import_storyblok_stories: siStoryblok,
  push_storyblok_translations: siStoryblok,
  import_zendesk_articles: siZendesk,
  push_zendesk_translations: siZendesk,
  import_notion_pages: siNotion,
  push_notion_translations: siNotion,
};

const SKILL_TOOL_ICONS: Partial<Record<WorkspaceAutomationSkillTool, Icon>> = {
  use_web_search: GlobeIcon,
  create_native_tms_job: JobsIcon,
  list_issues: QueriesIcon,
  notify_email: EnvelopeIcon,
};

/** Whether the skill works through an outside service or is part of Hyperlocalise. */
function skillIconTone(skill: WorkspaceAutomationSkill): AutomationIconTone {
  const tool = skill.tools[0];
  return tool && (tool === "notify_slack" || SKILL_BRAND_ICONS[tool]) ? "external" : "builtIn";
}

/** The integration or surface the skill touches, the same icon its tool row uses. */
function SkillIcon({ className, skill }: { className?: string; skill: WorkspaceAutomationSkill }) {
  const tool = skill.tools[0];
  if (
    tool === "import_braze_templates" ||
    tool === "push_braze_templates" ||
    tool === "import_braze_campaigns" ||
    tool === "push_braze_campaigns"
  ) {
    return <BrazeToolIcon className={className} />;
  }
  if (tool === "import_customer_io_campaigns" || tool === "push_customer_io_campaigns") {
    return <CustomerIoToolIcon className={className} />;
  }
  if (tool === "import_iterable_templates" || tool === "push_iterable_templates") {
    return <IterableToolIcon className={className} />;
  }
  if (tool === "import_loops_emails" || tool === "push_loops_emails") {
    return <LoopsToolIcon className={className} />;
  }
  if (tool === "import_hubspot_content" || tool === "push_hubspot_content") {
    return <HubspotToolIcon className={className} />;
  }
  if (tool === "import_mailchimp_content" || tool === "push_mailchimp_content") {
    return <MailchimpToolIcon className={className} />;
  }
  if (tool === "notify_slack") {
    return <SlackToolIcon className={className} />;
  }
  const brand = tool ? SKILL_BRAND_ICONS[tool] : undefined;
  if (brand) {
    return <SimpleBrandIcon icon={brand} colored className={cn(BRAND_ICON_CLASS, className)} />;
  }

  const ToolIcon = (tool ? SKILL_TOOL_ICONS[tool] : undefined) ?? UnicornIcon;
  return <ToolIcon className={cn(BUILT_IN_MENU_ICON_CLASS, className)} />;
}

function SkillsSettings({
  connections,
  hidesCrowdin,
  disabled,
  error,
  form,
  unsaved,
  onAddSkill,
  onChange,
}: {
  connections: WorkspaceAutomationSkillConnections;
  /** The workspace can't connect Crowdin, so no skill that needs it is offered. */
  hidesCrowdin: boolean;
  disabled?: boolean;
  error?: string;
  form: WorkspaceAutomationFormState;
  unsaved: boolean;
  onAddSkill: (skillId: string) => void;
  onChange: (next: WorkspaceAutomationFormState) => void;
}) {
  const intl = useIntl();
  const attachedSkills = resolveWorkspaceAutomationSkills(form.skillIds);

  return (
    <EditorSection
      title={intl.formatMessage(automationEditorMessages.skillsSection)}
      unsaved={unsaved}
    >
      <EditorPanel>
        {attachedSkills.length === 0 ? (
          <Box
            tagName="p"
            border="bottom"
            paddingX="1.5u"
            paddingY="1.5u"
            textSize="xsmall"
            textTone="subtle"
          >
            <FormattedMessage {...automationEditorMessages.skillsEmpty} />
          </Box>
        ) : null}
        {attachedSkills.map((skill) => (
          <EditorRow
            key={skill.id}
            icon={<SkillIcon skill={skill} />}
            tone={skillIconTone(skill)}
            title={skill.name}
            description={`${skill.description} ${skill.grants}`}
            action={
              <DeleteToolButton
                disabled={disabled}
                label={intl.formatMessage(automationEditorMessages.removeSkill, {
                  name: skill.name,
                })}
                onClick={() => onChange(removeSkillFromWorkspaceAutomationForm(form, skill.id))}
              />
            }
          />
        ))}
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                type="button"
                variant="quiet"
                disabled={disabled}
                width="full"
                align="start"
                size="lg"
                shape="square"
              />
            }
          >
            <PlusIcon />
            <FormattedMessage {...automationEditorMessages.addSkill} />
          </DropdownMenuTrigger>
          <DropdownMenuContent width="xs" align="start" sideOffset={2}>
            {WORKSPACE_AUTOMATION_SKILL_CATEGORIES.map((category) => {
              const CategoryIcon = SKILL_CATEGORY_ICONS[category];
              return (
                <DropdownMenuSub key={category}>
                  <DropdownMenuSubTrigger>
                    <CategoryIcon />
                    <Box tagName="span" flexSize="grow">
                      <FormattedMessage {...SKILL_CATEGORY_LABELS[category]} />
                    </Box>
                  </DropdownMenuSubTrigger>
                  <DropdownMenuSubContent width="md">
                    {WORKSPACE_AUTOMATION_SKILLS.filter(
                      (skill) =>
                        skill.category === category &&
                        !(hidesCrowdin && skill.tools.includes("use_crowdin")),
                    ).map((skill) => {
                      const availability = resolveWorkspaceAutomationSkillAvailability(form, skill);
                      const missingIntegrations =
                        availability === "available"
                          ? listMissingWorkspaceAutomationSkillIntegrations(skill, connections)
                          : [];
                      return (
                        <Tooltip key={skill.id}>
                          {/* The wrapper takes the hover: a disabled item ignores the pointer. */}
                          <TooltipTrigger render={<Box role="group" />}>
                            <DropdownMenuItem
                              disabled={
                                availability !== "available" || missingIntegrations.length > 0
                              }
                              align="start"
                              onClick={() => onAddSkill(skill.id)}
                            >
                              <SkillIcon skill={skill} className="mt-0.5 shrink-0" />
                              <Box
                                tagName="span"
                                display="flex"
                                minWidth="0"
                                flexSize="grow"
                                flexDirection="column"
                                spacing="0.25u"
                              >
                                <Text tagName="span" size="inherit">
                                  {skill.name}
                                </Text>
                                {/* Under the name: beside it, the wording squeezes the name onto two lines. */}
                                {availability === "trigger_mismatch" ? (
                                  <Text tagName="span" size="xsmall" weight="medium">
                                    <FormattedMessage
                                      {...automationEditorMessages.skillNotApplicableHint}
                                    />
                                  </Text>
                                ) : availability === "skill_exclusive" ? (
                                  <Text tagName="span" size="xsmall" weight="medium">
                                    <FormattedMessage
                                      {...automationEditorMessages.skillExclusiveHint}
                                    />
                                  </Text>
                                ) : missingIntegrations.length > 0 ? (
                                  <Text tagName="span" size="xsmall" weight="medium">
                                    {formatSkillConnectFirstHint(intl, missingIntegrations)}
                                  </Text>
                                ) : null}
                              </Box>
                              {availability === "attached" ? (
                                <DropdownMenuHint>
                                  <FormattedMessage {...automationEditorMessages.addedShortcut} />
                                </DropdownMenuHint>
                              ) : null}
                            </DropdownMenuItem>
                          </TooltipTrigger>
                          <TooltipContent side="right" sideOffset={8}>
                            {skill.description}
                          </TooltipContent>
                        </Tooltip>
                      );
                    })}
                  </DropdownMenuSubContent>
                </DropdownMenuSub>
              );
            })}
          </DropdownMenuContent>
        </DropdownMenu>
      </EditorPanel>
      <FieldError size="xsmall">{error}</FieldError>
    </EditorSection>
  );
}

const SUGGESTION_TYPING_PAUSE_MS = 300;

const SUGGESTED_TOOL_LABELS: Record<WorkspaceAutomationSuggestedToolId, MessageDescriptor> = {
  github_sync: automationEditorMessages.githubSyncWorkflows,
  gitlab: automationEditorMessages.useGitlabRepo,
  bitbucket: automationEditorMessages.useBitbucketRepo,
  semrush: automationEditorMessages.semrush,
  ahrefs: automationEditorMessages.ahrefs,
  zernio: automationEditorMessages.zernio,
};

function SuggestionChip({
  disabled,
  flashOnMount,
  onAdd,
  onDismiss,
  suggestion,
}: {
  disabled?: boolean;
  flashOnMount: boolean;
  onAdd: (suggestion: WorkspaceAutomationSuggestion) => void;
  onDismiss: (suggestion: WorkspaceAutomationSuggestion) => void;
  suggestion: WorkspaceAutomationSuggestion;
}) {
  const intl = useIntl();
  // Fixed at mount: the highlight has to outlast the re-renders that typing causes.
  const [flash] = useState(flashOnMount);
  const name =
    suggestion.kind === "skill"
      ? suggestion.skill.name
      : intl.formatMessage(SUGGESTED_TOOL_LABELS[suggestion.toolId]);
  const addLabel = intl.formatMessage(automationEditorMessages.addSuggestion, { name });
  const unavailableHint =
    suggestion.availability === "trigger_mismatch"
      ? intl.formatMessage(automationEditorMessages.skillNotApplicableHint)
      : suggestion.availability === "skill_exclusive"
        ? intl.formatMessage(automationEditorMessages.skillExclusiveHint)
        : suggestion.availability !== "connect_first"
          ? null
          : suggestion.kind === "skill"
            ? formatSkillConnectFirstHint(intl, suggestion.missingIntegrations)
            : intl.formatMessage(choosingTriggersMessages.connectFirstShortcut);

  return (
    <span
      className={cn(
        "inline-flex max-w-full items-center rounded-2xl border border-border bg-background",
        flash && "animate-suggestion-flash motion-reduce:animate-none",
      )}
    >
      <Button
        type="button"
        variant="ghost"
        size="compact"
        disabled={disabled || unavailableHint !== null}
        aria-label={unavailableHint ? `${addLabel}, ${unavailableHint}` : addLabel}
        shape="pill"
        width="shrink"
        height={unavailableHint ? "content" : undefined}

        onClick={() => onAdd(suggestion)}
      >
        {suggestion.kind === "skill" ? <SkillIcon skill={suggestion.skill} /> : <PlusIcon />}
        {name}
        {unavailableHint ? (
          <Text tagName="span" tone="subtle" size="inherit">
            {` ${unavailableHint}`}
          </Text>
        ) : null}
      </Button>
      <Button
        type="button"
        variant="quiet"
        size="icon-xs"
        disabled={disabled}
        aria-label={intl.formatMessage(automationEditorMessages.dismissSuggestion, {
          name,
        })}
        shape="pill"

        onClick={() => onDismiss(suggestion)}
      >
        <XIcon />
      </Button>
    </span>
  );
}

function SuggestionChips({
  disabled,
  onAdd,
  onDismiss,
  shownKeys,
  suggestions,
}: {
  disabled?: boolean;
  onAdd: (suggestion: WorkspaceAutomationSuggestion) => void;
  onDismiss: (suggestion: WorkspaceAutomationSuggestion) => void;
  /** Suggestions that were already on screen; any other chip is new and flashes once. */
  shownKeys: ReadonlySet<string>;
  suggestions: WorkspaceAutomationSuggestion[];
}) {
  if (suggestions.length === 0) {
    return null;
  }

  return (
    <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false} width="auto">
      <Text tagName="span" size="xsmall" tone="subtle">
        <FormattedMessage {...automationEditorMessages.suggestionsLabel} />
      </Text>
      {suggestions.map((suggestion) => (
        <SuggestionChip
          key={suggestion.key}
          disabled={disabled}
          flashOnMount={!shownKeys.has(suggestion.key)}
          suggestion={suggestion}
          onAdd={onAdd}
          onDismiss={onDismiss}
        />
      ))}
    </Row>
  );
}

/**
 * The settings of an automation: its instructions, trigger, skills and tools, with its run history
 * on a second tab.
 */
export function AutomationEditor({
  actions,
  actionsFailure,
  renderStartedRuns,
  assistant,
  connections,
  disabled,
  errors,
  form,
  guidelineLink,
  knowledgeAvailable = false,
  mode,
  onChange,
  onConnectService,
  renderIntegrationsLink,
  renderOwner,
  renderToolDefaults,
  renderToolSettings,
  renderToolValues,
  renderTriggerSettings,
  runHistory,
  openRunId,
  runHistoryRefreshing,
  onRefreshRunHistory,
  initialEditorTab,
  saveForm,
  unsaved = NOTHING_UNSAVED,
}: ConnectedToolParts & {
  actions?: ReactNode;
  /** Says that one of the actions failed, under them. */
  actionsFailure?: ReactNode;
  /** The runs the actions started, under them. Gets a way to the run history while that is closed. */
  renderStartedRuns?: (onShowRuns?: () => void) => ReactNode;
  /** The automation assistant, where it is offered. */
  assistant?: {
    /** What it did to the form. */
    summary: ReactNode;
    /** Opens it, above the instructions. */
    button: ReactNode;
  };
  /** What the workspace has connected, and what is in there to choose from. */
  connections: AutomationConnections;
  disabled?: boolean;
  errors: Record<string, string | undefined>;
  form: WorkspaceAutomationFormState;
  knowledgeAvailable?: boolean;
  mode: "create" | "detail";
  onChange: (next: WorkspaceAutomationFormState) => void;
  /** Who owns a saved automation. A change that fails is shown with `failure`. */
  renderOwner?: (failure: FailureNoticeState) => ReactNode;
  renderTriggerSettings: (unsaved: boolean) => ReactNode;
  onRefreshRunHistory?: () => void;
  runHistory?: WorkspaceAutomationRunRecord[];
  /** The run whose details the history starts with open. */
  openRunId?: string;
  runHistoryRefreshing?: boolean;
  initialEditorTab?: AutomationEditorTab;
  /** Saves a saved automation. A new one is created from the page's own button. */
  saveForm?: Omit<SaveFormProps, "children" | "changes" | "spacing">;
  /** The parts that differ from what is saved. */
  unsaved?: ReadonlySet<WorkspaceAutomationFormPart>;
}) {
  const intl = useIntl();
  const ownerFailure = useFailureNotice();
  const [activeTab, setActiveTab] = useState<AutomationEditorTab>(initialEditorTab ?? "settings");
  useEffect(() => {
    if (initialEditorTab) {
      setActiveTab(initialEditorTab);
    }
  }, [initialEditorTab]);
  const editorRef = useScrollToFirstFieldError(errors, activeTab, setActiveTab);
  const [dismissedSuggestions, setDismissedSuggestions] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const [riskySkillId, setRiskySkillId] = useState<string | null>(null);
  // Suggestions follow the text once typing pauses, so a keyword that is only the start of a
  // longer word ("pr" in "project") does not flash a chip in and out.
  const [suggestionText, setSuggestionText] = useState({
    name: form.name,
    instructions: form.instructions,
  });
  useEffect(() => {
    const timeout = setTimeout(() => {
      setSuggestionText((current) =>
        current.name === form.name && current.instructions === form.instructions
          ? current
          : { name: form.name, instructions: form.instructions },
      );
    }, SUGGESTION_TYPING_PAUSE_MS);
    return () => clearTimeout(timeout);
  }, [form.name, form.instructions]);
  const [shownSuggestionKeys, setShownSuggestionKeys] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const {
    repositories,
    projects,
    contentfulConnections,
    webflowConnections,
    storyblokConnections,
    zendeskConnections,
    semrushConnections,
    zernioConnections,
    gitlabProjects,
    bitbucketRepositories,
    crowdinLiveProjects,
    skillConnections,
  } = connections;
  const canActivate = workspaceAutomationFormCanActivate(form);
  const hasHistory = mode === "detail";
  const skillDefaults: WorkspaceAutomationSkillDefaults = {
    githubInstallationRepositoryId: resolveDefaultGithubRepositoryId(form, repositories),
    crowdinProjectId: defaultCrowdinProjectId(
      form,
      collectCrowdinProjects(projects, crowdinLiveProjects),
    ),
    contentfulConnectionId:
      contentfulConnections.length === 1 ? contentfulConnections[0]?.id : undefined,
    webflowConnectionId: webflowConnections.length === 1 ? webflowConnections[0]?.id : undefined,
    storyblokConnectionId:
      storyblokConnections.length === 1 ? storyblokConnections[0]?.id : undefined,
    zendeskConnectionId: zendeskConnections.length === 1 ? zendeskConnections[0]?.id : undefined,
  };
  const usableSemrushConnections = semrushConnections.filter(
    (connection) => connection.enabled && connection.validationStatus === "valid",
  );
  const usableZernioConnections = zernioConnections.filter(
    (connection) => connection.enabled && connection.validationStatus === "valid",
  );
  const suggestions = suggestWorkspaceAutomationAdditions({
    form: { ...form, ...suggestionText },
    skillConnections,
    connections: {
      github: connections.githubConnected,
      gitlab: connections.gitlabConnected,
      bitbucket: connections.bitbucketConnected,
      semrush: usableSemrushConnections.length > 0,
      ahrefs: connections.ahrefsConnected,
      zernio: usableZernioConnections.length > 0,
    },
    dismissed: dismissedSuggestions,
  });
  // Kept here, not in the chips: the chips unmount with the settings tab, and coming back to
  // the tab must not flash suggestions that were already there.
  const suggestionKeys = suggestions.map((suggestion) => suggestion.key).join("\n");
  useEffect(() => {
    setShownSuggestionKeys(new Set(suggestionKeys ? suggestionKeys.split("\n") : []));
  }, [suggestionKeys]);
  const addSkill = (skillId: string) =>
    onChange(addSkillToWorkspaceAutomationForm(form, skillId, skillDefaults));
  // A skill that declares a risk is attached only after the user confirms it.
  const requestAddSkill = (skillId: string) => {
    if (getWorkspaceAutomationSkill(skillId)?.risk) {
      setRiskySkillId(skillId);
      return;
    }
    addSkill(skillId);
  };
  const riskySkill = riskySkillId ? getWorkspaceAutomationSkill(riskySkillId) : null;
  const addSuggestion = (suggestion: WorkspaceAutomationSuggestion) => {
    if (suggestion.kind === "skill") {
      requestAddSkill(suggestion.skill.id);
      return;
    }
    onChange(
      addSuggestedToolToWorkspaceAutomationForm(form, suggestion.toolId, {
        githubInstallationRepositoryId: skillDefaults.githubInstallationRepositoryId,
        gitlabPathWithNamespace: resolveDefaultGitlabProject(form, gitlabProjects)
          ?.pathWithNamespace,
        bitbucketRepositoryFullName: resolveDefaultBitbucketRepository(form, bitbucketRepositories)
          ?.fullName,
        semrushConnectionId:
          usableSemrushConnections.length === 1 ? usableSemrushConnections[0]?.id : undefined,
        zernioConnectionId:
          usableZernioConnections.length === 1 ? usableZernioConnections[0]?.id : undefined,
      }),
    );
  };

  const content = (
    <>
      <Rows tagName="section" spacing="1.5u">
        {/* The actions drop under the name when both do not fit, as with the assistant open. */}
        <Row
          spacing="1.5u"
          alignX="spaceBetween"
          alignY="start"
          wrap="wrap"
          constrainChildren={false}
        >
          <Column minWidth="16rem" alignY="start">
            <Label htmlFor="automation-name" visuallyHidden>
              <FormattedMessage {...automationEditorMessages.automationNameLabel} />
            </Label>
            <Row spacing="1u" alignY="center" constrainChildren={false}>
              <Input
                id="automation-name"
                value={form.name}
                disabled={disabled}
                placeholder={intl.formatMessage(
                  automationEditorMessages.untitledAutomationPlaceholder,
                )}
                variant="title"
                size="lg"
                onChange={(event) => onChange({ ...form, name: event.target.value })}
              />
              {unsaved.has("name") ? <UnsavedMark /> : null}
            </Row>
            <FieldError size="xsmall">{errors.name}</FieldError>
          </Column>
          {actions ? (
            <Box display="flex" flexWrap="wrap" alignY="center" spacing="1u">
              {actions}
            </Box>
          ) : null}
        </Row>
        {actionsFailure}
        {renderStartedRuns?.(activeTab === "history" ? undefined : () => setActiveTab("history"))}

        <Row
          spacing="1.5u"
          spacingY="1u"
          alignY="center"
          wrap="wrap"
          constrainChildren={false}
          width="auto"
          textSize="small"
          textTone="subtle"
        >
          <label className="flex items-center gap-2 text-foreground">
            <Checkbox
              checked={form.status === "active"}
              disabled={disabled || !canActivate}
              onCheckedChange={(checked) =>
                onChange({
                  ...form,
                  status: checked === true ? "active" : "paused",
                })
              }
            />
            <Text tagName="span" size="inherit">
              <FormattedMessage {...automationEditorMessages.statusActive} />
            </Text>
          </label>
          {unsaved.has("status") ? <UnsavedMark /> : null}
          {renderOwner ? (
            <>
              <MetadataSeparator />
              {renderOwner(ownerFailure)}
            </>
          ) : null}
          <MetadataSeparator />
          <HeaderProjectSelector
            disabled={disabled}
            form={form}
            isError={connections.projectsFailed}
            isLoading={connections.projectsLoading}
            onChange={onChange}
            projects={projects}
          />
          {unsaved.has("project") ? <UnsavedMark /> : null}
          <MetadataSeparator />
          <HeaderModelSelector disabled={disabled} form={form} onChange={onChange} />
          {unsaved.has("model") ? <UnsavedMark /> : null}
          {form.triggerMode !== "manual" ? (
            <>
              <MetadataSeparator />
              <Text tagName="span" size="inherit">
                {triggerSummary(intl, form, repositories, projects)}
              </Text>
            </>
          ) : null}
          <MetadataSeparator />
          <Text tagName="span" size="inherit">
            {intl.formatMessage(automationEditorMessages.toolCount, {
              count: toolCount(form),
            })}
          </Text>
        </Row>
        {ownerFailure.notice}
        <FieldError size="xsmall">{errors.projectId}</FieldError>
        {!canActivate ? (
          <Text size="xsmall" tone="subtle">
            <FormattedMessage {...automationEditorMessages.activateRequiresTool} />
          </Text>
        ) : null}
        <FieldError size="xsmall">{errors.form}</FieldError>
      </Rows>

      {assistant?.summary}

      <Tabs
        spacing="3u"
        value={activeTab}
        onValueChange={(value) => setActiveTab(value as AutomationEditorTab)}
      >
        {/* A new automation has settings only, and one tab is no choice to offer. */}
        {hasHistory ? (
          // The rule runs the editor's width, and the active tab's underline sits on it.
          <Box border="bottom">
            <TabsList variant="line">
              <TabsTrigger value="settings">
                <FormattedMessage {...automationEditorMessages.settingsTab} />
              </TabsTrigger>
              <TabsTrigger value="history">
                <FormattedMessage {...automationEditorMessages.runHistoryTab} />
              </TabsTrigger>
            </TabsList>
          </Box>
        ) : null}

        <TabsContent value="settings" spacing="3u">
          {renderTriggerSettings(unsaved.has("trigger"))}

          <EditorSection
            title={intl.formatMessage(automationEditorMessages.agentInstructionsSection)}
            optional={form.skillIds.length > 0}
            unsaved={unsaved.has("instructions")}
            titleAside={
              <SuggestionChips
                disabled={disabled}
                shownKeys={shownSuggestionKeys}
                suggestions={suggestions}
                onAdd={addSuggestion}
                onDismiss={(suggestion) =>
                  setDismissedSuggestions((current) => new Set(current).add(suggestion.key))
                }
              />
            }
            // Above the right edge of the text box it helps to fill in.
            titleEnd={assistant?.button}
          >
            <Textarea
              id="automation-instructions"
              value={form.instructions}
              disabled={disabled}
              minHeight="xlarge"
              resize="vertical"
              placeholder={intl.formatMessage(
                form.skillIds.length > 0
                  ? automationEditorMessages.instructionsWithSkillsPlaceholder
                  : automationEditorMessages.instructionsPlaceholder,
              )}
              onChange={(event) => onChange({ ...form, instructions: event.target.value })}
            />
            <FieldError size="xsmall">{errors.instructions}</FieldError>
          </EditorSection>

          <SkillsSettings
            connections={skillConnections}
            hidesCrowdin={connections.hiddenTools?.includes("crowdin") ?? false}
            disabled={disabled}
            error={errors.skills}
            unsaved={unsaved.has("skills")}
            form={form}
            onAddSkill={requestAddSkill}
            onChange={onChange}
          />

          <ToolsSettings
            connections={connections}
            disabled={disabled}
            errors={errors}
            form={form}
            guidelineLink={guidelineLink}
            knowledgeAvailable={knowledgeAvailable}
            onChange={onChange}
            onConnectService={onConnectService}
            renderIntegrationsLink={renderIntegrationsLink}
            renderToolDefaults={renderToolDefaults}
            renderToolSettings={renderToolSettings}
            renderToolValues={renderToolValues}
            unsaved={unsaved.has("tools")}
          />
        </TabsContent>

        {hasHistory ? (
          <TabsContent value="history" spacing="1.5u">
            {onRefreshRunHistory ? (
              <Row spacing="0" alignX="end" width="auto">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  pending={runHistoryRefreshing}
                  onClick={onRefreshRunHistory}
                >
                  <ArrowClockwiseIcon data-icon="inline-start" />
                  <FormattedMessage {...automationEditorMessages.refreshRunHistory} />
                </Button>
              </Row>
            ) : null}
            <RunHistoryTable runs={runHistory ?? []} openRunId={openRunId} />
          </TabsContent>
        ) : null}
      </Tabs>

      <ConfirmDialog
        open={riskySkill !== null}
        onOpenChange={(open) => {
          if (!open) {
            setRiskySkillId(null);
          }
        }}
        title={intl.formatMessage(automationEditorMessages.riskySkillTitle, {
          name: riskySkill?.name ?? "",
        })}
        description={riskySkill?.risk}
        cancelLabel={<FormattedMessage {...automationEditorMessages.riskySkillCancel} />}
        confirmLabel={<FormattedMessage {...automationEditorMessages.riskySkillConfirm} />}
        icon={PlusIcon}
        onConfirm={() => {
          if (riskySkillId) {
            addSkill(riskySkillId);
          }
          setRiskySkillId(null);
        }}
      />
    </>
  );

  return (
    <div ref={editorRef} className="mx-auto w-full max-w-5xl">
      {saveForm ? (
        <SaveForm {...saveForm} changes={unsaved.size}>
          {content}
        </SaveForm>
      ) : (
        <Rows spacing="3u">{content}</Rows>
      )}
    </div>
  );
}
