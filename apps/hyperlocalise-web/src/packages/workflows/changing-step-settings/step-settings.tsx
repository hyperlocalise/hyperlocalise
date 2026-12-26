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
import { IconTile } from "@/components/ui/icon-tile";
import {
  normalizeDifferentReviewer,
  type DifferentReviewer,
} from "@/lib/projects/jobs/different-reviewer";
import { isComposing } from "@ui-sdk/core";
import {
  createElement,
  Fragment,
  useEffect,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
} from "react";

import {
  WorkflowJsonValue,
  StepDataPanel,
} from "@/packages/workflows/setting-up-steps/step-data-panel";
import type { SourceUploadFields } from "@/packages/workflows/choosing-source-files/source-upload-fields";
import type { StepChannelField } from "@/packages/workflows/setting-up-steps/step-channel-field";
import type { StepIssueDestinationField } from "@/packages/workflows/setting-up-steps/step-issue-destination-field";
import type { TestDataPanel } from "@/packages/workflows/testing-steps/test-data-panel";
import { DecideFields } from "@/packages/workflows/setting-up-steps/decide-fields";
import {
  PortMark,
  WorkflowBoundField,
  type BoundPort,
} from "@/packages/workflows/using-earlier-steps/bound-field";
import {
  TaskClaimAccessNote,
  TaskOpensAfterField,
  type TaskSplitField,
} from "@/packages/workflows/choosing-work/task-fields";
import { workStepScope } from "@/packages/workflows/choosing-work/work-scope";
import { workScopeMessages } from "@/packages/workflows/choosing-work/work-scope.messages";
import {
  WorkWhatConvertButton,
  type WorkWhatLine,
} from "@/packages/workflows/choosing-work/work-what-line";
import {
  ConcatenateConfig,
  TextTemplateConfig,
} from "@/packages/workflows/setting-up-steps/text-step-fields";
import {
  NotifySendFields,
  NotifySlackSendFields,
} from "@/packages/workflows/setting-up-steps/notify-send-fields";
import { WorkflowMessageField } from "@/packages/workflows/using-earlier-steps/message-field";
import type {
  WorkflowBinding,
  WorkflowNodeContract,
  VisualWorkflowRfEdge,
} from "@/lib/visual-workflows/schema/types";
import {
  ArrowsClockwiseIcon,
  CaretDownIcon,
  ArrowLeftIcon,
  CaretUpIcon,
  TrashIcon,
  PlusIcon,
  CaretRightIcon,
  CheckIcon,
  XIcon,
} from "@phosphor-icons/react";
import { FormattedMessage, useIntl, type IntlShape, type MessageDescriptor } from "react-intl";

import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Combobox,
  ComboboxChip,
  ComboboxChips,
  ComboboxChipsInput,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxItem,
  ComboboxList,
  ComboboxValue,
} from "@/components/ui/combobox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Grid } from "@/components/ui/layout/grid";
import { List } from "@/components/ui/list";
import { Box } from "@/components/ui/layout/box";
import { Column } from "@/components/ui/layout/column";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Textarea } from "@/components/ui/textarea";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Text, Title, TypographyP } from "@/components/ui/typography";
import { Language } from "@/components/ui/language";
import { translationQaCheckTypes } from "@/packages/qa/setting-checks/qa-check";
import {
  catalogItemByType,
  createAssignmentRule,
  createCoalesceInputId,
  createComparisonOperandId,
  createMergeInputId,
  createObjectPortId,
  createReturnOutputId,
  createSequenceOutputId,
  isTriggerType,
} from "@/lib/visual-workflows/catalog/node-catalog";
import { createSwitchCaseId } from "@/lib/visual-workflows/schema/switch-cases";
import {
  isVisualTriggerCatalogType,
  VISUAL_TRIGGER_TYPES,
} from "@/lib/visual-workflows/editor/visual-workflow-editor-graph";
import type {
  HttpAuthType,
  HttpMethod,
  VisualAssignmentRule,
  VisualAssigneeSource,
  VisualAssignmentStrategy,
  VisualJobTemplateStepAssignment,
  VisualTaskAudienceRow,
  VisualArrayTransformOperation,
  VisualCatalogType,
  VisualComparisonOperand,
  VisualComparisonOperator,
  VisualIssuePriority,
  VisualJobChangedJobKind,
  VisualKeyValuePair,
  VisualNodeConfig,
  VisualNodeErrorBehavior,
  VisualSubworkflowField,
  VisualTaskStep,
  VisualTranslationModel,
  VisualWorkflowGithubTriggerEvent,
  VisualWorkflowJobChangedTriggerConfig,
  VisualWorkflowRfNode,
  VisualWorkflowValidationIssue,
  WorkflowValueType,
} from "@/lib/visual-workflows/schema/types";
import {
  JOB_CHANGED_JOB_KINDS,
  VISUAL_ISSUE_PRIORITIES,
  VISUAL_ISSUE_TRACKERS,
  VISUAL_TMS_PROVIDERS,
} from "@/lib/visual-workflows/schema/types";
import type { VisualWorkflowV3ValidationIssue } from "@/lib/visual-workflows/validation/validate-workflow-v3";

import {
  contentSyncNeedsProviderFolder,
  contentSyncNeedsPathTemplate,
  defaultContentSyncProjectFolder,
  type WorkflowSyncProvider,
} from "@/lib/agents/content-sync/content-sync-types";

import { changingStepSettingsMessages as messages } from "./changing-step-settings.messages";
import { arrangingStepsMessages } from "@/packages/workflows/arranging-steps/arranging-steps.messages";
import { settingUpStepsMessages } from "@/packages/workflows/setting-up-steps/setting-up-steps.messages";
import { WorkflowIssueList } from "@/packages/workflows/checking-workflows/issue-list";
import { getVisualWorkflowDataEdgeBinding } from "@/lib/visual-workflows/editor/visual-workflow-data-ports";
import {
  listUpstreamFields,
  upstreamNodeIds,
} from "@/lib/visual-workflows/editor/visual-workflow-upstream-fields";
import { getWorkflowInputFields } from "@/lib/visual-workflows/catalog/node-contracts";
import {
  VISUAL_AI_AGENT_SKILLS,
  VISUAL_AI_AGENT_TOOL_IDS,
  missingVisualAiAgentSkillTools,
  visualAiAgentToolConflict,
  visualAiAgentToolsForSkill,
  type VisualAiAgentToolId,
} from "@/lib/visual-workflows/catalog/ai-agent-tools";
import { WORKFLOW_LIMITS } from "@/lib/visual-workflows/runtime/limits";
import { cn } from "@/lib/primitives/cn";
import { engineNote } from "@/components/model-picker/engine-note";
import { formatModelName } from "@/lib/models/format-model-name";
import { llmProviderContentEditoralog } from "@/lib/providers/shared/catalog";
import {
  choiceProviderLabel,
  isMachineTranslationChoice,
  type MachineTranslationChoice,
  type ModelChoice,
} from "@/lib/providers/shared/model-preferences";
import { stepHintMessage, stepTitleMessage } from "@/packages/workflows/adding-steps/step-picker";
import { templateSourceStep } from "@/packages/workflows/arranging-steps/step-summary";
import {
  canRunForReal,
  isMockable,
  type MissingTestValue,
  type VisualWorkflowTestData,
  type VisualWorkflowTestFailure,
} from "@/lib/visual-workflows/editor/visual-workflow-test-data";
import type {
  StepMemberOption,
  StepModelKeyOption,
  StepProjectOption,
  StepResources,
} from "./step-resources";
import { isErr } from "@/lib/primitives/result/results";
import type {
  JobTemplateBody,
  JobTemplateRecord,
  JobTemplateStep,
} from "@/lib/projects/job-templates/job-template-types";
import {
  expandJobTemplateNode,
  findTaskChainAround,
  readTaskChainAsJobTemplate,
  replaceTaskChainWithApplyNode,
  type NextNodeId,
  type TaskChainError,
  type TaskChainTemplate,
} from "@/lib/visual-workflows/editor/job-template-conversion";
import { applyJobTemplateMessages as jobTemplateMessages } from "@/packages/workflows/setting-up-steps/apply-job-template.messages";
import { deriveReusableWorkflowContract } from "@/lib/visual-workflows/validation/subworkflow-validation";
import {
  JOB_CHANGE_EVENT_TYPES,
  JOB_STATUSES,
  type JobChangeEventType,
  type JobStatus,
} from "@/lib/job-change-events/job-change-events-contract";

const ANY_PROJECT_VALUE = "__any_project__";
const UNASSIGNED_VALUE = "__unassigned__";
const KEEP_ASSIGNEE_VALUE = "__keep_assignee__";
const NO_JOB_STATUS_VALUE = "__no_job_status__";
const DEFAULT_ISSUE_PRIORITY_VALUE = "__default_priority__";
const ONLY_ENABLED_REPOSITORY_VALUE = "__only_enabled_repository__";
// Content sync runs for GitHub and GitLab only; other providers fail at run time.
type StepSyncProvider = "github" | "gitlab" | "bitbucket";
const CONTENT_SYNC_PROVIDERS: StepSyncProvider[] = ["github", "gitlab", "bitbucket"];

const HTTP_METHODS: HttpMethod[] = ["GET", "POST", "PUT", "PATCH", "DELETE"];
const ERROR_BEHAVIORS: VisualNodeErrorBehavior[] = ["stop", "continue", "branch"];
const GITHUB_EVENTS: VisualWorkflowGithubTriggerEvent[] = ["push", "pull_request"];
const TIMEZONES = ["UTC", "America/New_York", "America/Los_Angeles", "Europe/London", "Asia/Tokyo"];

/** The parts of a step's settings, one shown at a time. */
export type StepSettingsTab = "configuration" | "outputs" | "test";

const STEP_SETTINGS_TABS = [
  { value: "configuration", message: messages.configurationTab },
  { value: "outputs", message: messages.outputsTab },
  { value: "test", message: messages.testTab },
] as const;

export type CreateJobTemplateResult =
  | { ok: true; jobTemplate: JobTemplateRecord }
  | { ok: false; error: string; message?: string };

/** A webhook trigger's address: not there before the first save, and then loaded. */
export type WebhookUrl =
  | { status: "unsaved" | "loading" | "failed" }
  | { status: "ready"; url: string };

/** The fields that load something of their own, which the app connects. */
export type ConnectedStepFields = {
  /** Picks a saved credential. Without it a step offers none. */
  credentialField?: (field: { value?: string; onChange: (id: string) => void }) => ReactNode;
  channelField: (field: Omit<ComponentProps<typeof StepChannelField>, "channels">) => ReactNode;
  issueDestinationField: (
    field: Omit<ComponentProps<typeof StepIssueDestinationField>, "destinations" | "onConnect">,
  ) => ReactNode;
  workWhatLine: (
    line: Pick<
      ComponentProps<typeof WorkWhatLine>,
      "node" | "nodes" | "edges" | "stepTitle" | "invalid" | "onChangeConfig"
    >,
  ) => ReactNode;
  taskSplitField: (
    field: Omit<ComponentProps<typeof TaskSplitField>, "count"> & {
      nodes: readonly VisualWorkflowRfNode[];
    },
  ) => ReactNode;
  sourceUploadFields: (
    fields: Omit<ComponentProps<typeof SourceUploadFields>, "browsing">,
  ) => ReactNode;
  testDataPanel: (panel: Omit<ComponentProps<typeof TestDataPanel>, "pastSyncPicker">) => ReactNode;
};

/**
 * The settings of the selected step: its own form, the outputs it gives and what it uses in a
 * test run.
 */
export function StepSettings({
  node,
  nodes = [],
  edges = [],
  onChangeContract,
  resources,
  connectedFields,
  webhookUrl,
  jobTemplates,
  onCreateJobTemplate,
  issues,
  onSelectNode,
  onShowNode,
  onBack,
  onChangeConfig,
  onChangeNodeType,
  onDeleteNode,
  testData,
  allTestData,
  missingTestValues = [],
  onChangeTestData,
  testRunsForReal,
  onChangeTestRunsForReal,
  testFailure,
  onChangeTestFailure,
  requestedTab,
  onDisconnectInput,
  onPointStep,
  onReplaceGraph,
  nextNodeId,
}: {
  node: VisualWorkflowRfNode;
  resources: StepResources;
  connectedFields: ConnectedStepFields;
  webhookUrl: WebhookUrl;
  /** The workspace's job templates, archived ones included, or undefined until they are loaded. */
  jobTemplates: readonly JobTemplateRecord[] | undefined;
  onCreateJobTemplate: (body: JobTemplateBody) => Promise<CreateJobTemplateResult>;
  nodes?: readonly VisualWorkflowRfNode[];
  edges?: readonly VisualWorkflowRfEdge[];
  onChangeContract?: (patch: WorkflowNodeContract) => void;
  issues: readonly (VisualWorkflowValidationIssue | VisualWorkflowV3ValidationIssue)[];
  /** Called with the step an issue is about when its line is clicked. */
  onSelectNode?: (nodeId: string) => void;
  /** Called with the step an issue is about when it is asked to be shown on the canvas. */
  onShowNode?: (nodeId: string) => void;
  onBack: () => void;
  onChangeConfig: (config: VisualNodeConfig) => void;
  onChangeNodeType: (type: VisualCatalogType) => void;
  onDeleteNode: () => void;
  /** The step's test data, shown on its Test tab with `onChangeTestData`. */
  testData?: Record<string, unknown>;
  /** Every step's test data, so a source field of an earlier step can be picked before a run. */
  allTestData?: VisualWorkflowTestData;
  /** The values of this step a test run needs and does not have. */
  missingTestValues?: readonly MissingTestValue[];
  onChangeTestData?: (value: Record<string, unknown>) => void;
  /** Whether test runs run this step for real; the choice is offered with its handler. */
  testRunsForReal?: boolean;
  onChangeTestRunsForReal?: (real: boolean) => void;
  /** The error this step fails with in a test run, or undefined when it succeeds. */
  testFailure?: VisualWorkflowTestFailure;
  onChangeTestFailure?: (failure: VisualWorkflowTestFailure | undefined) => void;
  /** Opens a tab from outside the panel; a new `key` opens it again. */
  requestedTab?: { tab: StepSettingsTab; key: number };
  /** Removes the data wire that feeds one of this step's settings. */
  onDisconnectInput?: (portId: string) => void;
  /** Called with the step a value under the pointer comes from, and with null when it leaves. */
  onPointStep?: (nodeId: string | null) => void;
  /** Swaps steps for others in one undo step, then selects `selectId`. */
  onReplaceGraph?: (
    graph: { nodes: VisualWorkflowRfNode[]; edges: VisualWorkflowRfEdge[] },
    selectId: string,
  ) => void;
  /** The id a step added by an editor action takes. */
  nextNodeId?: NextNodeId;
}) {
  const intl = useIntl();
  const { config } = node.data;
  // A called workflow stays on its version when a newer one is published, until it is picked again.
  const pinnedWorkflow =
    config.kind === "flow.call_workflow"
      ? resources.workflows.find(
          (workflow) =>
            workflow.id === config.workflowId && workflow.publishedVersion !== config.version,
        )
      : undefined;
  const isTrigger = isTriggerType(node.data.catalogType);
  // The settings and inputs of this step that an issue names.
  const invalidFields = new Set(
    issues.flatMap((issue) => (issue.nodeId === node.id && issue.field ? [issue.field] : [])),
  );
  const inputFields = getWorkflowInputFields({
    id: node.id,
    type: node.data.catalogType,
    config: node.data.config,
    inputs: node.data.inputs,
    outputFields: node.data.outputFields,
  });
  const upstreamFields = listUpstreamFields({ node, nodes, edges, testData: allTestData });
  const upstreamIds = upstreamNodeIds(node.id, edges);
  const triggerId = nodes.find((step) => isTriggerType(step.data.catalogType))?.id;
  const jobChangedTrigger = nodes.find((step) => step.data.config.kind === "trigger.job_changed")
    ?.data.config;
  const jobChangedProjectId =
    jobChangedTrigger?.kind === "trigger.job_changed" ? jobChangedTrigger.projectId : undefined;
  const stepTitle = (nodeId: string) => {
    const step = nodes.find((entry) => entry.id === nodeId);
    return step ? intl.formatMessage(stepTitleMessage(step.data.catalogType)) : nodeId;
  };
  const removeBinding = (portId: string) => {
    const inputs = { ...node.data.inputs };
    delete inputs[portId];
    onChangeContract?.({ inputs });
  };
  /** Puts a fixed value or template stored by an older version into the setting's own box. */
  const adoptBinding = (portId: string, binding: WorkflowBinding) => {
    const text =
      binding.kind === "template"
        ? binding.template
        : binding.kind === "literal"
          ? typeof binding.value === "string" || typeof binding.value === "number"
            ? binding.value
            : JSON.stringify(binding.value)
          : undefined;
    if (text !== undefined) {
      onChangeConfig({ ...config, [portId]: text } as VisualNodeConfig);
    }
    removeBinding(portId);
  };
  /** A setting's port and what feeds it: a wire on the canvas, or a binding stored earlier. */
  const portFor = (portId: string): BoundPort => {
    const field = inputFields.find((entry) => entry.name === portId);
    const wired = getVisualWorkflowDataEdgeBinding({ nodeId: node.id, portId, edges });
    const binding = node.data.inputs?.[portId];
    const source = wired
      ? {
          nodeId: wired.nodeId,
          label: stepTitle(wired.nodeId),
          detail: wired.path.join(" › "),
          removeLabel: intl.formatMessage(messages.disconnectInput),
          onRemove: onDisconnectInput ? () => onDisconnectInput(portId) : undefined,
        }
      : binding
        ? {
            nodeId:
              binding.kind === "reference"
                ? binding.nodeId === "$trigger"
                  ? triggerId
                  : binding.nodeId
                : undefined,
            label:
              binding.kind === "reference"
                ? stepTitle(
                    binding.nodeId === "$trigger" ? (triggerId ?? binding.nodeId) : binding.nodeId,
                  )
                : binding.kind === "literal"
                  ? intl.formatMessage(messages.fixedValueSource)
                  : binding.kind === "template"
                    ? intl.formatMessage(messages.templateSource)
                    : intl.formatMessage(messages.credentialSource),
            detail:
              binding.kind === "reference"
                ? binding.path.join(" › ")
                : binding.kind === "literal"
                  ? JSON.stringify(binding.value)
                  : binding.kind === "template"
                    ? binding.template
                    : undefined,
            // A fixed value or template is typed into the box since this version of the panel.
            ...((binding.kind === "literal" || binding.kind === "template") &&
            !portId.startsWith("value.")
              ? {
                  removeLabel: intl.formatMessage(messages.editBindingAsText),
                  onRemove: onChangeContract ? () => adoptBinding(portId, binding) : undefined,
                }
              : {
                  removeLabel: intl.formatMessage(messages.removeBinding),
                  onRemove: onChangeContract ? () => removeBinding(portId) : undefined,
                }),
          }
        : undefined;
    return {
      id: portId,
      type: field?.type ?? "string",
      required: field?.required ?? false,
      source,
      fields: upstreamFields,
      stepTitle,
      runsBefore: (nodeId) => upstreamIds.has(nodeId),
      triggerId,
      onPoint: onPointStep,
    };
  };
  const connectedInputProps = (portId: string) => ({
    port: portFor(portId),
    invalid: invalidFields.has(portId),
  });
  // Inputs that only a wire can feed, such as a Call workflow's or a Return's values.
  // Create/Merge object ports are shown with their field editors, not again at the bottom.
  const wireOnlyInputs = inputFields.filter(
    (field) =>
      field.name.startsWith("value.") &&
      config.kind !== "logic.create_object" &&
      config.kind !== "logic.merge_objects" &&
      config.kind !== "logic.compare" &&
      config.kind !== "ai.decide" &&
      config.kind !== "logic.text_template" &&
      config.kind !== "logic.concatenate",
  );

  // The tab stays as chosen from step to step, and starts over when the panel is opened again.
  const [tab, setTab] = useState<StepSettingsTab>("configuration");
  useEffect(() => {
    if (requestedTab) setTab(requestedTab.tab);
  }, [requestedTab]);
  const hasTestTab = Boolean(onChangeTestData) && isMockable(node.data.catalogType);
  const canRunStepForReal = canRunForReal(node.data.catalogType);
  // A step without a Test tab shows its own form while that tab is the chosen one.
  const shownTab = tab === "test" && !hasTestTab ? "configuration" : tab;
  /** Shows the step's own form, where its issues are marked, whichever tab was open. */
  const showIssueTab = () => setTab("configuration");
  const [failOpen, setFailOpen] = useState(false);

  return (
    <Tabs
      value={shownTab}
      onValueChange={(value) => setTab(value as StepSettingsTab)}
      spacing="0"
      height="fill"
    >
      {/* Back and Delete step are icons, so the tabs fit beside them in the panel's one header row. */}
      <Box
        display="flex"
        alignY="center"
        spacing="1u"
        border="bottom"
        paddingX="1.5u"
        paddingY="1u"
      >
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={intl.formatMessage(messages.backToPicker)}
                onClick={onBack}
              >
                <ArrowLeftIcon />
              </Button>
            }
          />
          <TooltipContent side="bottom">
            <FormattedMessage {...messages.backToPicker} />
          </TooltipContent>
        </Tooltip>
        {onChangeContract ? (
          <TabsList
            aria-label={intl.formatMessage(messages.stepSettingsTabs)}
            width="fill"
            size="small"
          >
            {STEP_SETTINGS_TABS.filter((entry) => entry.value !== "test" || hasTestTab).map(
              (entry) => (
                // A tab is as wide as its name and gives way only when the row runs out of room.
                <TabsTrigger key={entry.value} value={entry.value} truncate>
                  <FormattedMessage {...entry.message} />
                </TabsTrigger>
              ),
            )}
          </TabsList>
        ) : null}
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                type="button"
                variant="destructive"
                size="icon-sm"
                selfAlign="end"
                aria-label={intl.formatMessage(arrangingStepsMessages.deleteStep)}
                onClick={onDeleteNode}
              >
                <TrashIcon />
              </Button>
            }
          />
          <TooltipContent side="bottom">
            <FormattedMessage {...arrangingStepsMessages.deleteStep} />
          </TooltipContent>
        </Tooltip>
      </Box>
      {/* Names the step being edited, which the canvas marks only with its selection band. */}
      <Box
        display="flex"
        alignY="start"
        spacing="1.5u"
        border="bottom"
        paddingX="2u"
        paddingY="1.5u"
      >
        <IconTile tone="content">
          {createElement(catalogItemByType(node.data.catalogType).icon, {
            className: "size-4 text-foreground",
            "aria-hidden": true,
          })}
        </IconTile>
        <Rows spacing="0.25u" minWidth="0">
          <Title tagName="h2" lineClamp={1} typographyRole="group-title" tone="content">
            <FormattedMessage {...stepTitleMessage(node.data.catalogType)} />
          </Title>
          <Text size="small" wrapStyle="pretty" tone="subtle">
            <FormattedMessage {...stepHintMessage(node.data.catalogType)} />
          </Text>
        </Rows>
      </Box>
      {onChangeContract ? (
        <>
          {hasTestTab && onChangeTestData ? (
            <TabsContent value="test" padding="2u" overflow="auto">
              {connectedFields.testDataPanel({
                node,
                value: testData,
                missing: missingTestValues,
                projects: resources.projects,
                onChange: onChangeTestData,
                runsForReal: testRunsForReal,
                onRunsForRealChange: canRunStepForReal ? onChangeTestRunsForReal : undefined,
                failure: testFailure,
                onFailureChange: canRunStepForReal ? onChangeTestFailure : undefined,
              })}
            </TabsContent>
          ) : null}
          <TabsContent value="outputs" padding="2u" overflow="auto">
            <StepDataPanel
              section="outputs"
              node={node}
              edges={edges}
              onChange={onChangeContract}
            />
          </TabsContent>
        </>
      ) : null}
      <TabsContent value="configuration" spacing="2u" padding="2u" overflow="auto">
        {/* Without the tabs nothing else names this part. */}
        {onChangeContract ? null : (
          <Title tagName="h2" typographyRole="group-title">
            <FormattedMessage {...messages.configTitle} />
          </Title>
        )}
        {isTrigger ? (
          <SelectField
            id="vw-trigger-type"
            label={intl.formatMessage(messages.triggerType)}
            value={node.data.catalogType}
            items={VISUAL_TRIGGER_TYPES.map((type) => ({
              value: type,
              label: intl.formatMessage(stepTitleMessage(type)),
            }))}
            onValueChange={(value) => {
              if (!value || !isVisualTriggerCatalogType(value)) {
                return;
              }
              onChangeNodeType(value);
            }}
          />
        ) : null}
        {config.kind === "action.http" ? (
          <>
            <SelectField
              id="vw-http-method"
              label={intl.formatMessage(settingUpStepsMessages.httpMethod)}
              value={config.method}
              items={HTTP_METHODS.map((method) => ({ value: method, label: method }))}
              onValueChange={(value) => {
                if (!value || !isHttpMethod(value)) {
                  return;
                }
                onChangeConfig({ ...config, method: value });
              }}
            />
            <TextField
              id="vw-http-idempotency"
              label={intl.formatMessage({
                defaultMessage: "Provider idempotency header (optional)",
                id: "DCJppnaACE",
                description: "HTTP provider supported idempotency header name",
              })}
              value={config.idempotencyHeader ?? ""}
              onChange={(value) =>
                onChangeConfig({ ...config, idempotencyHeader: value || undefined })
              }
            />
            <TextField
              id="vw-http-url"
              label={intl.formatMessage(settingUpStepsMessages.httpUrl)}
              value={config.url}
              {...connectedInputProps("url")}
              onChange={(value) => onChangeConfig({ ...config, url: value })}
              placeholder="https://"
            />
            <KeyValueEditor
              label={intl.formatMessage(settingUpStepsMessages.httpQueryParams)}
              pairs={config.queryParams ?? []}
              onChange={(pairs) => onChangeConfig({ ...config, queryParams: pairs })}
            />
            <KeyValueEditor
              label={intl.formatMessage(settingUpStepsMessages.httpHeaders)}
              pairs={config.headers ?? []}
              onChange={(pairs) => onChangeConfig({ ...config, headers: pairs })}
            />
            <SelectField
              id="vw-http-body-type"
              label={intl.formatMessage(settingUpStepsMessages.httpBodyType)}
              value={config.bodyType ?? "none"}
              items={[
                { value: "none", label: intl.formatMessage(messages.httpBodyNone) },
                { value: "json", label: intl.formatMessage(messages.httpBodyJson) },
                { value: "text", label: intl.formatMessage(messages.httpBodyText) },
              ]}
              onValueChange={(value) => {
                if (value !== "none" && value !== "json" && value !== "text") {
                  return;
                }
                onChangeConfig({ ...config, bodyType: value });
              }}
            />
            {(config.bodyType ?? "none") !== "none" ? (
              <TextAreaField
                id="vw-http-body"
                label={intl.formatMessage(settingUpStepsMessages.httpBody)}
                value={config.body ?? ""}
                {...connectedInputProps("body")}
                onChange={(value) => onChangeConfig({ ...config, body: value })}
                placeholder='{"key": "{{trigger.id}}"}'
              />
            ) : null}
            <SelectField
              id="vw-http-auth-type"
              label={intl.formatMessage(settingUpStepsMessages.httpAuthType)}
              value={config.auth?.type ?? "none"}
              items={[
                { value: "none", label: intl.formatMessage(messages.httpAuthNone) },
                { value: "bearer", label: intl.formatMessage(messages.httpAuthBearer) },
                { value: "api_key", label: intl.formatMessage(messages.httpAuthApiKey) },
              ]}
              onValueChange={(value) => {
                if (!value || !isHttpAuthType(value)) {
                  return;
                }
                onChangeConfig({
                  ...config,
                  auth: { ...config.auth, type: value, token: config.auth?.token ?? "" },
                });
              }}
            />
            {(config.auth?.type ?? "none") !== "none" ? (
              <>
                {connectedFields.credentialField?.({
                  value: config.auth?.credentialId,
                  onChange: (credentialId) =>
                    onChangeConfig({
                      ...config,
                      auth: {
                        type: config.auth?.type ?? "bearer",
                        credentialId,
                        headerName: config.auth?.headerName,
                      },
                    }),
                })}
                {config.auth?.type === "api_key" ? (
                  <TextField
                    id="vw-http-auth-header"
                    label={intl.formatMessage(messages.httpAuthHeaderName)}
                    value={config.auth?.headerName ?? "X-API-Key"}
                    onChange={(value) =>
                      onChangeConfig({
                        ...config,
                        auth: {
                          type: "api_key",
                          credentialId: config.auth?.credentialId,
                          headerName: value,
                        },
                      })
                    }
                  />
                ) : null}
              </>
            ) : null}
            <CheckboxField
              id="vw-http-parse-json"
              label={intl.formatMessage(settingUpStepsMessages.httpParseJson)}
              checked={config.parseJsonBody ?? true}
              onCheckedChange={(checked) =>
                onChangeConfig({ ...config, parseJsonBody: checked === true })
              }
            />
          </>
        ) : null}
        {config.kind === "logic.if" ? (
          <TextAreaField
            id="vw-if-condition"
            label={intl.formatMessage(settingUpStepsMessages.ifCondition)}
            value={config.condition}
            {...connectedInputProps("condition")}
            onChange={(value) => onChangeConfig({ ...config, condition: value })}
          />
        ) : null}
        {config.kind === "logic.switch" ? (
          <>
            <TextAreaField
              id="vw-switch-expression"
              label={intl.formatMessage(settingUpStepsMessages.switchExpression)}
              value={config.expression}
              {...connectedInputProps("expression")}
              onChange={(value) => onChangeConfig({ ...config, expression: value })}
              placeholder="{{nodes.http.json.status}}"
            />
            <Box display="grid" spacing="1u">
              <Label>
                <FormattedMessage {...settingUpStepsMessages.switchCases} />
              </Label>
              {config.cases.map((caseEntry, index) => (
                <Row key={caseEntry.id} spacing="1u" alignY="center" width="auto">
                  <Input
                    aria-label={intl.formatMessage(messages.switchCaseValue, { index: index + 1 })}
                    value={caseEntry.value}
                    onChange={(event) => {
                      const cases = config.cases.map((entry, caseIndex) =>
                        caseIndex === index ? { ...entry, value: event.target.value } : entry,
                      );
                      onChangeConfig({ ...config, cases });
                    }}
                    placeholder={intl.formatMessage(messages.switchCaseValue, {
                      index: index + 1,
                    })}
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label={intl.formatMessage(messages.removeSwitchCase, {
                      index: index + 1,
                    })}
                    disabled={config.cases.length <= 1}
                    onClick={() => {
                      onChangeConfig({
                        ...config,
                        cases: config.cases.filter((_, caseIndex) => caseIndex !== index),
                      });
                    }}
                  >
                    <TrashIcon className="size-4" />
                  </Button>
                </Row>
              ))}
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={config.cases.length >= 12}
                onClick={() =>
                  onChangeConfig({
                    ...config,
                    cases: [...config.cases, { id: createSwitchCaseId(), value: "" }],
                  })
                }
              >
                <PlusIcon className="size-4" />
                <FormattedMessage {...messages.addSwitchCase} />
              </Button>
            </Box>
          </>
        ) : null}
        {config.kind === "logic.merge" ? (
          <>
            <SelectField
              id="vw-merge-mode"
              label={intl.formatMessage(settingUpStepsMessages.mergeMode)}
              value={config.mode}
              items={[
                {
                  value: "all",
                  label: intl.formatMessage(messages.mergeModeAll),
                },
                {
                  value: "any",
                  label: intl.formatMessage(messages.mergeModeAny),
                },
                {
                  value: "first_success",
                  label: intl.formatMessage(messages.mergeModeFirstSuccess),
                },
              ]}
              onValueChange={(value) => {
                if (value === "all" || value === "any" || value === "first_success") {
                  onChangeConfig({
                    ...config,
                    mode: value,
                  });
                }
              }}
            />

            <Box display="grid" spacing="1u">
              <Label>
                <FormattedMessage {...settingUpStepsMessages.mergeInputs} />
              </Label>

              {config.inputs.map((input, index) => (
                <Row key={input.id} spacing="1u" alignY="center" width="auto">
                  <Input
                    aria-label={intl.formatMessage(messages.mergeInputName, {
                      index: index + 1,
                    })}
                    value={input.name}
                    placeholder={intl.formatMessage(messages.mergeInputName, {
                      index: index + 1,
                    })}
                    onChange={(event) => {
                      const inputs = config.inputs.map((entry, inputIndex) =>
                        inputIndex === index
                          ? {
                              ...entry,
                              name: event.target.value,
                            }
                          : entry,
                      );

                      onChangeConfig({
                        ...config,
                        inputs,
                      });
                    }}
                  />

                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    disabled={index === 0}
                    aria-label={intl.formatMessage(messages.moveMergeInputUp, {
                      index: index + 1,
                    })}
                    onClick={() => {
                      const inputs = [...config.inputs];
                      [inputs[index - 1], inputs[index]] = [inputs[index]!, inputs[index - 1]!];

                      onChangeConfig({
                        ...config,
                        inputs,
                      });
                    }}
                  >
                    <CaretUpIcon className="size-4" />
                  </Button>

                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    disabled={index === config.inputs.length - 1}
                    aria-label={intl.formatMessage(messages.moveMergeInputDown, {
                      index: index + 1,
                    })}
                    onClick={() => {
                      const inputs = [...config.inputs];
                      [inputs[index], inputs[index + 1]] = [inputs[index + 1]!, inputs[index]!];

                      onChangeConfig({
                        ...config,
                        inputs,
                      });
                    }}
                  >
                    <CaretDownIcon className="size-4" />
                  </Button>

                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    disabled={config.inputs.length <= 2}
                    aria-label={intl.formatMessage(messages.removeMergeInput, {
                      index: index + 1,
                    })}
                    onClick={() =>
                      onChangeConfig({
                        ...config,
                        inputs: config.inputs.filter((_, inputIndex) => inputIndex !== index),
                      })
                    }
                  >
                    <TrashIcon className="size-4" />
                  </Button>
                </Row>
              ))}

              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={config.inputs.length >= 32}
                onClick={() =>
                  onChangeConfig({
                    ...config,
                    inputs: [
                      ...config.inputs,
                      {
                        id: createMergeInputId(),
                        name: `Input ${config.inputs.length + 1}`,
                      },
                    ],
                  })
                }
              >
                <PlusIcon className="size-4" />
                <FormattedMessage {...messages.addMergeInput} />
              </Button>
            </Box>

            <TextField
              id="vw-merge-timeout"
              label={intl.formatMessage(settingUpStepsMessages.mergeTimeoutMs)}
              value={config.timeoutMs === undefined ? "" : String(config.timeoutMs)}
              onChange={(value) =>
                onChangeConfig({
                  ...config,
                  timeoutMs:
                    value.trim() === "" ? undefined : Number.parseInt(value, 10) || undefined,
                })
              }
            />
          </>
        ) : null}
        {config.kind === "logic.sequence" ? (
          <Box display="grid" spacing="1u">
            <Label>
              <FormattedMessage {...settingUpStepsMessages.sequenceOutputs} />
            </Label>

            {config.outputs.length === 0 ? (
              <TypographyP size="small" tone="subtle">
                <FormattedMessage {...messages.sequenceOutputsEmpty} />
              </TypographyP>
            ) : null}

            {config.outputs.map((output, index) => (
              <Row key={output.id} spacing="1u" alignY="center" width="auto">
                <Input
                  aria-label={intl.formatMessage(messages.sequenceOutputLabel, {
                    index: index + 1,
                  })}
                  value={output.label}
                  placeholder={intl.formatMessage(messages.sequenceOutputLabel, {
                    index: index + 1,
                  })}
                  onChange={(event) => {
                    const outputs = config.outputs.map((entry, outputIndex) =>
                      outputIndex === index
                        ? {
                            ...entry,
                            label: event.target.value,
                          }
                        : entry,
                    );

                    onChangeConfig({
                      ...config,
                      outputs,
                    });
                  }}
                />

                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  disabled={index === 0}
                  aria-label={intl.formatMessage(messages.moveSequenceOutputUp, {
                    index: index + 1,
                  })}
                  onClick={() => {
                    const outputs = [...config.outputs];

                    [outputs[index - 1], outputs[index]] = [outputs[index]!, outputs[index - 1]!];

                    onChangeConfig({
                      ...config,
                      outputs,
                    });
                  }}
                >
                  <CaretUpIcon className="size-4" />
                </Button>

                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  disabled={index === config.outputs.length - 1}
                  aria-label={intl.formatMessage(messages.moveSequenceOutputDown, {
                    index: index + 1,
                  })}
                  onClick={() => {
                    const outputs = [...config.outputs];

                    [outputs[index], outputs[index + 1]] = [outputs[index + 1]!, outputs[index]!];

                    onChangeConfig({
                      ...config,
                      outputs,
                    });
                  }}
                >
                  <CaretDownIcon className="size-4" />
                </Button>

                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={intl.formatMessage(messages.removeSequenceOutput, {
                    index: index + 1,
                  })}
                  onClick={() =>
                    onChangeConfig({
                      ...config,
                      outputs: config.outputs.filter((_, outputIndex) => outputIndex !== index),
                    })
                  }
                >
                  <TrashIcon className="size-4" />
                </Button>
              </Row>
            ))}

            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={config.outputs.length >= 32}
              onClick={() =>
                onChangeConfig({
                  ...config,
                  outputs: [
                    ...config.outputs,
                    {
                      id: createSequenceOutputId(),
                      label: `Output ${config.outputs.length + 1}`,
                    },
                  ],
                })
              }
            >
              <PlusIcon className="size-4" />
              <FormattedMessage {...messages.addSequenceOutput} />
            </Button>
          </Box>
        ) : null}
        {config.kind === "flow.stop" ? (
          <>
            <SelectField
              id="vw-stop-outcome"
              label={intl.formatMessage(settingUpStepsMessages.stopOutcome)}
              value={config.outcome}
              items={[
                { value: "completed", label: intl.formatMessage(messages.stopCompleted) },
                { value: "cancelled", label: intl.formatMessage(messages.stopCancelled) },
              ]}
              onValueChange={(value) => {
                if (value === "completed" || value === "cancelled") {
                  onChangeConfig({ ...config, outcome: value });
                }
              }}
            />
            <TextAreaField
              id="vw-stop-reason"
              label={intl.formatMessage(settingUpStepsMessages.stopReason)}
              value={config.reason ?? ""}
              onChange={(reason) => onChangeConfig({ ...config, reason: reason || undefined })}
            />
          </>
        ) : null}
        {config.kind === "flow.call_workflow" ? (
          <Box display="grid" spacing="2u">
            <SelectField
              id="vw-call-workflow"
              label={intl.formatMessage({
                defaultMessage: "Published workflow",
                id: "zMLRlSi4TO",
                description: "Workflow selected by a Call Workflow node",
              })}
              value={pinnedWorkflow ? `${config.workflowId}@${config.version}` : config.workflowId}
              placeholder={intl.formatMessage({
                defaultMessage: "Select a reusable workflow",
                id: "UbCGk5WHRG",
                description: "Placeholder for selecting a reusable workflow",
              })}
              items={[
                ...(pinnedWorkflow
                  ? [
                      {
                        value: `${config.workflowId}@${config.version}`,
                        label: `${pinnedWorkflow.name} · v${config.version}`,
                      },
                    ]
                  : []),
                ...resources.workflows
                  .filter(
                    (workflow) =>
                      workflow.publishedDefinition !== null &&
                      deriveReusableWorkflowContract(workflow.publishedDefinition) !== null,
                  )
                  .map((workflow) => ({
                    value: workflow.id,
                    label: `${workflow.name} · v${workflow.publishedVersion}`,
                  })),
              ]}
              onValueChange={(workflowId) => {
                const workflow = resources.workflows.find((entry) => entry.id === workflowId);
                if (!workflow?.publishedDefinition || workflow.publishedVersion === null) return;
                const contract = deriveReusableWorkflowContract(workflow.publishedDefinition);
                if (!contract) return;
                onChangeConfig({
                  ...config,
                  workflowId: workflow.id,
                  version: workflow.publishedVersion,
                  inputFields: contract.inputs,
                  outputFields: contract.outputs,
                });
              }}
            />
            <Box display="grid" spacing="1u">
              <Label htmlFor="vw-call-version">
                {intl.formatMessage({
                  defaultMessage: "Immutable version",
                  id: "6NfqQj4VJh",
                  description: "Pinned immutable workflow version",
                })}
              </Label>
              <Input
                id="vw-call-version"
                type="number"
                min={1}
                value={config.version}
                onChange={(event) =>
                  onChangeConfig({
                    ...config,
                    version: Math.max(1, Number.parseInt(event.target.value, 10) || 1),
                  })
                }
              />
            </Box>
            <ContractFieldList
              label={intl.formatMessage({
                defaultMessage: "Outputs",
                id: "xhGJ7UWFLE",
                description: "Snapshotted Call Workflow outputs",
              })}
              fields={config.outputFields}
            />
          </Box>
        ) : null}
        {config.kind === "flow.return" ? (
          <Box display="grid" spacing="1u">
            <Label>
              <FormattedMessage {...settingUpStepsMessages.returnOutputs} />
            </Label>
            {config.outputs.length === 0 ? (
              <TypographyP size="small" tone="subtle">
                <FormattedMessage {...messages.returnOutputsEmpty} />
              </TypographyP>
            ) : null}
            {config.outputs.map((output, index) => (
              <div key={output.id} className="grid grid-cols-[1fr_7rem_auto] items-center gap-2">
                <Input
                  aria-label={intl.formatMessage(messages.returnOutputName, { index: index + 1 })}
                  value={output.name}
                  onChange={(event) =>
                    onChangeConfig({
                      ...config,
                      outputs: config.outputs.map((entry, outputIndex) =>
                        outputIndex === index ? { ...entry, name: event.target.value } : entry,
                      ),
                    })
                  }
                />
                <Select
                  value={output.type}
                  onValueChange={(type) => {
                    if (
                      !type ||
                      !["string", "number", "boolean", "object", "array", "unknown"].includes(type)
                    )
                      return;
                    onChangeConfig({
                      ...config,
                      outputs: config.outputs.map((entry, outputIndex) =>
                        outputIndex === index
                          ? { ...entry, type: type as typeof output.type }
                          : entry,
                      ),
                    });
                  }}
                >
                  <SelectTrigger
                    aria-label={intl.formatMessage(messages.returnOutputType, { index: index + 1 })}
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {["string", "number", "boolean", "object", "array", "unknown"].map((type) => (
                      <SelectItem key={type} value={type}>
                        {type}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={intl.formatMessage(messages.removeReturnOutput, { index: index + 1 })}
                  onClick={() =>
                    onChangeConfig({
                      ...config,
                      outputs: config.outputs.filter((_, outputIndex) => outputIndex !== index),
                    })
                  }
                >
                  <TrashIcon className="size-4" />
                </Button>
              </div>
            ))}
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={config.outputs.length >= 32}
              onClick={() => {
                const usedNames = new Set(config.outputs.map((output) => output.name));
                let nextIndex = config.outputs.length + 1;
                while (usedNames.has(`output${nextIndex}`)) nextIndex += 1;
                onChangeConfig({
                  ...config,
                  outputs: [
                    ...config.outputs,
                    {
                      id: createReturnOutputId(),
                      name: `output${nextIndex}`,
                      type: "unknown",
                    },
                  ],
                });
              }}
            >
              <PlusIcon className="size-4" />
              <FormattedMessage {...messages.addReturnOutput} />
            </Button>
          </Box>
        ) : null}
        {config.kind === "flow.fail" ? (
          <>
            <TextField
              id="vw-fail-code"
              label={intl.formatMessage(settingUpStepsMessages.failErrorCode)}
              value={config.errorCode}
              onChange={(errorCode) => onChangeConfig({ ...config, errorCode })}
            />
            <TextAreaField
              id="vw-fail-message"
              label={intl.formatMessage(settingUpStepsMessages.failMessage)}
              value={config.message}
              onChange={(message) => onChangeConfig({ ...config, message })}
            />
          </>
        ) : null}
        {config.kind === "logic.set" ? (
          <KeyValueEditor
            label={intl.formatMessage(settingUpStepsMessages.setAssignments)}
            keyLabel={intl.formatMessage(messages.setFieldName)}
            valueLabel={intl.formatMessage(messages.setFieldValue)}
            pairs={config.assignments}
            onChange={(assignments) => onChangeConfig({ ...config, assignments })}
          />
        ) : null}
        {config.kind === "logic.create_object" ? (
          <Box display="grid" spacing="1.5u">
            <Label>
              <FormattedMessage {...settingUpStepsMessages.createObjectFields} />
            </Label>
            {config.fields.length === 0 ? (
              <TypographyP size="small" tone="subtle">
                <FormattedMessage {...messages.createObjectFieldsEmpty} />
              </TypographyP>
            ) : null}
            {config.fields.map((field, index) => {
              const portId = `value.${field.id}`;
              const connected = connectedInputProps(portId);
              const wired = connected.port.source !== undefined;
              const hasDefault = Object.hasOwn(field, "defaultValue");
              return (
                <Box
                  key={field.id}
                  display="grid"
                  spacing="1u"
                  borderRadius="standard"
                  border="standard"
                  padding="1u"
                >
                  <div className="grid grid-cols-[1fr_7rem] gap-2">
                    <Input
                      aria-label={intl.formatMessage(messages.createObjectFieldName, {
                        index: index + 1,
                      })}
                      value={field.name}
                      aria-invalid={invalidFields.has(portId) || undefined}
                      onChange={(event) =>
                        onChangeConfig({
                          ...config,
                          fields: config.fields.map((entry, fieldIndex) =>
                            fieldIndex === index ? { ...entry, name: event.target.value } : entry,
                          ),
                        })
                      }
                    />
                    <Select
                      value={field.type}
                      onValueChange={(type) => {
                        if (!isWorkflowValueType(type)) return;
                        onChangeConfig({
                          ...config,
                          fields: config.fields.map((entry, fieldIndex) =>
                            fieldIndex === index
                              ? {
                                  ...entry,
                                  type,
                                  ...(Object.hasOwn(entry, "defaultValue")
                                    ? { defaultValue: defaultValueForType(type) }
                                    : {}),
                                }
                              : entry,
                          ),
                        });
                      }}
                    >
                      <SelectTrigger
                        aria-label={intl.formatMessage(messages.createObjectFieldType, {
                          index: index + 1,
                        })}
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {WORKFLOW_VALUE_TYPES.map((type) => (
                          <SelectItem key={type} value={type}>
                            {type}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <Row spacing="1u" alignY="center" width="auto">
                    <Checkbox
                      id={`vw-object-default-${field.id}`}
                      checked={hasDefault}
                      disabled={wired}
                      onCheckedChange={(checked) =>
                        onChangeConfig({
                          ...config,
                          fields: config.fields.map((entry, fieldIndex) => {
                            if (fieldIndex !== index) return entry;
                            if (checked === true)
                              return { ...entry, defaultValue: defaultValueForType(entry.type) };
                            const { defaultValue: _removed, ...withoutDefault } = entry;
                            return withoutDefault;
                          }),
                        })
                      }
                    />
                    <Label htmlFor={`vw-object-default-${field.id}`}>
                      <FormattedMessage {...messages.createObjectUseDefault} />
                    </Label>
                  </Row>
                  {wired || !hasDefault ? (
                    <WorkflowBoundField
                      id={`vw-object-value-${field.id}`}
                      label={field.name}
                      value=""
                      onChange={() => {}}
                      editable={false}
                      invalid={connected.invalid}
                      port={connected.port}
                    />
                  ) : (
                    <ObjectDefaultInput
                      key={`${field.id}:${field.type}`}
                      ariaLabel={intl.formatMessage(messages.createObjectFieldDefault, {
                        index: index + 1,
                      })}
                      value={field.defaultValue}
                      type={field.type}
                      invalid={connected.invalid}
                      onChange={(defaultValue) =>
                        onChangeConfig({
                          ...config,
                          fields: config.fields.map((entry, fieldIndex) =>
                            fieldIndex === index ? { ...entry, defaultValue } : entry,
                          ),
                        })
                      }
                    />
                  )}
                  <Row spacing="0.5u" alignX="end" width="auto">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      disabled={index === 0}
                      aria-label={intl.formatMessage(messages.moveCreateObjectFieldUp, {
                        index: index + 1,
                      })}
                      onClick={() => {
                        const fields = [...config.fields];
                        [fields[index - 1], fields[index]] = [fields[index]!, fields[index - 1]!];
                        onChangeConfig({ ...config, fields });
                      }}
                    >
                      <CaretUpIcon className="size-4" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      disabled={index === config.fields.length - 1}
                      aria-label={intl.formatMessage(messages.moveCreateObjectFieldDown, {
                        index: index + 1,
                      })}
                      onClick={() => {
                        const fields = [...config.fields];
                        [fields[index], fields[index + 1]] = [fields[index + 1]!, fields[index]!];
                        onChangeConfig({ ...config, fields });
                      }}
                    >
                      <CaretDownIcon className="size-4" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label={intl.formatMessage(messages.removeCreateObjectField, {
                        index: index + 1,
                      })}
                      onClick={() =>
                        onChangeConfig({
                          ...config,
                          fields: config.fields.filter((_, fieldIndex) => fieldIndex !== index),
                        })
                      }
                    >
                      <TrashIcon className="size-4" />
                    </Button>
                  </Row>
                </Box>
              );
            })}
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={config.fields.length >= 100}
              onClick={() =>
                onChangeConfig({
                  ...config,
                  fields: [
                    ...config.fields,
                    {
                      id: createObjectPortId(),
                      name: `field${config.fields.length + 1}`,
                      type: "unknown",
                    },
                  ],
                })
              }
            >
              <PlusIcon className="size-4" />
              <FormattedMessage {...messages.addCreateObjectField} />
            </Button>
          </Box>
        ) : null}
        {config.kind === "logic.merge_objects" ? (
          <Box display="grid" spacing="1.5u">
            <SelectField
              id="vw-object-conflict-policy"
              label={intl.formatMessage(settingUpStepsMessages.mergeObjectsConflictPolicy)}
              value={config.conflictPolicy}
              items={[
                {
                  value: "reject",
                  label: intl.formatMessage(messages.mergeObjectsConflictReject),
                },
                {
                  value: "first_wins",
                  label: intl.formatMessage(messages.mergeObjectsConflictFirstWins),
                },
                {
                  value: "last_wins",
                  label: intl.formatMessage(messages.mergeObjectsConflictLastWins),
                },
              ]}
              onValueChange={(conflictPolicy) => {
                if (
                  conflictPolicy === "reject" ||
                  conflictPolicy === "first_wins" ||
                  conflictPolicy === "last_wins"
                )
                  onChangeConfig({ ...config, conflictPolicy });
              }}
            />
            <Label>
              <FormattedMessage {...settingUpStepsMessages.mergeObjectsInputs} />
            </Label>
            {config.inputs.map((objectInput, index) => (
              <Box key={objectInput.id} display="grid" spacing="1u">
                <Row spacing="1u" alignY="center" width="auto">
                  <Input
                    aria-label={intl.formatMessage(messages.mergeObjectsInputName, {
                      index: index + 1,
                    })}
                    value={objectInput.name}
                    aria-invalid={invalidFields.has(`value.${objectInput.id}`) || undefined}
                    onChange={(event) =>
                      onChangeConfig({
                        ...config,
                        inputs: config.inputs.map((entry, inputIndex) =>
                          inputIndex === index ? { ...entry, name: event.target.value } : entry,
                        ),
                      })
                    }
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    disabled={index === 0}
                    aria-label={intl.formatMessage(messages.moveMergeObjectsInputUp, {
                      index: index + 1,
                    })}
                    onClick={() => {
                      const inputs = [...config.inputs];
                      [inputs[index - 1], inputs[index]] = [inputs[index]!, inputs[index - 1]!];
                      onChangeConfig({ ...config, inputs });
                    }}
                  >
                    <CaretUpIcon className="size-4" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    disabled={index === config.inputs.length - 1}
                    aria-label={intl.formatMessage(messages.moveMergeObjectsInputDown, {
                      index: index + 1,
                    })}
                    onClick={() => {
                      const inputs = [...config.inputs];
                      [inputs[index], inputs[index + 1]] = [inputs[index + 1]!, inputs[index]!];
                      onChangeConfig({ ...config, inputs });
                    }}
                  >
                    <CaretDownIcon className="size-4" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    disabled={config.inputs.length <= 2}
                    aria-label={intl.formatMessage(messages.removeMergeObjectsInput, {
                      index: index + 1,
                    })}
                    onClick={() =>
                      onChangeConfig({
                        ...config,
                        inputs: config.inputs.filter((_, inputIndex) => inputIndex !== index),
                      })
                    }
                  >
                    <TrashIcon className="size-4" />
                  </Button>
                </Row>
                <WorkflowBoundField
                  id={`vw-merge-object-${objectInput.id}`}
                  label={objectInput.name}
                  value=""
                  onChange={() => {}}
                  editable={false}
                  invalid={invalidFields.has(`value.${objectInput.id}`)}
                  port={portFor(`value.${objectInput.id}`)}
                />
              </Box>
            ))}
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={config.inputs.length >= 32}
              onClick={() =>
                onChangeConfig({
                  ...config,
                  inputs: [
                    ...config.inputs,
                    {
                      id: createObjectPortId(),
                      name: `Object ${config.inputs.length + 1}`,
                    },
                  ],
                })
              }
            >
              <PlusIcon className="size-4" />
              <FormattedMessage {...messages.addMergeObjectsInput} />
            </Button>
          </Box>
        ) : null}
        {config.kind === "logic.select_path" ? (
          <Box display="grid" spacing="1.5u">
            <SelectPathField
              key={node.id}
              label={intl.formatMessage(settingUpStepsMessages.selectPathPath)}
              description={intl.formatMessage(messages.selectPathPathDescription)}
              path={config.path}
              {...connectedInputProps("path")}
              onChange={(path) => onChangeConfig({ ...config, path })}
            />
            <SelectField
              id="vw-select-path-output-type"
              label={intl.formatMessage(settingUpStepsMessages.selectPathOutputType)}
              value={config.outputType}
              items={WORKFLOW_VALUE_TYPES.map((type) => ({ value: type, label: type }))}
              onValueChange={(outputType) => {
                if (!isWorkflowValueType(outputType)) return;
                onChangeConfig({
                  ...config,
                  outputType,
                  ...(config.missingBehavior === "default"
                    ? { defaultValue: defaultValueForType(outputType) }
                    : {}),
                });
              }}
            />
            <SelectField
              id="vw-select-path-missing"
              label={intl.formatMessage(settingUpStepsMessages.selectPathMissingBehavior)}
              value={config.missingBehavior}
              items={[
                { value: "error", label: intl.formatMessage(messages.selectPathMissingError) },
                {
                  value: "optional",
                  label: intl.formatMessage(messages.selectPathMissingOptional),
                },
                {
                  value: "default",
                  label: intl.formatMessage(messages.selectPathMissingDefault),
                },
              ]}
              onValueChange={(missingBehavior) => {
                if (missingBehavior === "default") {
                  onChangeConfig({
                    ...config,
                    missingBehavior,
                    defaultValue: defaultValueForType(config.outputType),
                  });
                } else if (missingBehavior === "error" || missingBehavior === "optional") {
                  const { defaultValue: _removed, ...withoutDefault } = config;
                  onChangeConfig({ ...withoutDefault, missingBehavior });
                }
              }}
            />
            {config.missingBehavior === "default" ? (
              <Box display="grid" spacing="1u">
                <Label htmlFor="vw-select-path-default">
                  <FormattedMessage {...settingUpStepsMessages.selectPathDefaultValue} />
                </Label>
                <ObjectDefaultInput
                  key={config.outputType}
                  ariaLabel={intl.formatMessage(settingUpStepsMessages.selectPathDefaultValue)}
                  value={config.defaultValue}
                  type={config.outputType}
                  invalid={invalidFields.has("defaultValue")}
                  onChange={(defaultValue) => onChangeConfig({ ...config, defaultValue })}
                />
              </Box>
            ) : null}
          </Box>
        ) : null}
        {config.kind === "logic.coalesce" ? (
          <Box display="grid" spacing="1.5u">
            <Label>
              <FormattedMessage {...messages.coalesceInputs} />
            </Label>
            {config.inputs.map((input, index) => {
              const portId = `value.${input.id}`;
              const connected = connectedInputProps(portId);
              const wired = connected.port.source !== undefined;
              const hasDefault = Object.hasOwn(input, "defaultValue");
              return (
                <Box
                  key={input.id}
                  display="grid"
                  spacing="1u"
                  borderRadius="standard"
                  border="standard"
                  padding="1u"
                >
                  <div className="grid grid-cols-[1fr_7rem] gap-2">
                    <Input
                      aria-label={intl.formatMessage(messages.coalesceInputName, {
                        index: index + 1,
                      })}
                      value={input.name}
                      aria-invalid={invalidFields.has(portId) || undefined}
                      onChange={(event) =>
                        onChangeConfig({
                          ...config,
                          inputs: config.inputs.map((entry, inputIndex) =>
                            inputIndex === index ? { ...entry, name: event.target.value } : entry,
                          ),
                        })
                      }
                    />
                    <Select
                      value={input.type}
                      onValueChange={(type) => {
                        if (!isWorkflowValueType(type)) return;
                        onChangeConfig({
                          ...config,
                          inputs: config.inputs.map((entry, inputIndex) =>
                            inputIndex === index
                              ? {
                                  ...entry,
                                  type,
                                  ...(Object.hasOwn(entry, "defaultValue")
                                    ? { defaultValue: defaultValueForType(type) }
                                    : {}),
                                }
                              : entry,
                          ),
                        });
                      }}
                    >
                      <SelectTrigger
                        aria-label={intl.formatMessage(messages.coalesceInputType, {
                          index: index + 1,
                        })}
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {WORKFLOW_VALUE_TYPES.map((type) => (
                          <SelectItem key={type} value={type}>
                            {type}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <Row spacing="1u" alignY="center" width="auto">
                    <Checkbox
                      id={`vw-coalesce-default-${input.id}`}
                      checked={hasDefault}
                      disabled={wired}
                      onCheckedChange={(checked) =>
                        onChangeConfig({
                          ...config,
                          inputs: config.inputs.map((entry, inputIndex) => {
                            if (inputIndex !== index) return entry;
                            if (checked === true)
                              return { ...entry, defaultValue: defaultValueForType(entry.type) };
                            const { defaultValue: _removed, ...withoutDefault } = entry;
                            return withoutDefault;
                          }),
                        })
                      }
                    />
                    <Label htmlFor={`vw-coalesce-default-${input.id}`}>
                      <FormattedMessage {...messages.coalesceUseDefault} />
                    </Label>
                  </Row>
                  {wired || !hasDefault ? (
                    <WorkflowBoundField
                      id={`vw-coalesce-value-${input.id}`}
                      label={input.name}
                      value=""
                      onChange={() => {}}
                      editable={false}
                      invalid={connected.invalid}
                      port={connected.port}
                    />
                  ) : (
                    <ObjectDefaultInput
                      key={`${input.id}:${input.type}`}
                      ariaLabel={intl.formatMessage(messages.coalesceInputDefault, {
                        index: index + 1,
                      })}
                      value={input.defaultValue}
                      type={input.type}
                      invalid={connected.invalid}
                      onChange={(defaultValue) =>
                        onChangeConfig({
                          ...config,
                          inputs: config.inputs.map((entry, inputIndex) =>
                            inputIndex === index ? { ...entry, defaultValue } : entry,
                          ),
                        })
                      }
                    />
                  )}
                  <Row spacing="0.5u" alignX="end" width="auto">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      disabled={index === 0}
                      aria-label={intl.formatMessage(messages.moveCoalesceInputUp, {
                        index: index + 1,
                      })}
                      onClick={() => {
                        const inputs = [...config.inputs];
                        [inputs[index - 1], inputs[index]] = [inputs[index]!, inputs[index - 1]!];
                        onChangeConfig({ ...config, inputs });
                      }}
                    >
                      <CaretUpIcon className="size-4" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      disabled={index === config.inputs.length - 1}
                      aria-label={intl.formatMessage(messages.moveCoalesceInputDown, {
                        index: index + 1,
                      })}
                      onClick={() => {
                        const inputs = [...config.inputs];
                        [inputs[index], inputs[index + 1]] = [inputs[index + 1]!, inputs[index]!];
                        onChangeConfig({ ...config, inputs });
                      }}
                    >
                      <CaretDownIcon className="size-4" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      disabled={config.inputs.length <= 2}
                      aria-label={intl.formatMessage(messages.removeCoalesceInput, {
                        index: index + 1,
                      })}
                      onClick={() =>
                        onChangeConfig({
                          ...config,
                          inputs: config.inputs.filter((_, inputIndex) => inputIndex !== index),
                        })
                      }
                    >
                      <TrashIcon className="size-4" />
                    </Button>
                  </Row>
                </Box>
              );
            })}
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={config.inputs.length >= 32}
              onClick={() =>
                onChangeConfig({
                  ...config,
                  inputs: [
                    ...config.inputs,
                    {
                      id: createCoalesceInputId(),
                      name: `Value ${config.inputs.length + 1}`,
                      type: "unknown",
                    },
                  ],
                })
              }
            >
              <PlusIcon className="size-4" />
              <FormattedMessage {...messages.addCoalesceInput} />
            </Button>
            <Box display="grid" spacing="1u" border="top" paddingTop="1.5u">
              <Label>
                <FormattedMessage {...messages.coalesceMissingValues} />
              </Label>
              <CheckboxField
                id="vw-coalesce-null"
                label={intl.formatMessage(messages.coalesceTreatNullAsMissing)}
                checked={config.treatNullAsMissing}
                onCheckedChange={(treatNullAsMissing) =>
                  onChangeConfig({ ...config, treatNullAsMissing })
                }
              />
              <CheckboxField
                id="vw-coalesce-empty-string"
                label={intl.formatMessage(messages.coalesceTreatEmptyStringAsMissing)}
                checked={config.treatEmptyStringAsMissing}
                onCheckedChange={(treatEmptyStringAsMissing) =>
                  onChangeConfig({ ...config, treatEmptyStringAsMissing })
                }
              />
              <CheckboxField
                id="vw-coalesce-empty-array"
                label={intl.formatMessage(messages.coalesceTreatEmptyArrayAsMissing)}
                checked={config.treatEmptyArrayAsMissing}
                onCheckedChange={(treatEmptyArrayAsMissing) =>
                  onChangeConfig({ ...config, treatEmptyArrayAsMissing })
                }
              />
              <CheckboxField
                id="vw-coalesce-empty-object"
                label={intl.formatMessage(messages.coalesceTreatEmptyObjectAsMissing)}
                checked={config.treatEmptyObjectAsMissing}
                onCheckedChange={(treatEmptyObjectAsMissing) =>
                  onChangeConfig({ ...config, treatEmptyObjectAsMissing })
                }
              />
            </Box>
          </Box>
        ) : null}
        {config.kind === "logic.compare" ? (
          <Box display="grid" spacing="1.5u">
            <SelectField
              id="vw-compare-operator"
              label={intl.formatMessage(messages.compareOperator)}
              value={config.operator}
              items={COMPARISON_OPERATORS.map((operator) => ({
                value: operator,
                label: intl.formatMessage(COMPARISON_OPERATOR_MESSAGES[operator]),
              }))}
              onValueChange={(value) => {
                if (!isComparisonOperator(value)) return;
                onChangeConfig({
                  ...config,
                  operator: value,
                  operands: comparisonOperandsForOperator(config.operands, value),
                  ...(["and", "or", "not"].includes(value)
                    ? { locale: undefined, sensitivity: undefined }
                    : {}),
                });
              }}
            />
            <Label>
              <FormattedMessage {...messages.compareOperands} />
            </Label>
            {config.operands.map((operand, index) => {
              const portId = `value.${operand.id}`;
              const connected = connectedInputProps(portId);
              const booleanOperator = ["and", "or", "not"].includes(config.operator);
              return (
                <Box
                  key={operand.id}
                  display="grid"
                  spacing="1u"
                  borderRadius="standard"
                  border="standard"
                  padding="1u"
                >
                  <div className="grid grid-cols-[1fr_7rem] gap-2">
                    <Input
                      aria-label={intl.formatMessage(messages.compareOperandName, {
                        index: index + 1,
                      })}
                      value={operand.name}
                      aria-invalid={invalidFields.has(portId) || undefined}
                      onChange={(event) =>
                        onChangeConfig({
                          ...config,
                          operands: config.operands.map((entry, operandIndex) =>
                            operandIndex === index ? { ...entry, name: event.target.value } : entry,
                          ),
                        })
                      }
                    />
                    <Select
                      value={operand.type}
                      disabled={booleanOperator}
                      onValueChange={(type) => {
                        if (!isWorkflowValueType(type)) return;
                        onChangeConfig({
                          ...config,
                          operands: config.operands.map((entry, operandIndex) =>
                            operandIndex === index ? { ...entry, type } : entry,
                          ),
                          ...(type !== "string"
                            ? { locale: undefined, sensitivity: undefined }
                            : {}),
                        });
                      }}
                    >
                      <SelectTrigger
                        aria-label={intl.formatMessage(messages.compareOperandType, {
                          index: index + 1,
                        })}
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {WORKFLOW_VALUE_TYPES.map((type) => (
                          <SelectItem key={type} value={type}>
                            {type}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <WorkflowBoundField
                    id={`vw-compare-value-${operand.id}`}
                    label={operand.name}
                    value=""
                    onChange={() => {}}
                    editable={false}
                    invalid={connected.invalid}
                    port={connected.port}
                  />
                  {["and", "or"].includes(config.operator) ? (
                    <Row spacing="0.5u" alignX="end" width="auto">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        disabled={config.operands.length <= 2}
                        aria-label={intl.formatMessage(messages.removeCompareOperand, {
                          index: index + 1,
                        })}
                        onClick={() =>
                          onChangeConfig({
                            ...config,
                            operands: config.operands.filter(
                              (_, operandIndex) => operandIndex !== index,
                            ),
                          })
                        }
                      >
                        <TrashIcon className="size-4" />
                      </Button>
                    </Row>
                  ) : null}
                </Box>
              );
            })}
            {["and", "or"].includes(config.operator) ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={config.operands.length >= 12}
                onClick={() =>
                  onChangeConfig({
                    ...config,
                    operands: [
                      ...config.operands,
                      {
                        id: createComparisonOperandId(),
                        name: `Condition ${config.operands.length + 1}`,
                        type: "boolean",
                      },
                    ],
                  })
                }
              >
                <PlusIcon className="size-4" />
                <FormattedMessage {...messages.addCompareOperand} />
              </Button>
            ) : null}
            {!(["and", "or", "not"] as string[]).includes(config.operator) ? (
              <Box display="grid" spacing="1u" border="top" paddingTop="1.5u">
                <CheckboxField
                  id="vw-compare-locale-enabled"
                  label={intl.formatMessage(messages.compareLocaleEnabled)}
                  checked={config.locale !== undefined}
                  onCheckedChange={(enabled) =>
                    onChangeConfig({
                      ...config,
                      locale: enabled ? "en" : undefined,
                      sensitivity: enabled ? "variant" : undefined,
                    })
                  }
                />
                {config.locale !== undefined ? (
                  <>
                    <TextField
                      id="vw-compare-locale"
                      label={intl.formatMessage(messages.compareLocale)}
                      value={config.locale}
                      invalid={invalidFields.has("locale")}
                      onChange={(locale) => onChangeConfig({ ...config, locale })}
                    />
                    <SelectField
                      id="vw-compare-sensitivity"
                      label={intl.formatMessage(messages.compareSensitivity)}
                      value={config.sensitivity ?? "variant"}
                      items={COMPARISON_SENSITIVITIES.map((sensitivity) => ({
                        value: sensitivity,
                        label: sensitivity,
                      }))}
                      onValueChange={(sensitivity) => {
                        if (!isComparisonSensitivity(sensitivity)) return;
                        onChangeConfig({ ...config, sensitivity });
                      }}
                    />
                  </>
                ) : null}
              </Box>
            ) : null}
          </Box>
        ) : null}
        {config.kind === "logic.json_parse" ? (
          <TextAreaField
            id="vw-json-parse-text"
            label={intl.formatMessage(settingUpStepsMessages.jsonParseText)}
            description={intl.formatMessage(messages.jsonParseTextHint)}
            value={config.text}
            {...connectedInputProps("text")}
            onChange={(text) => onChangeConfig({ ...config, text })}
            placeholder='{"name":"Ada"}'
          />
        ) : null}
        {config.kind === "logic.text_template" ? (
          <TextTemplateConfig
            config={config}
            connectedInput={connectedInputProps}
            onChange={(next) => onChangeConfig(next)}
          />
        ) : null}
        {config.kind === "logic.concatenate" ? (
          <ConcatenateConfig
            config={config}
            connectedInput={connectedInputProps}
            onChange={(next) => onChangeConfig(next)}
          />
        ) : null}
        {config.kind === "logic.json_stringify" ? (
          <JsonBoundField
            id="vw-json-stringify-value"
            label={intl.formatMessage(settingUpStepsMessages.jsonStringifyValue)}
            value={config.value}
            {...connectedInputProps("value")}
            onChange={(value) => onChangeConfig({ ...config, value })}
          />
        ) : null}
        {config.kind === "logic.schema_validate" ? (
          <Box display="grid" spacing="1.5u">
            <JsonBoundField
              id="vw-schema-validate-value"
              label={intl.formatMessage(settingUpStepsMessages.schemaValidateValue)}
              value={config.value}
              {...connectedInputProps("value")}
              onChange={(value) => onChangeConfig({ ...config, value })}
            />
            <JsonBoundField
              id="vw-schema-validate-schema"
              label={intl.formatMessage(settingUpStepsMessages.schemaValidateSchema)}
              description={intl.formatMessage(messages.schemaValidateSchemaHint)}
              value={config.schema}
              requireObject
              {...connectedInputProps("schema")}
              onChange={(schema) => {
                if (schema !== null && typeof schema === "object" && !Array.isArray(schema)) {
                  onChangeConfig({ ...config, schema: schema as Record<string, unknown> });
                }
              }}
            />
          </Box>
        ) : null}
        {config.kind === "action.file_read" ? (
          <Box display="grid" spacing="1.5u">
            <TextField
              id="vw-file-read-id"
              label={intl.formatMessage(settingUpStepsMessages.localizationSourceFileId)}
              value={config.fileId}
              {...connectedInputProps("fileId")}
              invalid={invalidFields.has("fileId")}
              onChange={(fileId) => onChangeConfig({ ...config, fileId })}
              placeholder="file_…"
            />
            <SelectField
              id="vw-file-read-encoding"
              label={intl.formatMessage(settingUpStepsMessages.fileEncoding)}
              value={config.encoding}
              items={["utf-8", "base64"].map((encoding) => ({
                value: encoding,
                label: encoding,
              }))}
              onValueChange={(encoding) => {
                if (encoding === "utf-8" || encoding === "base64") {
                  onChangeConfig({ ...config, encoding });
                }
              }}
            />
          </Box>
        ) : null}
        {config.kind === "action.file_write" ? (
          <Box display="grid" spacing="1.5u">
            <TextAreaField
              id="vw-file-write-content"
              label={intl.formatMessage(settingUpStepsMessages.fileContent)}
              value={config.content}
              {...connectedInputProps("content")}
              invalid={invalidFields.has("content")}
              onChange={(content) => onChangeConfig({ ...config, content })}
            />
            <TextField
              id="vw-file-write-name"
              label={intl.formatMessage(settingUpStepsMessages.fileName)}
              value={config.filename}
              {...connectedInputProps("filename")}
              invalid={invalidFields.has("filename")}
              onChange={(filename) => onChangeConfig({ ...config, filename })}
              placeholder="messages.json"
            />
            <TextField
              id="vw-file-write-content-type"
              label={intl.formatMessage(settingUpStepsMessages.fileContentType)}
              value={config.contentType}
              {...connectedInputProps("contentType")}
              invalid={invalidFields.has("contentType")}
              onChange={(contentType) => onChangeConfig({ ...config, contentType })}
              placeholder="application/json"
            />
            <SelectField
              id="vw-file-write-encoding"
              label={intl.formatMessage(settingUpStepsMessages.fileEncoding)}
              value={config.encoding}
              items={["utf-8", "base64"].map((encoding) => ({
                value: encoding,
                label: encoding,
              }))}
              onValueChange={(encoding) => {
                if (encoding === "utf-8" || encoding === "base64") {
                  onChangeConfig({ ...config, encoding });
                }
              }}
            />
            <TextField
              id="vw-file-write-locale"
              label={intl.formatMessage(settingUpStepsMessages.fileLocale)}
              value={config.locale ?? ""}
              {...connectedInputProps("locale")}
              invalid={invalidFields.has("locale")}
              onChange={(locale) => onChangeConfig({ ...config, locale: locale || undefined })}
              placeholder="en-AU"
            />
            <TextField
              id="vw-file-write-source"
              label={intl.formatMessage(settingUpStepsMessages.localizationSourceFileIdOptional)}
              value={config.sourceFileId ?? ""}
              {...connectedInputProps("sourceFileId")}
              invalid={invalidFields.has("sourceFileId")}
              onChange={(sourceFileId) =>
                onChangeConfig({ ...config, sourceFileId: sourceFileId || undefined })
              }
              placeholder="file_…"
            />
          </Box>
        ) : null}
        {config.kind === "action.file_convert" ? (
          <Box display="grid" spacing="1.5u">
            <TextField
              id="vw-file-convert-id"
              label={intl.formatMessage(settingUpStepsMessages.localizationSourceFileId)}
              value={config.fileId}
              {...connectedInputProps("fileId")}
              invalid={invalidFields.has("fileId")}
              onChange={(fileId) => onChangeConfig({ ...config, fileId })}
              placeholder="file_…"
            />
            <SelectField
              id="vw-file-convert-format"
              label={intl.formatMessage(settingUpStepsMessages.fileTargetFormat)}
              value={config.targetFormat}
              items={["json", "yaml", "arb"].map((format) => ({
                value: format,
                label: format.toUpperCase(),
              }))}
              onValueChange={(targetFormat) => {
                if (targetFormat === "json" || targetFormat === "yaml" || targetFormat === "arb") {
                  onChangeConfig({ ...config, targetFormat });
                }
              }}
            />
            <TextField
              id="vw-file-convert-name"
              label={intl.formatMessage(settingUpStepsMessages.fileName)}
              value={config.filename ?? ""}
              {...connectedInputProps("filename")}
              invalid={invalidFields.has("filename")}
              onChange={(filename) =>
                onChangeConfig({ ...config, filename: filename || undefined })
              }
              placeholder={intl.formatMessage(messages.fileConvertFilenamePlaceholder)}
            />
            <TextField
              id="vw-file-convert-locale"
              label={intl.formatMessage(settingUpStepsMessages.fileLocale)}
              value={config.locale ?? ""}
              {...connectedInputProps("locale")}
              invalid={invalidFields.has("locale")}
              onChange={(locale) => onChangeConfig({ ...config, locale: locale || undefined })}
              placeholder={intl.formatMessage(messages.fileConvertLocalePlaceholder)}
            />
          </Box>
        ) : null}
        {config.kind === "logic.for_each" ? (
          <TextAreaField
            id="vw-for-each-collection"
            label={intl.formatMessage(settingUpStepsMessages.forEachCollection)}
            value={config.collection}
            {...connectedInputProps("collection")}
            onChange={(value) => onChangeConfig({ ...config, collection: value })}
            placeholder="{{trigger.items}}"
          />
        ) : null}
        {config.kind === "logic.array_transform" ? (
          <Rows spacing="2u">
            <SelectField
              id="vw-array-transform-operation"
              label={intl.formatMessage(settingUpStepsMessages.arrayTransformOperation)}
              value={config.operation}
              items={ARRAY_TRANSFORM_OPERATIONS.map((operation) => ({
                value: operation,
                label: operation,
              }))}
              onValueChange={(operation) => {
                if (!isArrayTransformOperation(operation)) return;
                onChangeConfig({
                  ...config,
                  operation,
                  ...(operation === "reduce" && config.initialValue === undefined
                    ? { initialValue: defaultValueForWorkflowType(config.resultType) }
                    : {}),
                });
              }}
            />
            <TextAreaField
              id="vw-array-transform-collection"
              label={intl.formatMessage(settingUpStepsMessages.forEachCollection)}
              value={config.collection}
              {...connectedInputProps("collection")}
              onChange={(collection) => onChangeConfig({ ...config, collection })}
              placeholder="{{trigger.items}}"
            />
            <SelectField
              id="vw-array-transform-item-type"
              label={intl.formatMessage(settingUpStepsMessages.arrayTransformItemType)}
              value={config.itemType}
              items={WORKFLOW_VALUE_TYPES.map((type) => ({ value: type, label: type }))}
              onValueChange={(itemType) => {
                if (isWorkflowValueType(itemType)) onChangeConfig({ ...config, itemType });
              }}
            />
            {config.operation === "map" || config.operation === "reduce" ? (
              <SelectField
                id="vw-array-transform-result-type"
                label={intl.formatMessage(settingUpStepsMessages.arrayTransformResultType)}
                value={config.resultType}
                items={WORKFLOW_VALUE_TYPES.map((type) => ({ value: type, label: type }))}
                onValueChange={(resultType) => {
                  if (!isWorkflowValueType(resultType)) return;
                  onChangeConfig({
                    ...config,
                    resultType,
                    ...(config.operation === "reduce"
                      ? { initialValue: defaultValueForWorkflowType(resultType) }
                      : {}),
                  });
                }}
              />
            ) : null}
            {config.operation === "reduce" ? (
              <TextAreaField
                id="vw-array-transform-initial-value"
                label={intl.formatMessage(settingUpStepsMessages.arrayTransformInitialValue)}
                value={JSON.stringify(config.initialValue ?? null)}
                {...connectedInputProps("initialValue")}
                onChange={(value) => {
                  try {
                    onChangeConfig({ ...config, initialValue: JSON.parse(value) });
                  } catch {
                    onChangeConfig({ ...config, initialValue: value });
                  }
                }}
              />
            ) : null}
          </Rows>
        ) : null}
        {config.kind === "logic.retry" ? (
          <>
            <TextField
              id="vw-retry-max-attempts"
              label={intl.formatMessage(settingUpStepsMessages.retryMaxAttempts)}
              value={String(config.maxAttempts ?? 3)}
              {...connectedInputProps("maxAttempts")}
              onChange={(value) =>
                onChangeConfig({
                  ...config,
                  maxAttempts: Number.parseInt(value, 10) || 1,
                })
              }
            />
            <TextField
              id="vw-retry-initial-delay"
              label={intl.formatMessage(settingUpStepsMessages.retryInitialDelay)}
              value={String(config.initialDelayMs ?? 1000)}
              {...connectedInputProps("initialDelayMs")}
              onChange={(value) =>
                onChangeConfig({
                  ...config,
                  initialDelayMs: Number.parseInt(value, 10) || 0,
                })
              }
            />
            <TextField
              id="vw-retry-backoff"
              label={intl.formatMessage(settingUpStepsMessages.retryBackoffMultiplier)}
              value={String(config.backoffMultiplier ?? 2)}
              {...connectedInputProps("backoffMultiplier")}
              onChange={(value) =>
                onChangeConfig({
                  ...config,
                  backoffMultiplier: Number.parseFloat(value) || 1,
                })
              }
            />
            <Row spacing="1u" alignY="center" width="auto">
              <Checkbox
                id="vw-retry-ack-dup"
                checked={config.acknowledgeDuplicateRisk ?? false}
                onCheckedChange={(checked) =>
                  onChangeConfig({
                    ...config,
                    acknowledgeDuplicateRisk: checked === true,
                  })
                }
              />
              <Label htmlFor="vw-retry-ack-dup" weight="regular">
                {intl.formatMessage(settingUpStepsMessages.retryAcknowledgeDuplicateRisk)}
              </Label>
            </Row>
          </>
        ) : null}
        {config.kind === "flow.human_approval" ? (
          <>
            <SelectField
              id="vw-human-approval-reviewer-type"
              label={intl.formatMessage(messages.humanApprovalReviewerType)}
              value={config.reviewerType}
              items={[
                {
                  value: "user",
                  label: intl.formatMessage(messages.humanApprovalReviewerUser),
                },
                {
                  value: "team",
                  label: intl.formatMessage(messages.humanApprovalReviewerTeam),
                },
              ]}
              onValueChange={(value) => {
                if (value !== "user" && value !== "team") return;
                onChangeConfig({ ...config, reviewerType: value, reviewerId: "" });
              }}
            />
            <SelectField
              id="vw-human-approval-reviewer-id"
              label={intl.formatMessage(messages.humanApprovalReviewerId)}
              value={config.reviewerId}
              items={
                config.reviewerType === "user"
                  ? resources.members.map((member) => ({
                      value: member.userId ?? member.workosUserId,
                      label: member.label,
                    }))
                  : resources.teams.map((team) => ({
                      value: team.id,
                      label: team.label,
                    }))
              }
              onValueChange={(value) => onChangeConfig({ ...config, reviewerId: value ?? "" })}
            />
            <TextAreaField
              id="vw-human-approval-prompt"
              label={intl.formatMessage(messages.humanApprovalPrompt)}
              value={config.prompt}
              {...connectedInputProps("prompt")}
              onChange={(value) => onChangeConfig({ ...config, prompt: value })}
            />
            <TextField
              id="vw-human-approval-artifact-reference"
              label={intl.formatMessage(messages.humanApprovalArtifactReference)}
              value={config.artifactReference ?? ""}
              {...connectedInputProps("artifactReference")}
              onChange={(value) =>
                onChangeConfig({ ...config, artifactReference: value || undefined })
              }
            />
            <TextField
              id="vw-human-approval-job-reference"
              label={intl.formatMessage(messages.humanApprovalJobReference)}
              value={config.jobReference ?? ""}
              {...connectedInputProps("jobReference")}
              onChange={(value) => onChangeConfig({ ...config, jobReference: value || undefined })}
            />
            <TextField
              id="vw-human-approval-deadline"
              label={intl.formatMessage(messages.humanApprovalDeadline)}
              description={intl.formatMessage(messages.humanApprovalDeadlineHint)}
              value={config.deadline ?? ""}
              {...connectedInputProps("deadline")}
              onChange={(value) => onChangeConfig({ ...config, deadline: value || undefined })}
              placeholder="2026-10-30T10:00:00.000Z"
            />
            <NumberField
              id="vw-human-approval-due-in-hours"
              label={intl.formatMessage(settingUpStepsMessages.taskDueInHours)}
              description={intl.formatMessage(messages.humanApprovalDueInHoursHint)}
              value={config.dueInHours}
              onChange={(value) => {
                const hours = Number.parseInt(value, 10);
                onChangeConfig({
                  ...config,
                  dueInHours: Number.isFinite(hours) && hours > 0 ? hours : undefined,
                });
              }}
            />
          </>
        ) : null}
        {config.kind === "flow.wait" ? (
          <>
            <SelectField
              id="vw-wait-mode"
              label={intl.formatMessage(settingUpStepsMessages.waitMode)}
              value={config.mode}
              items={[
                {
                  value: "duration",
                  label: intl.formatMessage(messages.waitModeDuration),
                },
                {
                  value: "timestamp",
                  label: intl.formatMessage(messages.waitModeTimestamp),
                },
                {
                  value: "condition",
                  label: intl.formatMessage(messages.waitModeCondition),
                },
              ]}
              onValueChange={(value) => {
                if (value === "duration") {
                  onChangeConfig({
                    kind: "flow.wait",
                    mode: "duration",
                    durationMs: config.mode === "duration" ? (config.durationMs ?? 60_000) : 60_000,
                  });
                  return;
                }

                if (value === "timestamp") {
                  onChangeConfig({
                    kind: "flow.wait",
                    mode: "timestamp",
                    timestamp:
                      config.mode === "timestamp"
                        ? config.timestamp
                        : new Date(Date.now() + 3_600_000).toISOString(),
                  });
                  return;
                }

                if (value === "condition") {
                  onChangeConfig({
                    kind: "flow.wait",
                    mode: "condition",
                    condition: config.mode === "condition" ? (config.condition ?? "") : "",
                    pollingIntervalMs:
                      config.mode === "condition" ? (config.pollingIntervalMs ?? 5_000) : 5_000,
                    timeoutMs:
                      config.mode === "condition" ? (config.timeoutMs ?? 300_000) : 300_000,
                  });
                }
              }}
            />

            {config.mode === "duration" ? (
              <TextField
                id="vw-wait-duration"
                label={intl.formatMessage(settingUpStepsMessages.waitDurationMs)}
                value={String(config.durationMs ?? 60_000)}
                {...connectedInputProps("durationMs")}
                onChange={(value) =>
                  onChangeConfig({
                    ...config,
                    durationMs: Number.parseInt(value, 10) || 0,
                  })
                }
              />
            ) : null}

            {config.mode === "timestamp" ? (
              <TextField
                id="vw-wait-timestamp"
                label={intl.formatMessage(settingUpStepsMessages.waitTimestamp)}
                value={config.timestamp ?? ""}
                {...connectedInputProps("timestamp")}
                onChange={(value) =>
                  onChangeConfig({
                    ...config,
                    timestamp: value,
                  })
                }
                placeholder="2026-10-01T10:00:00.000Z"
              />
            ) : null}

            {config.mode === "condition" ? (
              <>
                <TextAreaField
                  id="vw-wait-condition"
                  label={intl.formatMessage(settingUpStepsMessages.waitCondition)}
                  value={config.condition ?? ""}
                  {...connectedInputProps("condition")}
                  onChange={(value) =>
                    onChangeConfig({
                      ...config,
                      condition: value,
                    })
                  }
                  // oxlint-disable-next-line hyperlocalise/no-hard-coded-text -- An expression, not a sentence.
                  placeholder="{{nodes.http.json.status}} === ready"
                />

                <TextField
                  id="vw-wait-polling-interval"
                  label={intl.formatMessage(settingUpStepsMessages.waitPollingIntervalMs)}
                  value={String(config.pollingIntervalMs ?? 5_000)}
                  {...connectedInputProps("pollingIntervalMs")}
                  onChange={(value) =>
                    onChangeConfig({
                      ...config,
                      pollingIntervalMs: Number.parseInt(value, 10) || 0,
                    })
                  }
                />

                <TextField
                  id="vw-wait-timeout"
                  label={intl.formatMessage(settingUpStepsMessages.waitTimeoutMs)}
                  value={String(config.timeoutMs ?? 300_000)}
                  {...connectedInputProps("timeoutMs")}
                  onChange={(value) =>
                    onChangeConfig({
                      ...config,
                      timeoutMs: Number.parseInt(value, 10) || 0,
                    })
                  }
                />
              </>
            ) : null}
          </>
        ) : null}
        {config.kind === "action.notify_slack" ? (
          <>
            <Fragment key={node.id}>
              {/* Typed or list is one step's choice; another Slack step starts from its own value. */}
              {connectedFields.channelField({
                id: "vw-slack-channel",
                label: intl.formatMessage(settingUpStepsMessages.slackChannelId),
                value: config.channelId,
                ...connectedInputProps("channelId"),
                onChange: (value) => onChangeConfig({ ...config, channelId: value }),
              })}
            </Fragment>
            <WorkflowMessageField
              id="vw-slack-message"
              label={intl.formatMessage(settingUpStepsMessages.slackMessage)}
              value={config.message}
              nodes={nodes}
              {...connectedInputProps("message")}
              onChange={(value) => onChangeConfig({ ...config, message: value })}
            />
            <NotifySlackSendFields
              send={config.send}
              replyInThread={config.replyInThread}
              onChangeSend={(send) => onChangeConfig({ ...config, send })}
              onChangeReplyInThread={(replyInThread) =>
                onChangeConfig({ ...config, replyInThread })
              }
            />
          </>
        ) : null}
        {config.kind === "action.notify_email" ? (
          <>
            <Box display="grid" spacing="1u">
              <Label size="xsmall" tone="subtle">
                <FormattedMessage {...settingUpStepsMessages.emailProvider} />
              </Label>
              <Select
                value={config.provider}
                onValueChange={(value) => {
                  if (value !== "resend" && value !== "sendgrid") {
                    return;
                  }
                  onChangeConfig({ ...config, provider: value });
                }}
              >
                <SelectTrigger
                  aria-label={intl.formatMessage(settingUpStepsMessages.emailProvider)}
                  width="full"
                >
                  <SelectValue>
                    {config.provider === "sendgrid"
                      ? intl.formatMessage(messages.emailProviderSendgrid)
                      : intl.formatMessage(messages.emailProviderResend)}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="resend">
                    <FormattedMessage {...messages.emailProviderResend} />
                  </SelectItem>
                  <SelectItem value="sendgrid">
                    <FormattedMessage {...messages.emailProviderSendgrid} />
                  </SelectItem>
                </SelectContent>
              </Select>
            </Box>
            <TextField
              id="vw-email-from"
              label={intl.formatMessage(settingUpStepsMessages.emailFrom)}
              value={config.from}
              {...connectedInputProps("from")}
              onChange={(value) => onChangeConfig({ ...config, from: value })}
              placeholder="notifications@company.com"
            />
            <TextAreaField
              id="vw-email-recipients"
              label={intl.formatMessage(settingUpStepsMessages.emailRecipients)}
              value={config.recipients}
              {...connectedInputProps("recipients")}
              onChange={(value) => onChangeConfig({ ...config, recipients: value })}
              placeholder="ops@company.com, dev@company.com"
            />
            <TextField
              id="vw-email-subject"
              label={intl.formatMessage(settingUpStepsMessages.emailSubject)}
              value={config.subject}
              {...connectedInputProps("subject")}
              onChange={(value) => onChangeConfig({ ...config, subject: value })}
            />
            <WorkflowMessageField
              id="vw-email-message"
              label={intl.formatMessage(settingUpStepsMessages.emailMessage)}
              value={config.message}
              nodes={nodes}
              {...connectedInputProps("message")}
              onChange={(value) => onChangeConfig({ ...config, message: value })}
            />
            <NotifySendFields
              idPrefix="vw-email"
              send={config.send}
              onChange={(send) => onChangeConfig({ ...config, send })}
            />
          </>
        ) : null}
        {config.kind === "action.create_issue" ? (
          <>
            <SelectField
              id="vw-issue-tracker"
              label={intl.formatMessage(settingUpStepsMessages.issueTracker)}
              description={intl.formatMessage(messages.issueTrackerHint)}
              placeholder={intl.formatMessage(messages.issueTrackerPlaceholder)}
              value={config.tracker}
              invalid={invalidFields.has("tracker")}
              items={[
                { value: "linear", label: intl.formatMessage(messages.issueTrackerLinear) },
                { value: "jira", label: intl.formatMessage(messages.issueTrackerJira) },
              ]}
              onValueChange={(value) => {
                const tracker = VISUAL_ISSUE_TRACKERS.find((entry) => entry === value);
                if (!tracker || tracker === config.tracker) return;
                // A Linear team is no Jira project, so the place is chosen again.
                onChangeConfig({ ...config, tracker, destination: "" });
              }}
            />
            {config.tracker ? (
              <Fragment key={`${node.id}-${config.tracker}`}>
                {connectedFields.issueDestinationField({
                  id: "vw-issue-destination",
                  tracker: config.tracker,
                  value: config.destination,
                  ...connectedInputProps("destination"),
                  onChange: (value) => onChangeConfig({ ...config, destination: value }),
                })}
              </Fragment>
            ) : null}
            <TextField
              id="vw-issue-title"
              label={intl.formatMessage(settingUpStepsMessages.issueTitle)}
              value={config.title}
              {...connectedInputProps("title")}
              onChange={(value) => onChangeConfig({ ...config, title: value })}
            />
            <WorkflowMessageField
              id="vw-issue-description"
              label={intl.formatMessage(settingUpStepsMessages.issueDescription)}
              value={config.description}
              nodes={nodes}
              {...connectedInputProps("description")}
              onChange={(value) => onChangeConfig({ ...config, description: value })}
            />
            <SelectField
              id="vw-issue-priority"
              label={intl.formatMessage(settingUpStepsMessages.issuePriority)}
              value={config.priority || DEFAULT_ISSUE_PRIORITY_VALUE}
              items={[
                {
                  value: DEFAULT_ISSUE_PRIORITY_VALUE,
                  label: intl.formatMessage(messages.issuePriorityDefault),
                },
                ...VISUAL_ISSUE_PRIORITIES.map((priority) => ({
                  value: priority,
                  label: intl.formatMessage(ISSUE_PRIORITY_LABELS[priority]),
                })),
              ]}
              onValueChange={(value) =>
                onChangeConfig({
                  ...config,
                  priority: VISUAL_ISSUE_PRIORITIES.find((entry) => entry === value) ?? "",
                })
              }
            />
          </>
        ) : null}
        {config.kind === "trigger.github" ? (
          <>
            <SelectField
              id="vw-github-repo"
              label={intl.formatMessage(settingUpStepsMessages.githubRepository)}
              value={config.githubInstallationRepositoryId}
              placeholder={intl.formatMessage(messages.selectRepository)}
              items={resources.repositories.map((repository) => ({
                value: repository.id,
                label: repository.fullName,
              }))}
              onValueChange={(value) => {
                if (!value) {
                  return;
                }
                onChangeConfig({
                  ...config,
                  githubInstallationRepositoryId: value,
                });
              }}
            />
            <TextField
              id="vw-github-branches"
              label={intl.formatMessage(settingUpStepsMessages.githubBranches)}
              value={config.branches.join(", ")}
              onChange={(value) =>
                onChangeConfig({
                  ...config,
                  branches: value
                    .split(",")
                    .map((entry) => entry.trim())
                    .filter(Boolean),
                })
              }
              placeholder="main, release/*"
            />
            <Box display="grid" spacing="1u">
              <Label>
                <FormattedMessage {...settingUpStepsMessages.githubEvents} />
              </Label>
              {GITHUB_EVENTS.map((event) => {
                const events = config.events ?? ["push"];
                const checked = events.includes(event);
                return (
                  <CheckboxField
                    key={event}
                    id={`vw-github-event-${event}`}
                    label={intl.formatMessage(
                      event === "push" ? messages.githubEventPush : messages.githubEventPullRequest,
                    )}
                    checked={checked}
                    onCheckedChange={(isChecked) => {
                      const nextEvents = isChecked
                        ? [...new Set([...events, event])]
                        : events.filter((entry) => entry !== event);
                      onChangeConfig({
                        ...config,
                        events: nextEvents.length > 0 ? nextEvents : ["push"],
                      });
                    }}
                  />
                );
              })}
            </Box>
          </>
        ) : null}
        {config.kind === "trigger.scheduled" ? (
          <>
            <SelectField
              id="vw-schedule-cadence"
              label={intl.formatMessage(settingUpStepsMessages.scheduleCadence)}
              value={config.schedule.cadence}
              items={[
                { value: "hourly", label: intl.formatMessage(messages.scheduleHourly) },
                { value: "daily", label: intl.formatMessage(messages.scheduleDaily) },
                { value: "weekly", label: intl.formatMessage(messages.scheduleWeekly) },
              ]}
              onValueChange={(value) => {
                if (value !== "hourly" && value !== "daily" && value !== "weekly") {
                  return;
                }
                onChangeConfig({
                  ...config,
                  schedule: { ...config.schedule, cadence: value },
                });
              }}
            />
            {config.schedule.cadence !== "hourly" ? (
              <SelectField
                id="vw-schedule-hour"
                label={intl.formatMessage(messages.scheduleHour)}
                value={String(config.schedule.hourUtc ?? 9)}
                items={Array.from({ length: 24 }, (_, hour) => ({
                  value: String(hour),
                  label: `${String(hour).padStart(2, "0")}:00 UTC`,
                }))}
                onValueChange={(value) => {
                  if (!value) {
                    return;
                  }
                  onChangeConfig({
                    ...config,
                    schedule: { ...config.schedule, hourUtc: Number(value) },
                  });
                }}
              />
            ) : null}
            {config.schedule.cadence === "weekly" ? (
              <SelectField
                id="vw-schedule-day"
                label={intl.formatMessage(messages.scheduleDayOfWeek)}
                value={String(config.schedule.dayOfWeek ?? 1)}
                items={[
                  { value: "0", label: intl.formatMessage(messages.scheduleSunday) },
                  { value: "1", label: intl.formatMessage(messages.scheduleMonday) },
                  { value: "2", label: intl.formatMessage(messages.scheduleTuesday) },
                  { value: "3", label: intl.formatMessage(messages.scheduleWednesday) },
                  { value: "4", label: intl.formatMessage(messages.scheduleThursday) },
                  { value: "5", label: intl.formatMessage(messages.scheduleFriday) },
                  { value: "6", label: intl.formatMessage(messages.scheduleSaturday) },
                ]}
                onValueChange={(value) => {
                  if (!value) {
                    return;
                  }
                  onChangeConfig({
                    ...config,
                    schedule: { ...config.schedule, dayOfWeek: Number(value) },
                  });
                }}
              />
            ) : null}
            <SelectField
              id="vw-schedule-timezone"
              label={intl.formatMessage(messages.scheduleTimezone)}
              value={config.schedule.timezone ?? "UTC"}
              items={TIMEZONES.map((timezone) => ({ value: timezone, label: timezone }))}
              onValueChange={(value) => {
                if (!value) {
                  return;
                }
                onChangeConfig({
                  ...config,
                  schedule: { ...config.schedule, timezone: value },
                });
              }}
            />
          </>
        ) : null}
        {config.kind === "trigger.source_upload" ? (
          <SelectField
            id="vw-source-project"
            label={intl.formatMessage(settingUpStepsMessages.sourceUploadProject)}
            value={config.projectId ?? ANY_PROJECT_VALUE}
            items={[
              {
                value: ANY_PROJECT_VALUE,
                label: intl.formatMessage(messages.anyProject),
              },
              ...resources.projects.map((project) => ({
                value: project.id,
                label: project.name,
              })),
            ]}
            onValueChange={(value) => {
              if (!value) {
                return;
              }
              onChangeConfig({
                ...config,
                projectId: value === ANY_PROJECT_VALUE ? undefined : value,
              });
            }}
          />
        ) : null}
        {config.kind === "trigger.source_upload" ? (
          <Fragment key={node.id}>
            {connectedFields.sourceUploadFields({
              config,
              onChangeConfig,
              // Source uploads only happen in native projects, so the picker browses those.
              projects: resources.projects.filter((project) => project.source !== "external_tms"),
            })}
          </Fragment>
        ) : null}
        {config.kind === "trigger.job_changed" ? (
          <JobChangedTriggerFields
            config={config}
            projects={resources.projects}
            onChangeConfig={onChangeConfig}
            projectInvalid={invalidFields.has("projectId")}
          />
        ) : null}
        {config.kind === "trigger.webhook" ? (
          <WebhookTriggerFields
            config={config}
            webhookUrl={webhookUrl}
            onChangeConfig={onChangeConfig}
          />
        ) : null}
        {config.kind === "action.content_sync" ? (
          <ContentSyncConfigFields
            config={config}
            resources={resources}
            onChangeConfig={onChangeConfig}
          />
        ) : null}
        {config.kind === "action.machine_translate" ||
        config.kind === "action.create_translation_job" ||
        config.kind === "action.create_task" ||
        config.kind === "action.apply_job_template" ||
        config.kind === "action.check_progress" ||
        config.kind === "action.run_qa" ||
        config.kind === "action.list_source_files" ||
        config.kind === "action.list_review_work" ||
        config.kind === "action.promote_to_master_tm" ||
        config.kind === "action.find_string_context" ? (
          <ProjectIdField
            projects={resources.projects}
            value={config.projectId}
            {...connectedInputProps("projectId")}
            onChange={(value) => onChangeConfig({ ...config, projectId: value })}
            loading={resources.projectsLoading}
            // The panel stays mounted from step to step; the field's own state must not.
            key={node.id}
          />
        ) : null}
        {workStepScope(config) ? (
          <Fragment key={`what-${node.id}`}>
            {connectedFields.workWhatLine({
              node,
              nodes,
              edges,
              stepTitle,
              invalid: invalidFields.has("scope"),
              onChangeConfig,
            })}
          </Fragment>
        ) : null}
        {config.kind === "action.create_translation_job" ? (
          <>
            <SelectField
              id="vw-create-translation-job-source-kind"
              label={intl.formatMessage(settingUpStepsMessages.createTranslationJobSourceKind)}
              value={config.sourceKind}
              items={[
                {
                  value: "string",
                  label: intl.formatMessage(messages.createTranslationJobSourceString),
                },
                {
                  value: "file",
                  label: intl.formatMessage(messages.createTranslationJobSourceFile),
                },
              ]}
              onValueChange={(value) => {
                if (value === "string" || value === "file") {
                  onChangeConfig({ ...config, sourceKind: value });
                }
              }}
            />
            {config.sourceKind === "string" ? (
              <TextAreaField
                id="vw-create-translation-job-source-text"
                label={intl.formatMessage(settingUpStepsMessages.createTranslationJobSourceText)}
                value={config.sourceText}
                {...connectedInputProps("sourceText")}
                invalid={invalidFields.has("sourceText")}
                onChange={(sourceText) => onChangeConfig({ ...config, sourceText })}
              />
            ) : (
              <TextField
                id="vw-create-translation-job-source-file"
                label={intl.formatMessage(settingUpStepsMessages.localizationSourceFileId)}
                value={config.sourceFileId}
                {...connectedInputProps("sourceFileId")}
                invalid={invalidFields.has("sourceFileId")}
                onChange={(sourceFileId) => onChangeConfig({ ...config, sourceFileId })}
                placeholder="{{ trigger.sourceFileId }}"
              />
            )}
            <TextField
              id="vw-create-translation-job-source-locale"
              label={intl.formatMessage(settingUpStepsMessages.createTranslationJobSourceLocale)}
              value={config.sourceLocale}
              {...connectedInputProps("sourceLocale")}
              invalid={invalidFields.has("sourceLocale")}
              onChange={(sourceLocale) => onChangeConfig({ ...config, sourceLocale })}
              placeholder="en-AU"
            />
            <TextField
              id="vw-create-translation-job-target-locales"
              label={intl.formatMessage(settingUpStepsMessages.localizationTargetLocales)}
              description={intl.formatMessage(messages.createTranslationJobTargetLocalesHint)}
              value={config.targetLocales}
              {...connectedInputProps("targetLocales")}
              invalid={invalidFields.has("targetLocales")}
              onChange={(targetLocales) => onChangeConfig({ ...config, targetLocales })}
              placeholder="fr-FR, de-DE"
            />
            <TextAreaField
              id="vw-create-translation-job-instructions"
              label={intl.formatMessage(settingUpStepsMessages.createTranslationJobInstructions)}
              value={config.instructions}
              {...connectedInputProps("instructions")}
              onChange={(instructions) => onChangeConfig({ ...config, instructions })}
            />
            <TextAreaField
              id="vw-create-translation-job-context"
              label={intl.formatMessage(
                settingUpStepsMessages.createTranslationJobContextOverrides,
              )}
              description={intl.formatMessage(messages.createTranslationJobContextOverridesHint)}
              value={config.contextOverrides}
              {...connectedInputProps("contextOverrides")}
              invalid={invalidFields.has("contextOverrides")}
              onChange={(contextOverrides) => onChangeConfig({ ...config, contextOverrides })}
              placeholder={'{"domain":"commerce"}'}
            />
          </>
        ) : null}
        {config.kind === "action.create_pull_request" ? (
          <>
            <SelectField
              id="vw-create-pull-request-provider"
              label={intl.formatMessage(settingUpStepsMessages.createPullRequestProvider)}
              value={config.provider}
              items={[
                { value: "github", label: "GitHub" },
                { value: "gitlab", label: "GitLab" },
                { value: "bitbucket", label: "Bitbucket" },
              ]}
              onValueChange={(provider) => {
                if (provider === "github" || provider === "gitlab" || provider === "bitbucket") {
                  onChangeConfig({ ...config, provider });
                }
              }}
            />
            {config.provider === "github" &&
            !(["connectionId", "repositoryId", "repositoryFullName"] as const).some(
              (portId) => portFor(portId).source,
            ) ? (
              // GitHub runs only as this workspace's own installation, so the step picks one of
              // the repositories it shares; the picked row names the connection and repository.
              <SelectField
                id="vw-create-pull-request-github-repository"
                label={intl.formatMessage(settingUpStepsMessages.githubRepository)}
                value={
                  resources.repositories.find(
                    (repository) =>
                      repository.id === config.connectionId ||
                      repository.fullName.toLowerCase() ===
                        config.repositoryFullName.trim().toLowerCase(),
                  )?.id ?? ""
                }
                placeholder={intl.formatMessage(messages.selectRepository)}
                invalid={
                  invalidFields.has("connectionId") ||
                  invalidFields.has("repositoryId") ||
                  invalidFields.has("repositoryFullName")
                }
                items={resources.repositories.map((repository) => ({
                  value: repository.id,
                  label: repository.fullName,
                }))}
                onValueChange={(value) => {
                  const repository = resources.repositories.find((entry) => entry.id === value);
                  if (!repository) return;
                  onChangeConfig({
                    ...config,
                    connectionId: repository.id,
                    repositoryId: repository.id,
                    repositoryFullName: repository.fullName,
                  });
                }}
              />
            ) : (
              <>
                <TextField
                  id="vw-create-pull-request-connection"
                  label={intl.formatMessage(settingUpStepsMessages.createPullRequestConnection)}
                  value={config.connectionId}
                  {...connectedInputProps("connectionId")}
                  invalid={invalidFields.has("connectionId")}
                  onChange={(connectionId) => onChangeConfig({ ...config, connectionId })}
                />
                <TextField
                  id="vw-create-pull-request-repository-id"
                  label={intl.formatMessage(settingUpStepsMessages.createPullRequestRepositoryId)}
                  value={config.repositoryId}
                  {...connectedInputProps("repositoryId")}
                  invalid={invalidFields.has("repositoryId")}
                  onChange={(repositoryId) => onChangeConfig({ ...config, repositoryId })}
                />
                <TextField
                  id="vw-create-pull-request-repository"
                  label={intl.formatMessage(settingUpStepsMessages.createPullRequestRepository)}
                  value={config.repositoryFullName}
                  {...connectedInputProps("repositoryFullName")}
                  invalid={invalidFields.has("repositoryFullName")}
                  onChange={(repositoryFullName) =>
                    onChangeConfig({ ...config, repositoryFullName })
                  }
                  placeholder="owner/repository"
                />
              </>
            )}
            <TextField
              id="vw-create-pull-request-head"
              label={intl.formatMessage(settingUpStepsMessages.createPullRequestHeadRef)}
              value={config.headRef}
              {...connectedInputProps("headRef")}
              invalid={invalidFields.has("headRef")}
              onChange={(headRef) => onChangeConfig({ ...config, headRef })}
              placeholder="feature/localisation"
            />
            <TextField
              id="vw-create-pull-request-base"
              label={intl.formatMessage(settingUpStepsMessages.createPullRequestBaseRef)}
              value={config.baseRef}
              {...connectedInputProps("baseRef")}
              invalid={invalidFields.has("baseRef")}
              onChange={(baseRef) => onChangeConfig({ ...config, baseRef })}
              placeholder="main"
            />
            <TextField
              id="vw-create-pull-request-change-reference"
              label={intl.formatMessage(settingUpStepsMessages.createPullRequestChangeReference)}
              value={config.changeReference}
              {...connectedInputProps("changeReference")}
              invalid={invalidFields.has("changeReference")}
              onChange={(changeReference) => onChangeConfig({ ...config, changeReference })}
              placeholder={intl.formatMessage(messages.commitOrChangePlaceholder)}
            />
            <TextField
              id="vw-create-pull-request-title"
              label={intl.formatMessage(settingUpStepsMessages.createPullRequestTitle)}
              value={config.title}
              {...connectedInputProps("title")}
              invalid={invalidFields.has("title")}
              onChange={(title) => onChangeConfig({ ...config, title })}
            />
            <TextAreaField
              id="vw-create-pull-request-description"
              label={intl.formatMessage(settingUpStepsMessages.createPullRequestDescription)}
              value={config.description}
              {...connectedInputProps("description")}
              onChange={(description) => onChangeConfig({ ...config, description })}
            />
            <CheckboxField
              id="vw-create-pull-request-draft"
              label={intl.formatMessage(settingUpStepsMessages.createPullRequestDraft)}
              checked={config.draft}
              onCheckedChange={(draft) => onChangeConfig({ ...config, draft })}
            />
            <TextField
              id="vw-create-pull-request-reviewers"
              label={intl.formatMessage(settingUpStepsMessages.createPullRequestReviewers)}
              value={config.reviewers}
              {...connectedInputProps("reviewers")}
              onChange={(reviewers) => onChangeConfig({ ...config, reviewers })}
              placeholder="octocat, hubot"
            />
            <TextField
              id="vw-create-pull-request-labels"
              label={intl.formatMessage(settingUpStepsMessages.createPullRequestLabels)}
              value={config.labels}
              {...connectedInputProps("labels")}
              onChange={(labels) => onChangeConfig({ ...config, labels })}
              // oxlint-disable-next-line hyperlocalise/no-hard-coded-text -- Example GitHub labels.
              placeholder="localisation, automation"
            />
          </>
        ) : null}
        {config.kind === "action.run_qa" ? (
          <>
            <SelectField
              id="vw-run-qa-mode"
              label={intl.formatMessage(settingUpStepsMessages.runQaMode)}
              value={config.mode ?? "project"}
              items={[
                { value: "project", label: intl.formatMessage(messages.runQaModeProject) },
                { value: "inline", label: intl.formatMessage(messages.runQaModeInline) },
              ]}
              onValueChange={(value) => {
                if (value === "project" || value === "inline") {
                  onChangeConfig({ ...config, mode: value });
                }
              }}
            />
            {config.mode === "inline" ? (
              <>
                <TextAreaField
                  id="vw-run-qa-source"
                  label={intl.formatMessage(settingUpStepsMessages.runQaSource)}
                  value={config.source ?? ""}
                  {...connectedInputProps("source")}
                  invalid={invalidFields.has("source")}
                  onChange={(source) => onChangeConfig({ ...config, source })}
                />
                <TextAreaField
                  id="vw-run-qa-translation"
                  label={intl.formatMessage(settingUpStepsMessages.runQaTranslation)}
                  value={config.translation ?? ""}
                  {...connectedInputProps("translation")}
                  invalid={invalidFields.has("translation")}
                  onChange={(translation) => onChangeConfig({ ...config, translation })}
                />
                <TextField
                  id="vw-run-qa-source-locale"
                  label={intl.formatMessage(settingUpStepsMessages.runQaSourceLocale)}
                  value={config.sourceLocale ?? ""}
                  {...connectedInputProps("sourceLocale")}
                  invalid={invalidFields.has("sourceLocale")}
                  onChange={(sourceLocale) => onChangeConfig({ ...config, sourceLocale })}
                  placeholder="en-AU"
                />
                <TextField
                  id="vw-run-qa-target-locale"
                  label={intl.formatMessage(settingUpStepsMessages.runQaTargetLocale)}
                  value={config.targetLocale ?? ""}
                  {...connectedInputProps("targetLocale")}
                  invalid={invalidFields.has("targetLocale")}
                  onChange={(targetLocale) => onChangeConfig({ ...config, targetLocale })}
                  placeholder="fr-FR"
                />
                <Box display="grid" spacing="1u">
                  <Label>{intl.formatMessage(settingUpStepsMessages.runQaSelectedChecks)}</Label>
                  <TypographyP size="small" tone="subtle">
                    <FormattedMessage {...messages.runQaSelectedChecksHint} />
                  </TypographyP>
                  <Grid columns={2} spacing="1u">
                    {translationQaCheckTypes.map((check) => (
                      <CheckboxField
                        key={check}
                        id={`vw-run-qa-check-${check}`}
                        label={check.replaceAll("_", " ")}
                        checked={(config.selectedChecks ?? []).includes(check)}
                        onCheckedChange={(checked) =>
                          onChangeConfig({
                            ...config,
                            selectedChecks: checked
                              ? [...new Set([...(config.selectedChecks ?? []), check])]
                              : (config.selectedChecks ?? []).filter((value) => value !== check),
                          })
                        }
                      />
                    ))}
                  </Grid>
                </Box>
                <JsonBoundField
                  id="vw-run-qa-project-policies"
                  label={intl.formatMessage(settingUpStepsMessages.runQaProjectPolicies)}
                  value={config.projectPolicies ?? {}}
                  port={portFor("projectPolicies")}
                  requireObject
                  onChange={(projectPolicies) =>
                    onChangeConfig({
                      ...config,
                      projectPolicies: projectPolicies as Record<string, unknown>,
                    })
                  }
                />
                <JsonBoundField
                  id="vw-run-qa-glossary-references"
                  label={intl.formatMessage(settingUpStepsMessages.runQaGlossaryReferences)}
                  value={config.glossaryReferences ?? []}
                  port={portFor("glossaryReferences")}
                  onChange={(glossaryReferences) =>
                    onChangeConfig({
                      ...config,
                      glossaryReferences: Array.isArray(glossaryReferences)
                        ? glossaryReferences.filter(
                            (value): value is Record<string, unknown> =>
                              value !== null && typeof value === "object" && !Array.isArray(value),
                          )
                        : [],
                    })
                  }
                />
                <JsonBoundField
                  id="vw-run-qa-memory-references"
                  label={intl.formatMessage(settingUpStepsMessages.runQaMemoryReferences)}
                  value={config.translationMemoryReferences ?? []}
                  port={portFor("translationMemoryReferences")}
                  onChange={(translationMemoryReferences) =>
                    onChangeConfig({
                      ...config,
                      translationMemoryReferences: Array.isArray(translationMemoryReferences)
                        ? translationMemoryReferences.filter(
                            (value): value is Record<string, unknown> =>
                              value !== null && typeof value === "object" && !Array.isArray(value),
                          )
                        : [],
                    })
                  }
                />
              </>
            ) : null}
          </>
        ) : null}
        {config.kind === "action.translation_as_source" ? (
          <>
            <TypographyP size="small" tone="subtle">
              <FormattedMessage {...messages.translationAsSourceHint} />
            </TypographyP>
            <TextField
              id="vw-translation-as-source-job"
              label={intl.formatMessage(settingUpStepsMessages.updateJobJobId)}
              description={intl.formatMessage(messages.translationAsSourceJobIdHint)}
              value={config.jobId}
              {...connectedInputProps("jobId")}
              onChange={(value) => onChangeConfig({ ...config, jobId: value })}
              placeholder="{{ trigger.jobId }}"
            />
            <SelectField
              id="vw-translation-as-source-destination"
              label={intl.formatMessage(settingUpStepsMessages.translationAsSourceDestination)}
              description={intl.formatMessage(messages.translationAsSourceDestinationHint)}
              value={config.destinationProjectId}
              placeholder={intl.formatMessage(messages.selectProject)}
              invalid={invalidFields.has("destinationProjectId")}
              items={resources.projects
                .filter(
                  (project) =>
                    project.source !== "external_tms" &&
                    project.sourceLocale &&
                    project.id !== jobChangedProjectId,
                )
                .map((project) => ({
                  value: project.id,
                  label: `${project.name} (${project.sourceLocale})`,
                }))}
              onValueChange={(value) => {
                if (value) {
                  onChangeConfig({ ...config, destinationProjectId: value });
                }
              }}
            />
            <Row spacing="1u" alignY="center" width="auto">
              <Checkbox
                id="vw-translation-as-source-any-project"
                checked={config.allowAnyProject ?? false}
                onCheckedChange={(checked) =>
                  onChangeConfig({ ...config, allowAnyProject: checked === true })
                }
              />
              <Label htmlFor="vw-translation-as-source-any-project" weight="regular">
                {intl.formatMessage(settingUpStepsMessages.translationAsSourceAnyProject)}
              </Label>
            </Row>
          </>
        ) : null}
        {config.kind === "action.find_string_context" ? (
          <>
            <TypographyP size="small" tone="subtle">
              <FormattedMessage {...messages.findStringContextHint} />
            </TypographyP>
            <TextField
              id="vw-find-string-context-source-path"
              label={intl.formatMessage(settingUpStepsMessages.findStringContextSourcePath)}
              value={config.sourcePath}
              {...connectedInputProps("sourcePath")}
              onChange={(value) => onChangeConfig({ ...config, sourcePath: value })}
              placeholder="{{ trigger.sourcePath }}"
            />
            <TextField
              id="vw-find-string-context-branch"
              label={intl.formatMessage(settingUpStepsMessages.findStringContextBranch)}
              value={config.branchName}
              {...connectedInputProps("branchName")}
              onChange={(value) => onChangeConfig({ ...config, branchName: value })}
              placeholder="{{ trigger.branchName }}"
            />
            <SelectField
              id="vw-find-string-context-repository"
              label={intl.formatMessage(messages.codeRepository)}
              description={intl.formatMessage(messages.findStringContextRepositoryHint)}
              value={config.repositoryFullName || ONLY_ENABLED_REPOSITORY_VALUE}
              items={[
                {
                  value: ONLY_ENABLED_REPOSITORY_VALUE,
                  label: intl.formatMessage(messages.findStringContextOnlyEnabledRepository),
                },
                ...resources.repositories.map((repository) => ({
                  value: repository.fullName,
                  label: repository.fullName,
                })),
                ...resources.gitlabProjects.map((project) => ({
                  value: `gitlab:${project.pathWithNamespace}`,
                  label: `GitLab · ${project.pathWithNamespace}`,
                })),
                ...resources.bitbucketRepositories.map((repository) => ({
                  value: `bitbucket:${repository.fullName}`,
                  label: `Bitbucket · ${repository.fullName}`,
                })),
              ]}
              onValueChange={(value) => {
                if (!value) {
                  return;
                }
                onChangeConfig({
                  ...config,
                  repositoryFullName: value === ONLY_ENABLED_REPOSITORY_VALUE ? "" : value,
                });
              }}
            />
            <BoundedCountField
              id="vw-find-string-context-max-keys"
              label={intl.formatMessage(settingUpStepsMessages.findStringContextMaxKeys)}
              description={intl.formatMessage(messages.findStringContextMaxKeysHint, {
                max: WORKFLOW_LIMITS.stringContextMaxKeys,
              })}
              value={config.maxKeys}
              min={1}
              max={WORKFLOW_LIMITS.stringContextMaxKeys}
              onChange={(maxKeys) => onChangeConfig({ ...config, maxKeys })}
              // The panel stays mounted from step to step; the field's draft must not.
              key={node.id}
            />
            <Row spacing="1u" alignY="center" width="auto">
              <Checkbox
                id="vw-find-string-context-refresh"
                checked={config.refresh}
                onCheckedChange={(checked) =>
                  onChangeConfig({ ...config, refresh: checked === true })
                }
              />
              <Label htmlFor="vw-find-string-context-refresh" weight="regular">
                {intl.formatMessage(settingUpStepsMessages.findStringContextRefresh)}
              </Label>
            </Row>
          </>
        ) : null}
        {config.kind === "action.list_source_files" ? (
          <TextField
            id="vw-list-files-path-prefix"
            label={intl.formatMessage(settingUpStepsMessages.listFilesPathPrefix)}
            description={intl.formatMessage(messages.listFilesPathPrefixHint)}
            value={config.pathPrefix}
            {...connectedInputProps("pathPrefix")}
            onChange={(value) => onChangeConfig({ ...config, pathPrefix: value })}
            placeholder="locales/en/"
          />
        ) : null}
        {config.kind === "action.promote_to_master_tm" ? (
          <TextField
            id="vw-promote-target-locale"
            label={intl.formatMessage(settingUpStepsMessages.promoteTargetLocale)}
            description={intl.formatMessage(messages.promoteTargetLocaleHint)}
            value={config.targetLocale}
            {...connectedInputProps("targetLocale")}
            onChange={(value) => onChangeConfig({ ...config, targetLocale: value })}
            placeholder="fr-FR"
          />
        ) : null}
        {config.kind === "action.list_review_work" ? (
          <TextField
            id="vw-review-work-path-prefix"
            label={intl.formatMessage(settingUpStepsMessages.listFilesPathPrefix)}
            description={intl.formatMessage(messages.listReviewWorkPathPrefixHint)}
            value={config.pathPrefix}
            {...connectedInputProps("pathPrefix")}
            onChange={(value) => onChangeConfig({ ...config, pathPrefix: value })}
            placeholder="locales/en/"
          />
        ) : null}
        {config.kind === "action.update_job" ? (
          <>
            <TypographyP size="small" tone="subtle">
              <FormattedMessage {...messages.updateJobHint} />
            </TypographyP>
            <TextField
              id="vw-update-job-id"
              label={intl.formatMessage(settingUpStepsMessages.updateJobJobId)}
              value={config.jobId}
              {...connectedInputProps("jobId")}
              onChange={(value) => onChangeConfig({ ...config, jobId: value })}
              placeholder="{{ nodes.create_task.jobId }}"
            />
            <NumberField
              id="vw-update-job-expected-version"
              label={intl.formatMessage(settingUpStepsMessages.updateJobExpectedVersion)}
              description={intl.formatMessage(messages.updateJobExpectedVersionHint)}
              value={config.expectedVersion}
              onChange={(value) => {
                const version = Number.parseInt(value, 10);
                onChangeConfig({
                  ...config,
                  expectedVersion: Number.isFinite(version) && version > 0 ? version : undefined,
                });
              }}
            />
            <SelectField
              id="vw-update-job-expected-status"
              label={intl.formatMessage(settingUpStepsMessages.updateJobExpectedStatus)}
              value={config.expectedStatus ?? NO_JOB_STATUS_VALUE}
              items={[
                {
                  value: NO_JOB_STATUS_VALUE,
                  label: intl.formatMessage(messages.updateJobAnyStatus),
                },
                ...JOB_STATUSES.map((status) => ({
                  value: status,
                  label: intl.formatMessage(JOB_STATUS_LABELS[status]),
                })),
              ]}
              onValueChange={(value) =>
                onChangeConfig({
                  ...config,
                  expectedStatus: value === NO_JOB_STATUS_VALUE ? undefined : (value as JobStatus),
                })
              }
            />
            <SelectField
              id="vw-update-job-transition"
              label={intl.formatMessage(settingUpStepsMessages.updateJobTransition)}
              value={config.transition ?? NO_JOB_STATUS_VALUE}
              items={[
                {
                  value: NO_JOB_STATUS_VALUE,
                  label: intl.formatMessage(messages.updateJobKeepStatus),
                },
                ...JOB_STATUSES.map((status) => ({
                  value: status,
                  label: intl.formatMessage(JOB_STATUS_LABELS[status]),
                })),
              ]}
              onValueChange={(value) =>
                onChangeConfig({
                  ...config,
                  transition: value === NO_JOB_STATUS_VALUE ? undefined : (value as JobStatus),
                })
              }
            />
            <SelectField
              id="vw-update-job-assignee"
              label={intl.formatMessage(settingUpStepsMessages.updateJobAssignee)}
              value={config.assigneeWorkosUserId || KEEP_ASSIGNEE_VALUE}
              items={[
                {
                  value: KEEP_ASSIGNEE_VALUE,
                  label: intl.formatMessage(messages.updateJobKeepAssignee),
                },
                ...resources.members.map((member) => ({
                  value: member.workosUserId,
                  label: member.label,
                })),
              ]}
              onValueChange={(value) => {
                if (!value) {
                  return;
                }
                onChangeConfig({
                  ...config,
                  assigneeWorkosUserId: value === KEEP_ASSIGNEE_VALUE ? "" : value,
                });
              }}
            />
            <TextField
              id="vw-update-job-title"
              label={intl.formatMessage(settingUpStepsMessages.updateJobTitle)}
              value={config.title}
              {...connectedInputProps("title")}
              onChange={(value) => onChangeConfig({ ...config, title: value })}
            />
            <JsonBoundField
              id="vw-update-job-outputs"
              label={intl.formatMessage(settingUpStepsMessages.updateJobOutputs)}
              description={intl.formatMessage(messages.updateJobOutputsHint)}
              value={config.outputs}
              allowOmit
              port={portFor("outputs")}
              onChange={(outputs) => onChangeConfig({ ...config, outputs })}
            />
            <JsonBoundField
              id="vw-update-job-errors"
              label={intl.formatMessage(settingUpStepsMessages.updateJobErrors)}
              description={intl.formatMessage(messages.updateJobErrorsHint)}
              value={config.errors}
              allowOmit
              port={portFor("errors")}
              onChange={(errors) => onChangeConfig({ ...config, errors })}
            />
            <TextAreaField
              id="vw-update-job-audit-note"
              label={intl.formatMessage(settingUpStepsMessages.updateJobAuditNote)}
              description={intl.formatMessage(messages.updateJobAuditNoteHint)}
              value={config.auditNote ?? ""}
              {...connectedInputProps("auditNote")}
              onChange={(auditNote) =>
                onChangeConfig({ ...config, auditNote: auditNote || undefined })
              }
            />
          </>
        ) : null}
        {config.kind === "action.pick_assignee" ? (
          <PickAssigneeFields
            key={node.id}
            config={config}
            readsFrom={(text) =>
              templateSourceStep(text, {
                stepName: (nodeId) => {
                  const id = nodeId === "$trigger" ? triggerId : nodeId;
                  return id && nodes.some((step) => step.id === id) ? stepTitle(id) : undefined;
                },
              })
            }
            members={resources.members}
            connectedInputProps={connectedInputProps}
            onChangeConfig={onChangeConfig}
          />
        ) : null}
        {(config.kind === "action.machine_translate" ||
          config.kind === "action.create_task" ||
          config.kind === "action.apply_job_template" ||
          config.kind === "action.check_progress" ||
          (config.kind === "action.run_qa" && config.mode !== "inline")) &&
        !config.scope ? (
          <>
            {config.kind === "action.run_qa" ? (
              <TypographyP size="small" tone="subtle">
                <FormattedMessage {...messages.runQaScopeHint} />
              </TypographyP>
            ) : null}
            <TextField
              id="vw-localization-source-file"
              label={intl.formatMessage(
                config.kind === "action.check_progress" || config.kind === "action.run_qa"
                  ? settingUpStepsMessages.localizationSourceFileIdOptional
                  : settingUpStepsMessages.localizationSourceFileId,
              )}
              value={config.sourceFileId ?? ""}
              {...connectedInputProps("sourceFileId")}
              onChange={(value) => onChangeConfig({ ...config, sourceFileId: value })}
              placeholder="{{ trigger.sourceFileId }}"
            />
            <TextField
              id="vw-localization-target-locales"
              label={intl.formatMessage(settingUpStepsMessages.localizationTargetLocales)}
              description={intl.formatMessage(messages.localizationTargetLocalesHint)}
              value={config.targetLocales ?? ""}
              {...connectedInputProps("targetLocales")}
              onChange={(value) => onChangeConfig({ ...config, targetLocales: value })}
              placeholder="fr-FR, de-DE"
            />
            <WorkWhatConvertButton node={node} edges={edges} onChangeConfig={onChangeConfig} />
          </>
        ) : null}
        {config.kind === "action.run_qa" && config.mode !== "inline" ? (
          <TextField
            id="vw-run-qa-job"
            label={intl.formatMessage(settingUpStepsMessages.runQaJobId)}
            description={intl.formatMessage(messages.runQaJobHint)}
            value={config.jobId ?? ""}
            {...connectedInputProps("jobId")}
            onChange={(value) => onChangeConfig({ ...config, jobId: value })}
            placeholder="{{ trigger.jobId }}"
          />
        ) : null}
        {config.kind === "action.machine_translate" ? (
          <TranslationModelField
            value={config.model}
            modelKeys={resources.modelKeys}
            defaultModelKey={resources.defaultModelKey}
            engines={resources.machineTranslationEngines}
            enginesKnown={resources.machineTranslationEnginesKnown}
            defaultChoice={resources.defaultTranslationChoice}
            known={resources.modelKeysKnown}
            onChange={(model) => {
              const { model: _previous, ...rest } = config;
              onChangeConfig(model ? { ...rest, model } : rest);
            }}
          />
        ) : null}
        {config.kind === "action.machine_translate" ? (
          <CheckboxField
            id="vw-machine-translate-memory"
            label={intl.formatMessage(settingUpStepsMessages.machineTranslateUseMemory)}
            checked={config.useTranslationMemory !== false}
            onCheckedChange={(checked) =>
              onChangeConfig({ ...config, useTranslationMemory: checked })
            }
          />
        ) : null}
        {config.kind === "action.create_task" ? (
          <>
            <SelectField
              id="vw-create-task-step"
              label={intl.formatMessage(settingUpStepsMessages.createTaskStep)}
              value={config.step}
              items={[
                { value: "translate", label: intl.formatMessage(messages.createTaskStepTranslate) },
                { value: "edit", label: intl.formatMessage(messages.createTaskStepEdit) },
                { value: "proofread", label: intl.formatMessage(messages.createTaskStepProofread) },
              ]}
              onValueChange={(value) => {
                if (value !== "translate" && value !== "edit" && value !== "proofread") {
                  return;
                }
                // Comes after is hidden for a Translate task, which cannot wait.
                onChangeConfig({
                  ...config,
                  step: value,
                  ...(value === "translate" ? { afterJobId: "" } : {}),
                });
              }}
            />
            {config.scope
              ? connectedFields.taskSplitField({ config, nodes, onChangeConfig })
              : null}
            <SelectField
              id="vw-create-task-mode"
              label={intl.formatMessage(messages.createTaskMode)}
              value={config.assignmentMode ?? "direct"}
              items={[
                { value: "direct", label: intl.formatMessage(messages.createTaskModeDirect) },
                { value: "claim", label: intl.formatMessage(messages.createTaskModeClaim) },
                { value: "auto", label: intl.formatMessage(messages.createTaskModeAuto) },
                // Rules pick a person for each task of a What line; one file has one assignee.
                ...(config.scope || config.assignmentMode === "rules"
                  ? [{ value: "rules", label: intl.formatMessage(workScopeMessages.modeRules) }]
                  : []),
              ]}
              onValueChange={(value) => {
                if (
                  value !== "direct" &&
                  value !== "claim" &&
                  value !== "auto" &&
                  value !== "rules"
                ) {
                  return;
                }
                onChangeConfig({ ...config, assignmentMode: value });
              }}
            />
            <TaskClaimAccessNote config={config} />
            {config.assignmentMode === "rules" ? (
              <CreateTaskRulesFields
                key={`rules-${node.id}`}
                config={config}
                members={resources.members}
                invalid={invalidFields.has("rules")}
                onChangeConfig={onChangeConfig}
              />
            ) : null}
            {config.assignmentMode === "claim" || config.assignmentMode === "auto" ? (
              <>
                <TaskAudienceRowsField
                  rows={config.assignTo ?? []}
                  members={resources.members}
                  teams={resources.taskTeams}
                  onChange={(assignTo) => onChangeConfig({ ...config, assignTo })}
                />
                {config.assignmentMode === "auto" ? (
                  <SelectField
                    id="vw-create-task-auto-strategy"
                    label={intl.formatMessage(messages.createTaskAutoStrategy)}
                    description={intl.formatMessage(
                      (
                        STRATEGY_CHOICES.find(
                          (choice) => choice.value === (config.autoStrategy ?? "least_busy"),
                        ) ?? STRATEGY_CHOICES[0]!
                      ).description,
                    )}
                    value={config.autoStrategy ?? "least_busy"}
                    items={STRATEGY_CHOICES.map((choice) => ({
                      value: choice.value,
                      label: intl.formatMessage(choice.label),
                    }))}
                    onValueChange={(value) => {
                      const choice = STRATEGY_CHOICES.find((entry) => entry.value === value);
                      if (choice) onChangeConfig({ ...config, autoStrategy: choice.value });
                    }}
                  />
                ) : null}
                <TextField
                  id="vw-create-task-exclude"
                  label={intl.formatMessage(messages.pickAssigneeExclude)}
                  description={intl.formatMessage(messages.createTaskExcludeHint)}
                  value={config.excludeAssigneeIds ?? ""}
                  {...connectedInputProps("excludeAssigneeIds")}
                  onChange={(value) => onChangeConfig({ ...config, excludeAssigneeIds: value })}
                  placeholder="{{ nodes.pick_assignee.assigneeId }}"
                />
                <NumberField
                  id="vw-create-task-claim-within"
                  label={intl.formatMessage(messages.createTaskClaimWithin)}
                  description={intl.formatMessage(messages.createTaskClaimWithinHint)}
                  value={config.claimWithinHours}
                  onChange={(value) => {
                    const hours = Number.parseInt(value, 10);
                    onChangeConfig({
                      ...config,
                      claimWithinHours:
                        Number.isFinite(hours) && hours > 0 ? Math.min(hours, 24 * 30) : undefined,
                    });
                  }}
                />
              </>
            ) : null}
            {config.step !== "translate" ? (
              <SelectField
                id="vw-create-task-different-reviewer"
                label={intl.formatMessage(messages.createTaskDifferentReviewerLabel)}
                value={normalizeDifferentReviewer(config.differentReviewer)}
                items={[
                  {
                    value: "none",
                    label: intl.formatMessage(messages.createTaskDifferentReviewerNone),
                  },
                  {
                    value: "previous",
                    label: intl.formatMessage(messages.createTaskDifferentReviewerPrevious),
                  },
                  {
                    value: "all_earlier",
                    label: intl.formatMessage(messages.createTaskDifferentReviewerAllEarlier),
                  },
                ]}
                onValueChange={(value) => {
                  const mode = normalizeDifferentReviewer(value as DifferentReviewer | null);
                  onChangeConfig({
                    ...config,
                    differentReviewer: mode === "none" ? undefined : mode,
                  });
                }}
              />
            ) : null}
            {config.assignmentMode === "claim" ||
            config.assignmentMode === "auto" ||
            config.assignmentMode === "rules" ? null : (
              <SelectField
                id="vw-create-task-assignee"
                label={intl.formatMessage(settingUpStepsMessages.createTaskAssignee)}
                value={config.assigneeWorkosUserId || UNASSIGNED_VALUE}
                items={[
                  {
                    value: UNASSIGNED_VALUE,
                    label: intl.formatMessage(messages.createTaskUnassigned),
                  },
                  ...resources.members.map((member) => ({
                    value: member.workosUserId,
                    label: member.label,
                  })),
                ]}
                onValueChange={(value) => {
                  if (!value) {
                    return;
                  }
                  onChangeConfig({
                    ...config,
                    assigneeWorkosUserId: value === UNASSIGNED_VALUE ? "" : value,
                  });
                }}
              />
            )}
            <TextField
              id="vw-create-task-title"
              label={intl.formatMessage(settingUpStepsMessages.createTaskTitle)}
              value={config.title}
              {...connectedInputProps("title")}
              onChange={(value) => onChangeConfig({ ...config, title: value })}
            />
          </>
        ) : null}
        {config.kind === "action.apply_job_template" ? (
          <ApplyJobTemplateFields
            key={`job-template-${node.id}`}
            node={node}
            config={config}
            nodes={nodes}
            edges={edges}
            templates={jobTemplates}
            members={resources.members}
            teams={resources.taskTeams}
            connectedInputProps={connectedInputProps}
            invalidFields={invalidFields}
            onChangeConfig={onChangeConfig}
            onReplaceGraph={onReplaceGraph}
            nextNodeId={nextNodeId}
          />
        ) : null}
        {config.kind === "action.create_task" &&
        config.step !== "translate" &&
        onReplaceGraph &&
        nextNodeId ? (
          <SaveTaskChainAsTemplate
            key={`save-template-${node.id}`}
            node={node}
            nodes={nodes}
            edges={edges}
            onCreateJobTemplate={onCreateJobTemplate}
            onReplaceGraph={onReplaceGraph}
            nextNodeId={nextNodeId}
          />
        ) : null}
        {config.kind === "action.check_progress" ? (
          <TextField
            id="vw-check-progress-job"
            label={intl.formatMessage(settingUpStepsMessages.checkProgressJobId)}
            description={intl.formatMessage(messages.checkProgressHint)}
            value={config.jobId}
            {...connectedInputProps("jobId")}
            onChange={(value) => onChangeConfig({ ...config, jobId: value })}
            placeholder="{{ nodes.machine_translate.jobId }}"
          />
        ) : null}
        {config.kind === "action.tms_create_job" ||
        config.kind === "action.tms_check_progress" ||
        config.kind === "action.tms_get_translations" ? (
          <>
            <SelectField
              id="vw-tms-provider"
              label={intl.formatMessage(settingUpStepsMessages.tmsProvider)}
              description={intl.formatMessage(messages.tmsProviderHint)}
              placeholder={intl.formatMessage(messages.tmsProviderPlaceholder)}
              value={config.provider}
              invalid={invalidFields.has("provider")}
              items={[
                {
                  value: "smartling",
                  label: intl.formatMessage(messages.tmsProviderSmartling),
                },
                { value: "phrase", label: intl.formatMessage(messages.tmsProviderPhrase) },
                { value: "lokalise", label: intl.formatMessage(messages.tmsProviderLokalise) },
              ]}
              onValueChange={(value) => {
                const provider = VISUAL_TMS_PROVIDERS.find((entry) => entry === value);
                if (provider) onChangeConfig({ ...config, provider });
              }}
            />
            <TextField
              id="vw-tms-project"
              label={intl.formatMessage(settingUpStepsMessages.tmsProjectId)}
              description={intl.formatMessage(messages.tmsProjectIdHint)}
              value={config.tmsProjectId}
              {...connectedInputProps("tmsProjectId")}
              onChange={(value) => onChangeConfig({ ...config, tmsProjectId: value })}
            />
          </>
        ) : null}
        {config.kind === "action.tms_check_progress" ||
        config.kind === "action.tms_get_translations" ? (
          <TextField
            id="vw-tms-jobs"
            label={intl.formatMessage(
              config.kind === "action.tms_check_progress"
                ? settingUpStepsMessages.tmsJobIdsOptional
                : settingUpStepsMessages.tmsJobIds,
            )}
            description={
              config.kind === "action.tms_check_progress"
                ? intl.formatMessage(messages.tmsProgressHint)
                : undefined
            }
            value={config.jobIds}
            {...connectedInputProps("jobIds")}
            onChange={(value) => onChangeConfig({ ...config, jobIds: value })}
            placeholder="{{ nodes.tms_create_job.jobIds }}"
          />
        ) : null}
        {config.kind === "action.tms_create_job" ||
        config.kind === "action.tms_get_translations" ? (
          <>
            <TextField
              id="vw-tms-source-file"
              label={intl.formatMessage(settingUpStepsMessages.localizationSourceFileId)}
              value={config.sourceFileId}
              {...connectedInputProps("sourceFileId")}
              onChange={(value) => onChangeConfig({ ...config, sourceFileId: value })}
              placeholder="{{ trigger.sourceFileId }}"
            />
            <TextField
              id="vw-tms-languages"
              label={intl.formatMessage(settingUpStepsMessages.tmsLanguageIds)}
              description={intl.formatMessage(
                config.kind === "action.tms_create_job"
                  ? messages.tmsLanguageIdsHint
                  : messages.tmsJobLanguageIdsHint,
              )}
              value={config.languageIds}
              {...connectedInputProps("languageIds")}
              onChange={(value) => onChangeConfig({ ...config, languageIds: value })}
              placeholder="fr, de"
            />
          </>
        ) : null}
        {config.kind === "action.tms_create_job" ? (
          <>
            <TextField
              id="vw-tms-job-title"
              label={intl.formatMessage(settingUpStepsMessages.tmsJobTitle)}
              description={
                config.provider === "phrase"
                  ? intl.formatMessage(messages.tmsJobTitlePhraseHint)
                  : undefined
              }
              value={config.title}
              {...connectedInputProps("title")}
              onChange={(value) => onChangeConfig({ ...config, title: value })}
            />
            <TextAreaField
              id="vw-tms-job-description"
              label={intl.formatMessage(settingUpStepsMessages.tmsJobDescription)}
              value={config.description}
              {...connectedInputProps("description")}
              onChange={(value) => onChangeConfig({ ...config, description: value })}
            />
            {config.provider === "lokalise" ? (
              <TextField
                id="vw-tms-assignees"
                label={intl.formatMessage(settingUpStepsMessages.tmsAssigneeIds)}
                value={config.assigneeIds}
                {...connectedInputProps("assigneeIds")}
                onChange={(value) => onChangeConfig({ ...config, assigneeIds: value })}
              />
            ) : null}
          </>
        ) : null}
        {config.kind === "action.tms_get_translations" ? (
          <SelectField
            id="vw-tms-import-mode"
            label={intl.formatMessage(settingUpStepsMessages.tmsImportMode)}
            description={intl.formatMessage(messages.tmsImportModeHint)}
            value={config.importMode}
            items={[
              { value: "needs_review", label: intl.formatMessage(messages.tmsImportModeReview) },
              {
                value: "approve_changed",
                label: intl.formatMessage(messages.tmsImportModeApprove),
              },
            ]}
            onValueChange={(value) => {
              if (value === "needs_review" || value === "approve_changed") {
                onChangeConfig({ ...config, importMode: value });
              }
            }}
          />
        ) : null}
        {config.kind === "action.crowdin_pre_translate" ||
        config.kind === "action.crowdin_create_task" ||
        config.kind === "action.crowdin_check_progress" ? (
          <>
            <TextField
              id="vw-crowdin-project"
              label={intl.formatMessage(settingUpStepsMessages.crowdinProjectId)}
              description={intl.formatMessage(messages.crowdinConnectionHint)}
              value={config.crowdinProjectId}
              {...connectedInputProps("crowdinProjectId")}
              onChange={(value) => onChangeConfig({ ...config, crowdinProjectId: value })}
              placeholder="123456"
            />
            <TextField
              id="vw-crowdin-files"
              label={intl.formatMessage(
                config.kind === "action.crowdin_check_progress"
                  ? settingUpStepsMessages.crowdinFileIdsOptional
                  : settingUpStepsMessages.crowdinFileIds,
              )}
              value={config.fileIds}
              {...connectedInputProps("fileIds")}
              onChange={(value) => onChangeConfig({ ...config, fileIds: value })}
              placeholder="12, 14"
            />
            <TextField
              id="vw-crowdin-languages"
              label={intl.formatMessage(settingUpStepsMessages.crowdinLanguageIds)}
              description={intl.formatMessage(messages.crowdinLanguageIdsHint)}
              value={config.languageIds}
              {...connectedInputProps("languageIds")}
              onChange={(value) => onChangeConfig({ ...config, languageIds: value })}
              placeholder="fr, de"
            />
          </>
        ) : null}
        {config.kind === "action.crowdin_pre_translate" ? (
          <>
            <SelectField
              id="vw-crowdin-method"
              label={intl.formatMessage(settingUpStepsMessages.crowdinPreTranslateMethod)}
              value={config.method}
              items={[
                { value: "tm", label: intl.formatMessage(messages.crowdinMethodTm) },
                { value: "mt", label: intl.formatMessage(messages.crowdinMethodMt) },
                { value: "ai", label: intl.formatMessage(messages.crowdinMethodAi) },
              ]}
              onValueChange={(value) => {
                if (value !== "tm" && value !== "mt" && value !== "ai") {
                  return;
                }
                onChangeConfig({ ...config, method: value });
              }}
            />
            {config.method === "mt" ? (
              <TextField
                id="vw-crowdin-engine"
                label={intl.formatMessage(settingUpStepsMessages.crowdinEngineId)}
                value={config.engineId}
                onChange={(value) => onChangeConfig({ ...config, engineId: value })}
              />
            ) : null}
            {config.method === "ai" ? (
              <TextField
                id="vw-crowdin-prompt"
                label={intl.formatMessage(settingUpStepsMessages.crowdinAiPromptId)}
                value={config.aiPromptId}
                onChange={(value) => onChangeConfig({ ...config, aiPromptId: value })}
              />
            ) : null}
          </>
        ) : null}
        {config.kind === "action.crowdin_create_task" ? (
          <>
            <SelectField
              id="vw-crowdin-task-type"
              label={intl.formatMessage(settingUpStepsMessages.crowdinTaskType)}
              value={config.taskType}
              items={[
                { value: "translate", label: intl.formatMessage(messages.createTaskStepTranslate) },
                { value: "proofread", label: intl.formatMessage(messages.createTaskStepProofread) },
              ]}
              onValueChange={(value) => {
                if (value !== "translate" && value !== "proofread") {
                  return;
                }
                onChangeConfig({ ...config, taskType: value });
              }}
            />
            <TextField
              id="vw-crowdin-assignees"
              label={intl.formatMessage(settingUpStepsMessages.crowdinAssigneeIds)}
              value={config.assigneeIds}
              {...connectedInputProps("assigneeIds")}
              onChange={(value) => onChangeConfig({ ...config, assigneeIds: value })}
            />
            <TextField
              id="vw-crowdin-task-title"
              label={intl.formatMessage(settingUpStepsMessages.crowdinTaskTitle)}
              value={config.title}
              {...connectedInputProps("title")}
              onChange={(value) => onChangeConfig({ ...config, title: value })}
            />
            <TextAreaField
              id="vw-crowdin-task-description"
              label={intl.formatMessage(settingUpStepsMessages.crowdinTaskDescription)}
              value={config.description}
              {...connectedInputProps("description")}
              onChange={(value) => onChangeConfig({ ...config, description: value })}
            />
          </>
        ) : null}
        {config.kind === "action.create_task" ||
        config.kind === "action.update_job" ||
        config.kind === "action.crowdin_create_task" ||
        config.kind === "action.tms_create_job" ? (
          <TextField
            id="vw-task-due-at"
            label={intl.formatMessage(settingUpStepsMessages.taskDueAt)}
            description={intl.formatMessage(
              config.kind === "action.update_job"
                ? messages.updateJobDueAtHint
                : messages.taskDueAtHint,
            )}
            value={config.dueAt ?? ""}
            {...connectedInputProps("dueAt")}
            onChange={(value) => onChangeConfig({ ...config, dueAt: value })}
            placeholder="{{ trigger.body.dueAt }}"
          />
        ) : null}
        {config.kind === "action.create_task" || config.kind === "action.update_job" ? (
          <NumberField
            id="vw-task-due-in-hours"
            label={intl.formatMessage(settingUpStepsMessages.taskDueInHours)}
            description={intl.formatMessage(messages.taskDueInHoursHint)}
            value={config.dueInHours}
            onChange={(value) => {
              const hours = Number.parseInt(value, 10);
              onChangeConfig({
                ...config,
                dueInHours: Number.isFinite(hours) && hours > 0 ? hours : undefined,
              });
            }}
          />
        ) : null}
        {config.kind === "action.create_task" && config.step !== "translate" && config.scope ? (
          <TaskOpensAfterField
            key={`after-${node.id}`}
            node={node}
            config={config}
            nodes={nodes}
            edges={edges}
            stepTitle={stepTitle}
            invalid={invalidFields.has("afterJobId")}
            onChangeConfig={onChangeConfig}
          />
        ) : null}
        {config.kind === "action.create_task" && config.step !== "translate" && !config.scope ? (
          <TextField
            id="vw-task-after-job"
            label={intl.formatMessage(settingUpStepsMessages.createTaskAfterJob)}
            description={intl.formatMessage(messages.createTaskAfterJobHint)}
            value={config.afterJobId ?? ""}
            {...connectedInputProps("afterJobId")}
            onChange={(value) => onChangeConfig({ ...config, afterJobId: value })}
            placeholder="{{ nodes.create_task.jobId }}"
          />
        ) : null}
        {config.kind === "action.crowdin_check_progress" ? (
          <>
            <TextField
              id="vw-crowdin-tasks"
              label={intl.formatMessage(settingUpStepsMessages.crowdinTaskIds)}
              description={intl.formatMessage(messages.crowdinProgressHint)}
              value={config.taskIds}
              {...connectedInputProps("taskIds")}
              onChange={(value) => onChangeConfig({ ...config, taskIds: value })}
              placeholder="{{ nodes.crowdin_create_task.taskIds }}"
            />
            <TextField
              id="vw-crowdin-pre-translation"
              label={intl.formatMessage(settingUpStepsMessages.crowdinPreTranslationId)}
              value={config.preTranslationId}
              {...connectedInputProps("preTranslationId")}
              onChange={(value) => onChangeConfig({ ...config, preTranslationId: value })}
              placeholder="{{ nodes.crowdin_pre_translate.preTranslationId }}"
            />
          </>
        ) : null}
        {config.kind === "ai.decide" ? (
          <DecideFields
            config={config}
            onChangeConfig={onChangeConfig}
            connectedInputProps={connectedInputProps}
            invalidFields={invalidFields}
          />
        ) : null}
        {config.kind === "ai.agent" ? (
          <>
            <TextAreaField
              id="vw-ai-prompt"
              label={intl.formatMessage(settingUpStepsMessages.aiPrompt)}
              description={intl.formatMessage(messages.aiPromptHint)}
              value={config.prompt}
              {...connectedInputProps("prompt")}
              onChange={(value) => onChangeConfig({ ...config, prompt: value })}
            />
            <TextAreaField
              id="vw-ai-instructions"
              label={intl.formatMessage(settingUpStepsMessages.aiInstructions)}
              description={intl.formatMessage(messages.aiInstructionsHint)}
              placeholder={intl.formatMessage(messages.aiInstructionsPlaceholder)}
              value={config.instructions ?? ""}
              {...connectedInputProps("instructions")}
              onChange={(value) => onChangeConfig({ ...config, instructions: value })}
            />
            <AiAgentSkillsAndTools
              config={config}
              onChangeConfig={onChangeConfig}
              repositories={resources.repositories}
              githubConnected={resources.githubConnected}
              githubRefProps={connectedInputProps("githubRef")}
              invalidRepository={invalidFields.has("githubInstallationRepositoryId")}
            />
          </>
        ) : null}
        {config.kind === "trigger.manual" || config.kind === "logic.try_catch" ? (
          <Box paddingY="3u">
            <TypographyP size="small" tone="subtle" wrapStyle="balance" alignment="center">
              <FormattedMessage
                {...(config.kind === "trigger.manual" ? messages.noConfig : messages.noSettings)}
              />
            </TypographyP>
          </Box>
        ) : null}
        {wireOnlyInputs.map((field) => (
          <WorkflowBoundField
            key={field.name}
            id={`vw-port-${field.name}`}
            label={field.name.slice("value.".length)}
            value=""
            onChange={() => {}}
            editable={false}
            invalid={invalidFields.has(field.name)}
            port={portFor(field.name)}
          />
        ))}
        {onChangeContract ? (
          <StepDataPanel
            section="settings"
            node={node}
            edges={edges}
            credentialField={connectedFields.credentialField}
            onChange={onChangeContract}
          />
        ) : null}
        {"onError" in config ? (
          <Box border="top" paddingTop="1u">
            {" "}
            <Collapsible open={failOpen} onOpenChange={setFailOpen}>
              <CollapsibleTrigger
                render={
                  <Button type="button" variant="ghost" size="sm" width="full" align="between" />
                }
              >
                <Row tagName="span" spacing="1u" alignY="center" width="auto">
                  <CaretRightIcon className={cn("size-3.5", failOpen && "rotate-90")} />
                  <FormattedMessage {...messages.ifStepFails} />
                </Row>
                <Text tagName="span" size="xsmall" weight="regular" tone="subtle">
                  {intl.formatMessage(errorBehaviorMessage(config.onError ?? "stop"))}
                </Text>
              </CollapsibleTrigger>
              <CollapsibleContent paddingTop="1.5u" spacing="2u">
                <ErrorBehaviorField
                  value={config.onError ?? "stop"}
                  onChange={(onError) => onChangeConfig({ ...config, onError })}
                />
                {config.kind === "action.http" ? (
                  <CheckboxField
                    id="vw-http-fail-on-error"
                    label={intl.formatMessage(settingUpStepsMessages.httpFailOnError)}
                    checked={config.failOnHttpError ?? true}
                    onCheckedChange={(checked) =>
                      onChangeConfig({ ...config, failOnHttpError: checked === true })
                    }
                  />
                ) : null}
              </CollapsibleContent>
            </Collapsible>
          </Box>
        ) : null}
        {node.data.lastOutput || node.data.lastError ? (
          <Box display="grid" spacing="1u" border="top" paddingTop="2u">
            <Label>
              <FormattedMessage {...messages.nodeOutputTitle} />
            </Label>
            <WorkflowJsonValue value={node.data.lastOutput ?? node.data.lastError} />
          </Box>
        ) : null}
      </TabsContent>
      <WorkflowIssueList
        issues={issues}
        nodes={nodes}
        selectedNodeId={node.id}
        onSelectNode={
          onSelectNode
            ? (nodeId) => {
                showIssueTab();
                onSelectNode(nodeId);
              }
            : undefined
        }
        onShowNode={
          onShowNode
            ? (nodeId) => {
                showIssueTab();
                onShowNode(nodeId);
              }
            : undefined
        }
      />
    </Tabs>
  );
}

type AiAgentConfig = Extract<VisualNodeConfig, { kind: "ai.agent" }>;

const AI_AGENT_TOOL_LABELS: Record<
  VisualAiAgentToolId,
  { label: MessageDescriptor; hint: MessageDescriptor }
> = {
  web_search: { label: messages.aiToolWebSearch, hint: messages.aiToolWebSearchHint },
  fetch_url: { label: messages.aiToolFetchUrl, hint: messages.aiToolFetchUrlHint },
  search_glossary: { label: messages.aiToolGlossary, hint: messages.aiToolGlossaryHint },
  search_guidelines: { label: messages.aiToolGuidelines, hint: messages.aiToolGuidelinesHint },
  github_repository: { label: messages.aiToolGithub, hint: messages.aiToolGithubHint },
};

function AiAgentSkillsAndTools({
  config,
  onChangeConfig,
  repositories,
  githubConnected,
  githubRefProps,
  invalidRepository,
}: {
  config: AiAgentConfig;
  onChangeConfig: (config: VisualNodeConfig) => void;
  repositories: readonly { id: string; fullName: string }[];
  githubConnected: boolean;
  githubRefProps: { port?: BoundPort; invalid: boolean };
  invalidRepository: boolean;
}) {
  const intl = useIntl();
  const tools = config.tools ?? [];
  const skillIds = config.skillIds ?? [];

  const setSkill = (skillId: string, checked: boolean) => {
    const skill = VISUAL_AI_AGENT_SKILLS.find((item) => item.id === skillId);
    if (!skill) return;
    if (!checked) {
      onChangeConfig({ ...config, skillIds: skillIds.filter((id) => id !== skillId) });
      return;
    }
    const needed = visualAiAgentToolsForSkill(skill) ?? [];
    const conflicts = needed.map(visualAiAgentToolConflict);
    const nextTools = VISUAL_AI_AGENT_TOOL_IDS.filter(
      (tool) => needed.includes(tool) || (tools.includes(tool) && !conflicts.includes(tool)),
    );
    onChangeConfig({
      ...config,
      skillIds: [
        ...skillIds.filter(
          (id) => id !== skillId && missingVisualAiAgentSkillTools([id], nextTools).length === 0,
        ),
        skillId,
      ],
      tools: nextTools,
    });
  };

  const setTool = (tool: VisualAiAgentToolId, checked: boolean) => {
    // Some tools cannot run together, so turning one on turns the other off.
    const conflict = checked ? visualAiAgentToolConflict(tool) : null;
    const nextTools = VISUAL_AI_AGENT_TOOL_IDS.filter((item) =>
      item === tool ? checked : item !== conflict && tools.includes(item),
    );
    // A skill cannot stay without the tools it runs on.
    const nextSkillIds = skillIds.filter(
      (id) => missingVisualAiAgentSkillTools([id], nextTools).length === 0,
    );
    onChangeConfig({ ...config, tools: nextTools, skillIds: nextSkillIds });
  };

  const skillsNeeding = (tool: VisualAiAgentToolId) =>
    VISUAL_AI_AGENT_SKILLS.filter(
      (skill) => skillIds.includes(skill.id) && visualAiAgentToolsForSkill(skill)?.includes(tool),
    ).map((skill) => skill.name);

  return (
    <>
      <Box display="grid" spacing="1u">
        <Box display="grid" spacing="0.25u">
          <Label>
            <FormattedMessage {...settingUpStepsMessages.aiSkills} />
          </Label>
          <Text size="small" tone="subtle">
            <FormattedMessage {...messages.aiSkillsHint} />
          </Text>
        </Box>
        {VISUAL_AI_AGENT_SKILLS.map((skill) => (
          <Row key={skill.id} spacing="1u" alignY="start" width="auto">
            <Checkbox
              id={`vw-ai-skill-${skill.id}`}
              align="text"
              checked={skillIds.includes(skill.id)}
              onCheckedChange={(value) => setSkill(skill.id, value === true)}
            />
            <Box display="grid" spacing="0.25u">
              <Label htmlFor={`vw-ai-skill-${skill.id}`}>{skill.name}</Label>
              <Text size="xsmall" tone="subtle">
                {skill.description}
              </Text>
            </Box>
          </Row>
        ))}
      </Box>
      <Box display="grid" spacing="1u">
        <Box display="grid" spacing="0.25u">
          <Label>
            <FormattedMessage {...settingUpStepsMessages.aiTools} />
          </Label>
          <Text size="small" tone="subtle">
            <FormattedMessage {...messages.aiToolsHint} />
          </Text>
        </Box>
        {VISUAL_AI_AGENT_TOOL_IDS.map((tool) => {
          const checked = tools.includes(tool);
          const neededBy = checked ? skillsNeeding(tool) : [];
          const conflict = visualAiAgentToolConflict(tool);
          return (
            <Row key={tool} spacing="1u" alignY="start" width="auto">
              <Checkbox
                id={`vw-ai-tool-${tool}`}
                align="text"
                checked={checked}
                onCheckedChange={(value) => setTool(tool, value === true)}
              />
              <Box display="grid" spacing="0.25u">
                <Label htmlFor={`vw-ai-tool-${tool}`}>
                  <FormattedMessage {...AI_AGENT_TOOL_LABELS[tool].label} />
                </Label>
                <Text size="xsmall" tone="subtle">
                  <FormattedMessage {...AI_AGENT_TOOL_LABELS[tool].hint} />
                </Text>
                {conflict ? (
                  <Text size="xsmall" tone="subtle">
                    <FormattedMessage
                      {...messages.aiToolConflict}
                      values={{
                        tool: intl.formatMessage(AI_AGENT_TOOL_LABELS[conflict].label),
                      }}
                    />
                  </Text>
                ) : null}
                {neededBy.length > 0 ? (
                  <Text size="xsmall" tone="subtle">
                    <FormattedMessage
                      {...messages.aiSkillNeedsTool}
                      values={{ skills: intl.formatList(neededBy, { type: "conjunction" }) }}
                    />
                  </Text>
                ) : null}
              </Box>
            </Row>
          );
        })}
      </Box>
      {tools.includes("github_repository") ? (
        githubConnected ? (
          <>
            <SelectField
              id="vw-ai-github-repo"
              label={intl.formatMessage(settingUpStepsMessages.githubRepository)}
              value={config.githubInstallationRepositoryId ?? ""}
              placeholder={intl.formatMessage(messages.selectRepository)}
              invalid={invalidRepository}
              items={repositories.map((repository) => ({
                value: repository.id,
                label: repository.fullName,
              }))}
              onValueChange={(value) => {
                if (!value) return;
                onChangeConfig({ ...config, githubInstallationRepositoryId: value });
              }}
            />
            <TextField
              id="vw-ai-github-ref"
              label={intl.formatMessage(settingUpStepsMessages.aiGithubRef)}
              description={intl.formatMessage(messages.aiGithubRefHint)}
              value={config.githubRef ?? ""}
              {...githubRefProps}
              onChange={(value) => onChangeConfig({ ...config, githubRef: value })}
              placeholder="main"
            />
          </>
        ) : (
          <TypographyP size="small" tone="subtle">
            <FormattedMessage {...messages.aiGithubNotConnected} />
          </TypographyP>
        )
      ) : null}
    </>
  );
}

function KeyValueEditor({
  label,
  keyLabel,
  valueLabel,
  pairs,
  onChange,
}: {
  label: string;
  keyLabel?: string;
  valueLabel?: string;
  pairs: VisualKeyValuePair[];
  onChange: (pairs: VisualKeyValuePair[]) => void;
}) {
  const intl = useIntl();
  const resolvedKeyLabel = keyLabel ?? intl.formatMessage(messages.keyValueKey);
  const resolvedValueLabel = valueLabel ?? intl.formatMessage(messages.keyValueValue);
  const fieldName = (field: string, index: number) =>
    intl.formatMessage(messages.keyValueFieldName, { list: label, field, row: index + 1 });

  return (
    <Box display="grid" spacing="1u">
      <Label>{label}</Label>
      {pairs.map((pair, index) => (
        <Box key={`kv-${index}`} display="grid" spacing="1u">
          <Input
            aria-label={fieldName(resolvedKeyLabel, index)}
            value={pair.key}
            placeholder={resolvedKeyLabel}
            onChange={(event) => {
              onChange(
                pairs.map((entry, entryIndex) =>
                  entryIndex === index ? { ...entry, key: event.target.value } : entry,
                ),
              );
            }}
          />
          <Row spacing="1u" alignY="center" width="auto">
            <Input
              aria-label={fieldName(resolvedValueLabel, index)}
              value={pair.value}
              placeholder={resolvedValueLabel}
              onChange={(event) => {
                onChange(
                  pairs.map((entry, entryIndex) =>
                    entryIndex === index ? { ...entry, value: event.target.value } : entry,
                  ),
                );
              }}
            />
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={intl.formatMessage(messages.removeKeyValuePair, { number: index + 1 })}
              onClick={() => onChange(pairs.filter((_, entryIndex) => entryIndex !== index))}
            >
              <TrashIcon className="size-4" />
            </Button>
          </Row>
        </Box>
      ))}
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => onChange([...pairs, { key: "", value: "" }])}
      >
        <PlusIcon className="size-4" />
        <FormattedMessage {...messages.addKeyValuePair} />
      </Button>
    </Box>
  );
}

type PickAssigneeConfig = Extract<VisualNodeConfig, { kind: "action.pick_assignee" }>;

const TASK_STEPS: { value: VisualTaskStep; message: MessageDescriptor }[] = [
  { value: "translate", message: messages.createTaskStepTranslate },
  { value: "edit", message: messages.createTaskStepEdit },
  { value: "proofread", message: messages.createTaskStepProofread },
];

const STRATEGY_CHOICES: {
  value: VisualAssignmentStrategy;
  label: MessageDescriptor;
  description: MessageDescriptor;
}[] = [
  {
    value: "least_busy",
    label: messages.pickAssigneeStrategyLeastBusyShort,
    description: messages.pickAssigneeStrategyLeastBusyDescription,
  },
  {
    value: "round_robin",
    label: messages.pickAssigneeStrategyRoundRobinShort,
    description: messages.pickAssigneeStrategyRoundRobinDescription,
  },
  {
    value: "first",
    label: messages.pickAssigneeStrategyFirstShort,
    description: messages.pickAssigneeStrategyFirstDescription,
  },
];

/** The conditions a rule can have; a rule shows only those it uses. */
type AssignmentCondition = "locales" | "jobTypes" | "size" | "dueWithin";

const ASSIGNMENT_CONDITIONS: { value: AssignmentCondition; label: MessageDescriptor }[] = [
  { value: "locales", label: messages.pickAssigneeConditionLanguage },
  { value: "jobTypes", label: messages.pickAssigneeConditionJobType },
  { value: "size", label: messages.pickAssigneeConditionSize },
  { value: "dueWithin", label: messages.pickAssigneeConditionDueSoon },
];

function ruleUsesCondition(rule: VisualAssignmentRule, condition: AssignmentCondition) {
  switch (condition) {
    case "locales":
      return parseRuleLocales(rule.locales).length > 0;
    case "jobTypes":
      return rule.jobTypes.length > 0;
    case "size":
      return rule.minSize !== undefined || rule.maxSize !== undefined;
    case "dueWithin":
      return rule.dueWithinHours !== undefined;
  }
}

/** The rule without that condition, so it matches any value of it again. */
function clearRuleCondition(
  rule: VisualAssignmentRule,
  condition: AssignmentCondition,
): VisualAssignmentRule {
  switch (condition) {
    case "locales":
      return { ...rule, locales: "" };
    case "jobTypes":
      return { ...rule, jobTypes: [] };
    case "size":
      return { ...rule, minSize: undefined, maxSize: undefined };
    case "dueWithin":
      return { ...rule, dueWithinHours: undefined };
  }
}

function parseRuleLocales(text: string): string[] {
  return text
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean);
}

/** A locale code in its standard spelling, or null when it is not one. */
function canonicalLocale(code: string): string | null {
  try {
    return Intl.getCanonicalLocales(code)[0] ?? null;
  } catch {
    return null;
  }
}

/** A locale as people read it, such as French (Canada), falling back to its code. */
function localeName(intl: IntlShape, code: string) {
  try {
    return intl.formatDisplayName(code, { type: "language" }) ?? code;
  } catch {
    return code;
  }
}

/** The rule's conditions in a few words, such as "French, German · Post-edit". */
function describeRuleConditions(intl: IntlShape, rule: VisualAssignmentRule): string {
  const parts: string[] = [];
  const locales = parseRuleLocales(rule.locales);
  if (locales.length > 0) {
    parts.push(intl.formatList(locales.map((code) => localeName(intl, code))));
  }
  if (rule.jobTypes.length > 0) {
    parts.push(
      intl.formatList(
        rule.jobTypes.map((type) =>
          intl.formatMessage(TASK_STEPS.find((step) => step.value === type)!.message),
        ),
        { type: "disjunction" },
      ),
    );
  }
  if (rule.minSize !== undefined || rule.maxSize !== undefined) {
    parts.push(
      rule.minSize !== undefined && rule.maxSize !== undefined
        ? intl.formatMessage(messages.pickAssigneeSizeBetween, {
            min: rule.minSize,
            max: rule.maxSize,
          })
        : rule.minSize !== undefined
          ? intl.formatMessage(messages.pickAssigneeSizeAtLeast, { min: rule.minSize })
          : intl.formatMessage(messages.pickAssigneeSizeAtMost, { max: rule.maxSize }),
    );
  }
  if (rule.dueWithinHours !== undefined) {
    parts.push(
      intl.formatMessage(messages.pickAssigneeDueWithinSummary, { hours: rule.dueWithinHours }),
    );
  }
  return parts.length > 0 ? parts.join(" · ") : intl.formatMessage(messages.pickAssigneeAnyWork);
}

/**
 * Who gets the work: an ordered list of rules read as sentences, with Everyone else as its last
 * row, then how one person is chosen from a rule's people, then the routed work's details.
 */
function PickAssigneeFields({
  config,
  readsFrom,
  members,
  connectedInputProps,
  onChangeConfig,
}: {
  config: PickAssigneeConfig;
  /** The step that a setting's template text reads from, by name. */
  readsFrom: (text: string) => string | undefined;
  members: readonly StepMemberOption[];
  connectedInputProps: (portId: string) => { port?: BoundPort; invalid?: boolean };
  onChangeConfig: (config: VisualNodeConfig) => void;
}) {
  const intl = useIntl();
  const peopleSource = config.peopleSource ?? "workspace";
  // A new rule, and one nobody gets work from, opens for editing.
  const [openRuleIds, setOpenRuleIds] = useState<ReadonlySet<string>>(
    () => new Set(config.rules.filter((rule) => rule.assigneeIds.length === 0).map((r) => r.id)),
  );
  const setRuleOpen = (ruleId: string, open: boolean) =>
    setOpenRuleIds((current) => {
      const next = new Set(current);
      if (open) next.add(ruleId);
      else next.delete(ruleId);
      return next;
    });
  const setRules = (rules: VisualAssignmentRule[]) => onChangeConfig({ ...config, rules });
  const setPeopleSource = (next: VisualAssigneeSource) => {
    if (next === peopleSource) return;
    onChangeConfig({
      ...config,
      peopleSource: next,
      rules: config.rules.map((rule) => ({ ...rule, assigneeIds: [] })),
      fallbackAssigneeIds: [],
    });
  };
  const moveRule = (from: number, to: number) => {
    const rules = [...config.rules];
    const [rule] = rules.splice(from, 1);
    rules.splice(to, 0, rule!);
    setRules(rules);
  };
  const strategy = STRATEGY_CHOICES.find((choice) => choice.value === config.strategy);
  const usesSize = config.rules.some((rule) => ruleUsesCondition(rule, "size"));
  const usesDueWithin = config.rules.some((rule) => ruleUsesCondition(rule, "dueWithin"));
  const jobTypeInput = connectedInputProps("jobType");
  const localeInput = connectedInputProps("locale");
  const sizeInput = connectedInputProps("size");
  const dueAtInput = connectedInputProps("dueAt");
  const excludeInput = connectedInputProps("excludeAssigneeIds");
  /** Where a setting's value comes from: a wire, template text naming a step, or the value itself. */
  const describeWorkDetail = (
    input: { port?: BoundPort },
    value: string,
    from: MessageDescriptor,
    set: MessageDescriptor,
    show: (value: string) => string,
  ) => {
    const trimmed = value.trim();
    const step =
      input.port?.source?.label ?? (trimmed.startsWith("{{") ? readsFrom(trimmed) : undefined);
    if (step) return intl.formatMessage(from, { step });
    if (trimmed.startsWith("{{")) return intl.formatMessage(messages.pickAssigneeWorkFromEarlier);
    return trimmed ? intl.formatMessage(set, { value: show(trimmed) }) : null;
  };
  const workDetails = [
    describeWorkDetail(
      localeInput,
      config.locale,
      messages.pickAssigneeWorkLanguageFrom,
      messages.pickAssigneeWorkLanguage,
      (value) => value,
    ),
    describeWorkDetail(
      jobTypeInput,
      config.jobType,
      messages.pickAssigneeWorkJobTypeFrom,
      messages.pickAssigneeWorkJobType,
      (value) => jobTypeLabel(intl, value),
    ),
  ].filter((part): part is string => part !== null);
  // A job type the picker cannot show, such as template text, stays editable as text.
  const jobTypeAsText =
    Boolean(jobTypeInput.port?.source) ||
    (config.jobType.trim() !== "" && normalizeTaskStep(config.jobType) === null);
  const workDetailsInvalid = Boolean(localeInput.invalid || jobTypeInput.invalid);

  return (
    <>
      <Box display="grid" spacing="1u">
        <Row
          spacing="1u"
          alignX="spaceBetween"
          alignY="center"
          wrap="wrap"
          constrainChildren={false}
          width="auto"
        >
          <Label id="vw-pick-assignee-rules-label">
            <FormattedMessage {...settingUpStepsMessages.pickAssigneeWhoGetsWork} />
          </Label>
          <Tabs
            value={peopleSource}
            onValueChange={(value) => {
              if (value === "workspace" || value === "crowdin") setPeopleSource(value);
            }}
          >
            <TabsList
              aria-label={intl.formatMessage(settingUpStepsMessages.pickAssigneePeopleSource)}
            >
              <TabsTrigger value="workspace">
                <FormattedMessage {...messages.pickAssigneePeopleWorkspaceShort} />
              </TabsTrigger>
              <TabsTrigger value="crowdin">
                <FormattedMessage {...messages.pickAssigneePeopleCrowdinShort} />
              </TabsTrigger>
            </TabsList>
          </Tabs>
        </Row>
        <Text size="small" tone="subtle">
          <FormattedMessage {...messages.pickAssigneeFirstMatchHint} />
        </Text>
        {peopleSource === "crowdin" ? (
          <TextField
            id="vw-pick-assignee-crowdin-project"
            label={intl.formatMessage(settingUpStepsMessages.crowdinProjectId)}
            description={`${intl.formatMessage(messages.pickAssigneePeopleSourceHint)} ${intl.formatMessage(messages.crowdinConnectionHint)}`}
            value={config.crowdinProjectId ?? ""}
            onChange={(value) => onChangeConfig({ ...config, crowdinProjectId: value })}
            placeholder="123456"
          />
        ) : null}
        <List aria-labelledby="vw-pick-assignee-rules-label" ordered spacing="1u">
          {config.rules.map((rule, index) => (
            <Box tagName="li" key={rule.id}>
              <AssignmentRuleRow
                rule={rule}
                number={index + 1}
                open={openRuleIds.has(rule.id)}
                onOpenChange={(open) => setRuleOpen(rule.id, open)}
                members={members}
                peopleSource={peopleSource}
                canMoveUp={index > 0}
                canMoveDown={index < config.rules.length - 1}
                onMoveUp={() => moveRule(index, index - 1)}
                onMoveDown={() => moveRule(index, index + 1)}
                onRemove={() => setRules(config.rules.filter((entry) => entry.id !== rule.id))}
                onChange={(next) =>
                  setRules(config.rules.map((entry) => (entry.id === rule.id ? next : entry)))
                }
              />
            </Box>
          ))}
          <Box
            tagName="li"
            display="grid"
            spacing="1u"
            borderRadius="medium"
            border="standard"
            background="faint"
            padding="1.5u"
          >
            <AssigneePeopleField
              id="vw-pick-assignee-fallback"
              label={intl.formatMessage(settingUpStepsMessages.pickAssigneeEveryoneElse)}
              description={intl.formatMessage(
                config.fallbackAssigneeIds.length > 0
                  ? messages.pickAssigneeEveryoneElseHint
                  : messages.pickAssigneeEveryoneElseEmptyHint,
              )}
              source={peopleSource}
              members={members}
              value={config.fallbackAssigneeIds}
              onChange={(ids) => onChangeConfig({ ...config, fallbackAssigneeIds: ids })}
            />
          </Box>
        </List>
        <Button
          type="button"
          variant="outline"
          size="sm"
          width="content"
          onClick={() => {
            const rule = createAssignmentRule();
            setRules([...config.rules, rule]);
            setRuleOpen(rule.id, true);
          }}
        >
          <PlusIcon className="size-4" />
          <FormattedMessage {...messages.pickAssigneeAddRule} />
        </Button>
      </Box>

      <Box display="grid" spacing="1u">
        <Label id="vw-pick-assignee-strategy-label">
          <FormattedMessage {...settingUpStepsMessages.pickAssigneeSeveralPeople} />
        </Label>
        <Tabs
          value={config.strategy}
          onValueChange={(value) => {
            const choice = STRATEGY_CHOICES.find((entry) => entry.value === value);
            if (choice) onChangeConfig({ ...config, strategy: choice.value });
          }}
        >
          <TabsList aria-labelledby="vw-pick-assignee-strategy-label" width="fill">
            {STRATEGY_CHOICES.map((choice) => (
              <TabsTrigger key={choice.value} value={choice.value}>
                <FormattedMessage {...choice.label} />
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
        {strategy ? (
          <Text size="xsmall" tone="subtle">
            <FormattedMessage {...strategy.description} />
          </Text>
        ) : null}
      </Box>

      <Box
        border="standard"
        borderTone={workDetailsInvalid ? "critical" : "standard"}
        borderRadius="medium"
        overflow="hidden"
      >
        {" "}
        <Collapsible defaultOpen={workDetailsInvalid}>
          <CollapsibleTrigger variant="panel">
            <Rows tagName="span" spacing="0" minWidth="0">
              <Text tagName="span" size="small" weight="medium">
                <FormattedMessage {...messages.pickAssigneeWorkDetails} />
              </Text>
              <Text tagName="span" lineClamp={1} size="xsmall" tone="subtle">
                {workDetails.length > 0
                  ? workDetails.join(" · ")
                  : intl.formatMessage(messages.pickAssigneeWorkDetailsEmpty)}
              </Text>
            </Rows>
            <CaretRightIcon
              aria-hidden
              className="ms-auto size-4 shrink-0 text-muted-foreground transition-transform group-aria-expanded:rotate-90"
            />
          </CollapsibleTrigger>
          <CollapsibleContent inset paddingTop="0.5u" spacing="2u">
            <Text size="small" tone="subtle">
              <FormattedMessage {...messages.pickAssigneeWorkDetailsHint} />
            </Text>
            <TextField
              id="vw-pick-assignee-locale"
              label={intl.formatMessage(settingUpStepsMessages.pickAssigneeLocale)}
              description={intl.formatMessage(messages.pickAssigneeLocaleHint)}
              value={config.locale}
              {...localeInput}
              onChange={(value) => onChangeConfig({ ...config, locale: value })}
              placeholder="fr-FR"
            />
            {jobTypeAsText ? (
              <TextField
                id="vw-pick-assignee-job-type"
                label={intl.formatMessage(settingUpStepsMessages.pickAssigneeJobType)}
                value={config.jobType}
                {...jobTypeInput}
                onChange={(value) => onChangeConfig({ ...config, jobType: value })}
              />
            ) : (
              <SelectField
                id="vw-pick-assignee-job-type"
                label={intl.formatMessage(settingUpStepsMessages.pickAssigneeJobType)}
                description={intl.formatMessage(messages.pickAssigneeJobTypeSelectHint)}
                value={normalizeTaskStep(config.jobType) ?? ANY_JOB_TYPE_VALUE}
                invalid={jobTypeInput.invalid}
                items={[
                  {
                    value: ANY_JOB_TYPE_VALUE,
                    label: intl.formatMessage(messages.pickAssigneeJobTypeNotSet),
                  },
                  ...TASK_STEPS.map((step) => ({
                    value: step.value,
                    label: intl.formatMessage(step.message),
                  })),
                ]}
                onValueChange={(value) =>
                  onChangeConfig({
                    ...config,
                    jobType: !value || value === ANY_JOB_TYPE_VALUE ? "" : value,
                  })
                }
              />
            )}
            {usesSize || config.size.trim() || sizeInput.port?.source ? (
              <TextField
                id="vw-pick-assignee-size"
                label={intl.formatMessage(settingUpStepsMessages.pickAssigneeSize)}
                description={intl.formatMessage(messages.pickAssigneeSizeHint)}
                value={config.size}
                {...sizeInput}
                onChange={(value) => onChangeConfig({ ...config, size: value })}
                placeholder="1200"
              />
            ) : null}
            {usesDueWithin || config.dueAt.trim() || dueAtInput.port?.source ? (
              <TextField
                id="vw-pick-assignee-due-at"
                label={intl.formatMessage(settingUpStepsMessages.pickAssigneeDueAt)}
                description={intl.formatMessage(messages.pickAssigneeDueAtHint)}
                value={config.dueAt}
                {...dueAtInput}
                onChange={(value) => onChangeConfig({ ...config, dueAt: value })}
                placeholder="2026-05-01T17:00:00Z"
              />
            ) : null}
            <TextField
              id="vw-pick-assignee-exclude"
              label={intl.formatMessage(messages.pickAssigneeExclude)}
              description={intl.formatMessage(messages.pickAssigneeExcludeHint)}
              value={config.excludeAssigneeIds ?? ""}
              {...excludeInput}
              onChange={(value) => onChangeConfig({ ...config, excludeAssigneeIds: value })}
              placeholder="{{ nodes.pick_assignee.assigneeId }}"
            />
          </CollapsibleContent>
        </Collapsible>
      </Box>
    </>
  );
}

const ANY_JOB_TYPE_VALUE = "any";

type CreateTaskConfig = Extract<VisualNodeConfig, { kind: "action.create_task" }>;

/**
 * Who gets each task of an Assign task step that chooses by rules: Pick assignee's rule table,
 * checked for each task's languages, the people for tasks no rule covers, and how one of several
 * people is picked.
 */
function CreateTaskRulesFields({
  config,
  members,
  invalid,
  onChangeConfig,
}: {
  config: CreateTaskConfig;
  members: readonly StepMemberOption[];
  invalid: boolean;
  onChangeConfig: (config: VisualNodeConfig) => void;
}) {
  const intl = useIntl();
  const rules = config.rules ?? [];
  const fallbackAssigneeIds = config.fallbackAssigneeIds ?? [];
  const strategy = config.rulesStrategy ?? "least_busy";
  // A new rule, and one nobody gets work from, opens for editing.
  const [openRuleIds, setOpenRuleIds] = useState<ReadonlySet<string>>(
    () => new Set(rules.filter((rule) => rule.assigneeIds.length === 0).map((rule) => rule.id)),
  );
  const setRuleOpen = (ruleId: string, open: boolean) =>
    setOpenRuleIds((current) => {
      const next = new Set(current);
      if (open) next.add(ruleId);
      else next.delete(ruleId);
      return next;
    });
  const setRules = (next: VisualAssignmentRule[]) => onChangeConfig({ ...config, rules: next });
  const moveRule = (from: number, to: number) => {
    const next = [...rules];
    const [rule] = next.splice(from, 1);
    next.splice(to, 0, rule!);
    setRules(next);
  };

  return (
    <Box display="grid" spacing="1u">
      <Label id="vw-create-task-rules-label">
        <FormattedMessage {...workScopeMessages.rulesLabel} />
      </Label>
      <Text size="small" tone="subtle">
        <FormattedMessage {...workScopeMessages.rulesHint} />
      </Text>
      <ol
        aria-labelledby="vw-create-task-rules-label"
        className={cn("grid gap-2", invalid && "rounded-lg ring-1 ring-destructive")}
      >
        {rules.map((rule, index) => (
          <Box tagName="li" key={rule.id}>
            <AssignmentRuleRow
              rule={rule}
              number={index + 1}
              open={openRuleIds.has(rule.id)}
              onOpenChange={(open) => setRuleOpen(rule.id, open)}
              members={members}
              peopleSource="workspace"
              canMoveUp={index > 0}
              canMoveDown={index < rules.length - 1}
              onMoveUp={() => moveRule(index, index - 1)}
              onMoveDown={() => moveRule(index, index + 1)}
              onRemove={() => setRules(rules.filter((entry) => entry.id !== rule.id))}
              onChange={(next) =>
                setRules(rules.map((entry) => (entry.id === rule.id ? next : entry)))
              }
            />
          </Box>
        ))}
        <Box
          tagName="li"
          display="grid"
          spacing="1u"
          borderRadius="medium"
          border="standard"
          background="faint"
          padding="1.5u"
        >
          <AssigneePeopleField
            id="vw-create-task-rules-fallback"
            label={intl.formatMessage(workScopeMessages.rulesFallback)}
            description={intl.formatMessage(workScopeMessages.rulesFallbackHint)}
            source="workspace"
            members={members}
            value={fallbackAssigneeIds}
            onChange={(ids) => onChangeConfig({ ...config, fallbackAssigneeIds: ids })}
          />
        </Box>
      </ol>
      {invalid ? (
        <Text role="alert" size="xsmall" tone="critical">
          <FormattedMessage {...workScopeMessages.rulesNobody} />
        </Text>
      ) : null}
      <Button
        type="button"
        variant="outline"
        size="sm"
        width="content"
        onClick={() => {
          const rule = createAssignmentRule();
          setRules([...rules, rule]);
          setRuleOpen(rule.id, true);
        }}
      >
        <PlusIcon className="size-4" />
        <FormattedMessage {...messages.pickAssigneeAddRule} />
      </Button>
      <SelectField
        id="vw-create-task-rules-strategy"
        label={intl.formatMessage(workScopeMessages.rulesStrategy)}
        description={intl.formatMessage(
          (STRATEGY_CHOICES.find((choice) => choice.value === strategy) ?? STRATEGY_CHOICES[0]!)
            .description,
        )}
        value={strategy}
        items={STRATEGY_CHOICES.map((choice) => ({
          value: choice.value,
          label: intl.formatMessage(choice.label),
        }))}
        onValueChange={(value) => {
          const choice = STRATEGY_CHOICES.find((entry) => entry.value === value);
          if (choice) onChangeConfig({ ...config, rulesStrategy: choice.value });
        }}
      />
    </Box>
  );
}

function normalizeTaskStep(value: string): VisualTaskStep | null {
  const normalized = value.trim().toLowerCase();
  if (normalized === "post-edit" || normalized === "post_edit") return "edit";
  return TASK_STEPS.some((step) => step.value === normalized)
    ? (normalized as VisualTaskStep)
    : null;
}

function jobTypeLabel(intl: IntlShape, value: string) {
  const step = normalizeTaskStep(value);
  const entry = step ? TASK_STEPS.find((candidate) => candidate.value === step) : undefined;
  return entry ? intl.formatMessage(entry.message) : value.trim();
}

/**
 * One rule as a sentence: "When French and Post-edit, give to Alice and Bruno". Opened, it edits
 * only the conditions it uses, with buttons to add the others.
 */
function AssignmentRuleRow({
  rule,
  number,
  open,
  onOpenChange,
  members,
  peopleSource,
  canMoveUp,
  canMoveDown,
  onMoveUp,
  onMoveDown,
  onRemove,
  onChange,
}: {
  rule: VisualAssignmentRule;
  number: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  members: readonly StepMemberOption[];
  peopleSource: VisualAssigneeSource;
  canMoveUp: boolean;
  canMoveDown: boolean;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onRemove: () => void;
  onChange: (rule: VisualAssignmentRule) => void;
}) {
  const intl = useIntl();
  const idPrefix = `vw-assignment-rule-${rule.id}`;
  // Conditions added in this session show their editor while still empty.
  const [addedConditions, setAddedConditions] = useState<ReadonlySet<AssignmentCondition>>(
    () => new Set(),
  );
  const shownConditions = ASSIGNMENT_CONDITIONS.filter(
    (condition) => ruleUsesCondition(rule, condition.value) || addedConditions.has(condition.value),
  );
  const hiddenConditions = ASSIGNMENT_CONDITIONS.filter(
    (condition) => !shownConditions.includes(condition),
  );
  const nobody = rule.assigneeIds.length === 0;
  const readCount = (value: string) => {
    const count = Number.parseInt(value, 10);
    return Number.isFinite(count) && count >= 0 ? count : undefined;
  };
  const removeCondition = (condition: AssignmentCondition) => {
    setAddedConditions((current) => {
      const next = new Set(current);
      next.delete(condition);
      return next;
    });
    onChange(clearRuleCondition(rule, condition));
  };
  const peopleNames =
    peopleSource === "crowdin"
      ? rule.assigneeIds
      : rule.assigneeIds.map(
          (id) => members.find((member) => member.workosUserId === id)?.label ?? id,
        );

  return (
    <Box
      display="grid"
      spacing="1.5u"
      borderRadius="medium"
      border="standard"
      borderTone={nobody ? "critical" : "standard"}
      background="surface"
      padding="1.5u"
    >
      <Row spacing="1u" alignY="start" width="auto">
        <button
          type="button"
          className="-m-1 flex min-w-0 flex-1 flex-col gap-1.5 rounded-md p-1 text-left outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
          aria-expanded={open}
          aria-label={intl.formatMessage(messages.pickAssigneeEditRule, { number })}
          onClick={() => onOpenChange(!open)}
        >
          {rule.name.trim() ? (
            <Text tagName="span" size="xsmall" weight="medium" tone="subtle">
              {rule.name}
            </Text>
          ) : null}
          <span className="flex flex-wrap items-baseline gap-x-1.5 text-sm">
            <Text tagName="span" size="xsmall" tone="subtle">
              <FormattedMessage {...messages.pickAssigneeWhen} />
            </Text>
            <Text tagName="span" size="inherit">
              {describeRuleConditions(intl, rule)}
            </Text>
          </span>
          <span className="flex flex-wrap items-baseline gap-x-1.5 text-sm">
            <Text tagName="span" size="xsmall" tone="subtle">
              <FormattedMessage {...messages.pickAssigneeGiveTo} />
            </Text>
            {nobody ? (
              <Text tagName="span" tone="critical" size="inherit">
                <FormattedMessage {...messages.pickAssigneeNobodyYet} />
              </Text>
            ) : (
              <Text tagName="span" size="inherit">
                {intl.formatList(peopleNames)}
              </Text>
            )}
          </span>
        </button>
        <Box display="flex" flexSize="fixed" alignY="center">
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            disabled={!canMoveUp}
            aria-label={intl.formatMessage(messages.pickAssigneeMoveRuleUp, { number })}
            onClick={onMoveUp}
          >
            <CaretUpIcon className="size-4" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            disabled={!canMoveDown}
            aria-label={intl.formatMessage(messages.pickAssigneeMoveRuleDown, { number })}
            onClick={onMoveDown}
          >
            <CaretDownIcon className="size-4" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={intl.formatMessage(messages.pickAssigneeRemoveRule, { number })}
            onClick={onRemove}
          >
            <TrashIcon className="size-4" />
          </Button>
        </Box>
      </Row>

      {open ? (
        <Box display="grid" spacing="1.5u" border="top" paddingTop="1.5u">
          {shownConditions.map((condition) => (
            <Box key={condition.value} display="grid" spacing="1u">
              <Row spacing="1u" alignX="spaceBetween" alignY="center" width="auto">
                <Text tagName="span" size="small" weight="medium">
                  <FormattedMessage {...condition.label} />
                </Text>
                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  aria-label={intl.formatMessage(messages.pickAssigneeRemoveCondition, {
                    condition: intl.formatMessage(condition.label),
                  })}
                  onClick={() => removeCondition(condition.value)}
                >
                  <XIcon aria-hidden className="size-3.5" />
                </Button>
              </Row>
              {condition.value === "locales" ? (
                <RuleLocalesField
                  id={`${idPrefix}-locales`}
                  value={rule.locales}
                  onChange={(locales) => onChange({ ...rule, locales })}
                />
              ) : condition.value === "jobTypes" ? (
                <Row spacing="1u" wrap="wrap" constrainChildren={false} width="auto">
                  {TASK_STEPS.map((step) => {
                    const pressed = rule.jobTypes.includes(step.value);
                    return (
                      <Button
                        key={step.value}
                        type="button"
                        size="xs"
                        variant={pressed ? "secondary" : "outline"}
                        aria-pressed={pressed}
                        onClick={() =>
                          onChange({
                            ...rule,
                            jobTypes: pressed
                              ? rule.jobTypes.filter((value) => value !== step.value)
                              : TASK_STEPS.map((entry) => entry.value).filter(
                                  (value) => value === step.value || rule.jobTypes.includes(value),
                                ),
                          })
                        }
                      >
                        {pressed ? <CheckIcon aria-hidden data-icon="inline-start" /> : null}
                        <FormattedMessage {...step.message} />
                      </Button>
                    );
                  })}
                </Row>
              ) : condition.value === "size" ? (
                <Grid columns={2} spacing="1u">
                  <NumberField
                    id={`${idPrefix}-min-size`}
                    label={intl.formatMessage(messages.pickAssigneeRuleMinSize)}
                    value={rule.minSize}
                    onChange={(value) => onChange({ ...rule, minSize: readCount(value) })}
                  />
                  <NumberField
                    id={`${idPrefix}-max-size`}
                    label={intl.formatMessage(messages.pickAssigneeRuleMaxSize)}
                    value={rule.maxSize}
                    onChange={(value) => onChange({ ...rule, maxSize: readCount(value) })}
                  />
                </Grid>
              ) : (
                <NumberField
                  id={`${idPrefix}-due-within`}
                  label={intl.formatMessage(messages.pickAssigneeRuleDueWithin)}
                  description={intl.formatMessage(messages.pickAssigneeRuleDueWithinHint)}
                  value={rule.dueWithinHours}
                  onChange={(value) => onChange({ ...rule, dueWithinHours: readCount(value) })}
                />
              )}
            </Box>
          ))}
          {hiddenConditions.length > 0 ? (
            <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false} width="auto">
              <Text tagName="span" size="xsmall" tone="subtle">
                <FormattedMessage {...messages.pickAssigneeAddCondition} />
              </Text>
              {hiddenConditions.map((condition) => (
                <Button
                  key={condition.value}
                  type="button"
                  variant="outline"
                  size="xs"

                  onClick={() =>
                    setAddedConditions((current) => new Set(current).add(condition.value))
                  }
                >
                  <PlusIcon aria-hidden data-icon="inline-start" />
                  <FormattedMessage {...condition.label} />
                </Button>
              ))}
            </Row>
          ) : null}
          <AssigneePeopleField
            id={`${idPrefix}-people`}
            label={intl.formatMessage(messages.pickAssigneeGiveTo)}
            description={
              nobody ? intl.formatMessage(messages.pickAssigneeRulePeopleRequired) : undefined
            }
            source={peopleSource}
            members={members}
            value={rule.assigneeIds}
            onChange={(ids) => onChange({ ...rule, assigneeIds: ids })}
          />
          <TextField
            id={`${idPrefix}-name`}
            label={intl.formatMessage(messages.pickAssigneeRuleNameOptional)}
            value={rule.name}
            placeholder={intl.formatMessage(messages.pickAssigneeRuleNamePlaceholder)}
            onChange={(name) => onChange({ ...rule, name })}
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            selfAlign="end"
            onClick={() => onOpenChange(false)}
          >
            <FormattedMessage {...messages.pickAssigneeDoneEditing} />
          </Button>
        </Box>
      ) : null}
    </Box>
  );
}

/**
 * A rule's languages as chips. A typed code joins the list on Enter, a comma or leaving the box,
 * in its standard spelling; one that is not a language code is kept in the box with why.
 */
function RuleLocalesField({
  id,
  value,
  onChange,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const intl = useIntl();
  const [draft, setDraft] = useState("");
  const [invalid, setInvalid] = useState<string | null>(null);
  const locales = parseRuleLocales(value);
  const commit = () => {
    const entries = parseRuleLocales(draft);
    if (entries.length === 0) return;
    const next = [...locales];
    const rejected: string[] = [];
    for (const entry of entries) {
      const code = canonicalLocale(entry);
      if (!code) rejected.push(entry);
      else if (!next.includes(code)) next.push(code);
    }
    // Entries that are not language codes stay in the box, with why, so nothing typed is lost.
    setInvalid(rejected[0] ?? null);
    setDraft(rejected.join(", "));
    if (next.length !== locales.length) onChange(next.join(", "));
  };
  const errorId = `${id}-error`;

  return (
    <Box display="grid" spacing="1u">
      {locales.length > 0 ? (
        <List
          direction="row"
          spacing="1u"
          aria-label={intl.formatMessage(messages.pickAssigneeConditionLanguage)}
        >
          {locales.map((code) => (
            <Box
              tagName="li"
              key={code}
              display="inline-flex"
              alignY="center"
              spacing="0.5u"
              borderRadius="full"
              border="standard"
              background="muted"
              paddingX="1u"
              paddingY="0.25u"
              textSize="xsmall"
            >
              <Language locale={code} />
              <Button
                type="button"
                variant="quiet"
                size="icon-2xs"
                shape="pill"

                aria-label={intl.formatMessage(messages.pickAssigneeRemoveLocale, {
                  locale: localeName(intl, code),
                })}
                onClick={() => onChange(locales.filter((entry) => entry !== code).join(", "))}
              >
                <XIcon aria-hidden className="size-3" />
              </Button>
            </Box>
          ))}
        </List>
      ) : null}
      <Input
        id={id}
        value={draft}
        font="mono"
        spellCheck={false}
        aria-label={intl.formatMessage(messages.pickAssigneeAddLocale)}
        aria-invalid={invalid ? true : undefined}
        aria-describedby={invalid ? errorId : undefined}
        placeholder="fr, de-DE"
        onChange={(event) => {
          setInvalid(null);
          setDraft(event.target.value);
        }}
        onKeyDown={(event) => {
          if (isComposing(event)) return;
          if (event.key === "Enter" || event.key === ",") {
            event.preventDefault();
            commit();
          }
        }}
        onBlur={commit}
      />
      {invalid ? (
        <Text id={errorId} size="xsmall" tone="critical">
          <FormattedMessage {...messages.pickAssigneeLocaleInvalid} values={{ value: invalid }} />
        </Text>
      ) : (
        <Text size="small" tone="subtle">
          <FormattedMessage {...messages.pickAssigneeLocalesRegionHint} />
        </Text>
      )}
    </Box>
  );
}

/**
 * A whole-number setting kept between `min` and `max`. The typed text stays as typed while the
 * field has focus, so it can be cleared and retyped; a value in range is saved as it is typed,
 * and leaving the field puts it back in range.
 */
function BoundedCountField({
  id,
  label,
  description,
  value,
  min,
  max,
  onChange,
}: {
  id: string;
  label: string;
  description?: string;
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const clamp = (next: number) => Math.min(Math.max(next, min), max);
  return (
    <Box display="grid" spacing="1u">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        type="number"
        inputMode="numeric"
        min={min}
        max={max}
        value={draft ?? String(value)}
        onChange={(event) => {
          setDraft(event.target.value);
          const parsed = Number.parseInt(event.target.value, 10);
          if (Number.isFinite(parsed) && parsed >= min && parsed <= max && parsed !== value) {
            onChange(parsed);
          }
        }}
        onBlur={() => {
          const parsed = Number.parseInt(draft ?? "", 10);
          if (draft !== null && Number.isFinite(parsed) && clamp(parsed) !== value) {
            onChange(clamp(parsed));
          }
          setDraft(null);
        }}
      />
      {description ? (
        <Text size="xsmall" tone="subtle">
          {description}
        </Text>
      ) : null}
    </Box>
  );
}

function NumberField({
  id,
  label,
  value,
  onChange,
  description,
}: {
  id: string;
  label: string;
  value: number | undefined;
  onChange: (value: string) => void;
  description?: string;
}) {
  return (
    <Box display="grid" spacing="1u">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        type="number"
        inputMode="numeric"
        min={0}
        value={value ?? ""}
        onChange={(event) => onChange(event.target.value)}
      />
      {description ? (
        <Text size="xsmall" tone="subtle">
          {description}
        </Text>
      ) : null}
    </Box>
  );
}

function AssigneePeopleField({
  source,
  description,
  ...props
}: {
  id: string;
  label: string;
  description?: string;
  source: VisualAssigneeSource;
  members: readonly StepMemberOption[];
  value: readonly string[];
  onChange: (ids: string[]) => void;
}) {
  const intl = useIntl();
  if (source === "crowdin") {
    const crowdinHint = intl.formatMessage(messages.pickAssigneeCrowdinIds);
    return (
      <CrowdinUserIdsField
        id={props.id}
        label={props.label}
        description={description ? `${description} ${crowdinHint}` : crowdinHint}
        value={props.value}
        onChange={props.onChange}
      />
    );
  }
  return <MemberPickerField {...props} description={description} />;
}

function parseCrowdinUserIds(text: string): string[] {
  return [
    ...new Set(
      text
        .split(",")
        .map((entry) => entry.trim())
        .filter(Boolean),
    ),
  ];
}

function sameCrowdinUserIds(left: readonly string[], right: readonly string[]): boolean {
  return left.length === right.length && left.every((id, index) => id === right[index]);
}

/** Crowdin users by id; the draft keeps what is typed, such as a trailing comma, between edits. */
function CrowdinUserIdsField({
  id,
  label,
  description,
  value,
  onChange,
}: {
  id: string;
  label: string;
  description: string;
  value: readonly string[];
  onChange: (ids: string[]) => void;
}) {
  const [draft, setDraft] = useState(() => value.join(", "));
  if (!sameCrowdinUserIds(parseCrowdinUserIds(draft), value)) {
    setDraft(value.join(", "));
  }
  return (
    <TextField
      id={id}
      label={label}
      description={description}
      value={draft}
      placeholder="12, 14"
      onChange={(next) => {
        setDraft(next);
        onChange(parseCrowdinUserIds(next));
      }}
    />
  );
}

const TASK_AUDIENCE_ROLES = [
  "admin",
  "localization_manager",
  "developer",
  "reviewer",
  "translator",
] as const;

const taskAudienceRoleMessages = {
  admin: messages.createTaskRoleAdmin,
  localization_manager: messages.createTaskRoleLocalizationManager,
  developer: messages.createTaskRoleDeveloper,
  reviewer: messages.createTaskRoleReviewer,
  translator: messages.createTaskRoleTranslator,
} as const;

/** The value of a row's picker that turns the row into a template from an earlier step. */
const FROM_EARLIER_STEP = "__from_earlier_step__";

/**
 * Assign to on Assign task: people and teams, each picked or taken from an earlier step, and each
 * narrowed to some workspace roles.
 */
function TaskAudienceRowsField({
  rows,
  members,
  teams,
  onChange,
}: {
  rows: readonly VisualTaskAudienceRow[];
  members: readonly StepMemberOption[];
  teams: readonly { id: string; label: string }[];
  onChange: (rows: VisualTaskAudienceRow[]) => void;
}) {
  const intl = useIntl();
  // Rows typed as a template stay text fields even while the template is still empty.
  const [templateRowIds, setTemplateRowIds] = useState<ReadonlySet<string>>(
    () => new Set(rows.filter((row) => row.value.includes("{{")).map((row) => row.id)),
  );
  const update = (index: number, patch: Partial<VisualTaskAudienceRow>) =>
    onChange(rows.map((row, rowIndex) => (rowIndex === index ? { ...row, ...patch } : row)));

  return (
    <Box display="grid" spacing="1u">
      <Label>
        <FormattedMessage {...settingUpStepsMessages.createTaskAssignTo} />
      </Label>
      <Text size="small" tone="subtle">
        <FormattedMessage {...messages.createTaskAssignToHint} />
      </Text>
      {rows.map((row, index) => {
        const options =
          row.kind === "user"
            ? members.map((member) => ({ value: member.workosUserId, label: member.label }))
            : teams.map((team) => ({ value: team.id, label: team.label }));
        const asTemplate = templateRowIds.has(row.id);
        return (
          <Box
            key={row.id}
            display="grid"
            spacing="1u"
            borderRadius="standard"
            border="standard"
            padding="1u"
          >
            <Row spacing="1u" alignY="end" width="auto">
              <div className="w-28 shrink-0">
                <SelectField
                  id={`vw-create-task-row-kind-${row.id}`}
                  label={intl.formatMessage(messages.createTaskRowKind)}
                  value={row.kind}
                  items={[
                    { value: "user", label: intl.formatMessage(messages.createTaskRowPerson) },
                    { value: "team", label: intl.formatMessage(messages.createTaskRowTeam) },
                  ]}
                  onValueChange={(kind) => {
                    if (kind === "user" || kind === "team") update(index, { kind, value: "" });
                  }}
                />
              </div>
              <Column alignY="end">
                {asTemplate ? (
                  <TextField
                    id={`vw-create-task-row-value-${row.id}`}
                    label={intl.formatMessage(messages.createTaskRowFromStep)}
                    value={row.value}
                    onChange={(value) => update(index, { value })}
                    placeholder="{{ nodes.pick_assignee.assigneeId }}"
                  />
                ) : (
                  <SelectField
                    id={`vw-create-task-row-value-${row.id}`}
                    label={intl.formatMessage(
                      row.kind === "user"
                        ? messages.createTaskRowPerson
                        : messages.createTaskRowTeam,
                    )}
                    value={row.value}
                    items={[
                      ...options,
                      // Someone who has since left stays visible, so the list is not silently cut.
                      ...(row.value && !options.some((option) => option.value === row.value)
                        ? [{ value: row.value, label: row.value }]
                        : []),
                      {
                        value: FROM_EARLIER_STEP,
                        label: intl.formatMessage(messages.createTaskRowFromStep),
                      },
                    ]}
                    onValueChange={(value) => {
                      if (!value) return;
                      if (value === FROM_EARLIER_STEP) {
                        setTemplateRowIds((current) => new Set(current).add(row.id));
                        update(index, { value: "" });
                        return;
                      }
                      update(index, { value });
                    }}
                  />
                )}
              </Column>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={intl.formatMessage(messages.createTaskRemoveRow, {
                  index: index + 1,
                })}
                onClick={() => onChange(rows.filter((_, rowIndex) => rowIndex !== index))}
              >
                <TrashIcon className="size-4" />
              </Button>
            </Row>
            <MemberPickerField
              id={`vw-create-task-row-roles-${row.id}`}
              label={intl.formatMessage(messages.createTaskClaimRoles)}
              placeholder={intl.formatMessage(messages.createTaskClaimAnyRole)}
              emptyText={intl.formatMessage(messages.createTaskClaimAnyRole)}
              members={TASK_AUDIENCE_ROLES.map((role) => ({
                workosUserId: role,
                label: intl.formatMessage(taskAudienceRoleMessages[role]),
              }))}
              value={row.roles ?? []}
              onChange={(roles) => update(index, { roles: roles.length > 0 ? roles : undefined })}
            />
          </Box>
        );
      })}
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={rows.length >= 50}
        onClick={() => onChange([...rows, { id: crypto.randomUUID(), kind: "team", value: "" }])}
      >
        <PlusIcon className="size-4" />
        <FormattedMessage {...messages.createTaskAddRow} />
      </Button>
    </Box>
  );
}

/** Picks workspace members, keeping people who have since left so the list is not silently cut. */
function MemberPickerField({
  id,
  label,
  description,
  placeholder,
  emptyText,
  members,
  value,
  onChange,
}: {
  id: string;
  label: string;
  description?: string;
  /** Overrides "Search people", for a picker of other things (teams, roles). */
  placeholder?: string;
  emptyText?: string;
  members: readonly StepMemberOption[];
  value: readonly string[];
  onChange: (ids: string[]) => void;
}) {
  const intl = useIntl();
  const selected = value.map(
    (workosUserId) =>
      members.find((member) => member.workosUserId === workosUserId) ?? {
        workosUserId,
        label: workosUserId,
      },
  );

  return (
    <Box display="grid" spacing="1u">
      <Label htmlFor={id}>{label}</Label>
      <Combobox
        items={members}
        multiple
        value={selected}
        onValueChange={(next: StepMemberOption[]) =>
          onChange(next.map((member) => member.workosUserId))
        }
        itemToValue={(member) => member.workosUserId}
        itemToLabel={(member) => member.label}
      >
        <ComboboxChips id={id}>
          <ComboboxValue>
            {selected.map((member) => (
              <ComboboxChip key={member.workosUserId} value={member}>
                {member.label}
              </ComboboxChip>
            ))}
          </ComboboxValue>
          <ComboboxChipsInput
            aria-label={placeholder ?? intl.formatMessage(messages.pickAssigneeSearchPeople)}
            placeholder={
              selected.length === 0
                ? (placeholder ?? intl.formatMessage(messages.pickAssigneeSearchPeople))
                : undefined
            }
          />
        </ComboboxChips>
        <ComboboxContent>
          <ComboboxEmpty>
            {emptyText ?? intl.formatMessage(messages.pickAssigneeNoPeople)}
          </ComboboxEmpty>
          <ComboboxList>
            {(member: StepMemberOption) => (
              <ComboboxItem key={member.workosUserId} value={member}>
                {member.label}
              </ComboboxItem>
            )}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
      {description ? (
        <Text size="xsmall" tone="subtle">
          {description}
        </Text>
      ) : null}
    </Box>
  );
}

function ErrorBehaviorField({
  value,
  onChange,
}: {
  value: VisualNodeErrorBehavior;
  onChange: (value: VisualNodeErrorBehavior) => void;
}) {
  const intl = useIntl();
  return (
    <SelectField
      id="vw-error-behavior"
      label={intl.formatMessage(settingUpStepsMessages.onErrorLabel)}
      value={value}
      items={ERROR_BEHAVIORS.map((behavior) => ({
        value: behavior,
        label: intl.formatMessage(errorBehaviorMessage(behavior)),
      }))}
      onValueChange={(nextValue) => {
        if (!nextValue || !isErrorBehavior(nextValue)) {
          return;
        }
        onChange(nextValue);
      }}
    />
  );
}

function ContentSyncConfigFields({
  config,
  resources,
  onChangeConfig,
}: {
  config: Extract<VisualNodeConfig, { kind: "action.content_sync" }>;
  resources: StepResources;
  onChangeConfig: (config: VisualNodeConfig) => void;
}) {
  const intl = useIntl();
  const resourceOptions = resources.resourceOptionsFor(config.provider);
  const selectedResource = resourceOptions.find((option) => option.id === config.connectionId);

  useEffect(() => {
    const firstResource = resourceOptions[0];
    if (!firstResource) {
      return;
    }

    const hasResource = config.connectionId.trim() && config.resourceKey.trim();
    if (hasResource) {
      if (config.projectFolder.trim()) {
        return;
      }
      onChangeConfig({
        ...config,
        projectFolder: defaultContentSyncProjectFolder({
          provider: config.provider,
          resourceKey: config.resourceKey.trim(),
        }),
      });
      return;
    }

    onChangeConfig({
      ...config,
      connectionId: firstResource.id,
      resourceKey: firstResource.resourceKey,
      projectFolder:
        config.projectFolder.trim() ||
        defaultContentSyncProjectFolder({
          provider: config.provider,
          resourceKey: firstResource.resourceKey,
        }),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the resource fields change, not the rest of `config`
  }, [
    config.connectionId,
    config.projectFolder,
    config.provider,
    config.resourceKey,
    onChangeConfig,
    resourceOptions,
  ]);

  function applyResource(next: {
    provider: WorkflowSyncProvider;
    connectionId: string;
    resourceKey: string;
  }) {
    onChangeConfig({
      ...config,
      provider: next.provider,
      connectionId: next.connectionId,
      resourceKey: next.resourceKey,
      projectFolder:
        config.projectFolder ||
        defaultContentSyncProjectFolder({
          provider: next.provider,
          resourceKey: next.resourceKey,
        }),
    });
  }

  return (
    <>
      <SelectField
        id="vw-content-sync-project"
        label={intl.formatMessage(settingUpStepsMessages.contentSyncProject)}
        value={config.projectId}
        placeholder={intl.formatMessage(messages.selectProject)}
        items={resources.projects.map((project) => ({
          value: project.id,
          label: project.name,
        }))}
        onValueChange={(value) => {
          if (!value) {
            return;
          }
          onChangeConfig({ ...config, projectId: value });
        }}
      />
      <SelectField
        id="vw-content-sync-provider"
        label={intl.formatMessage(settingUpStepsMessages.contentSyncProvider)}
        value={config.provider}
        placeholder={intl.formatMessage(messages.selectProvider)}
        items={CONTENT_SYNC_PROVIDERS.map((provider) => ({
          value: provider,
          label: intl.formatMessage(contentSyncProviderMessage(provider)),
        }))}
        onValueChange={(value) => {
          if (!value || !isContentSyncProvider(value)) {
            return;
          }
          applyResource({
            provider: value,
            connectionId: "",
            resourceKey: "",
          });
        }}
      />
      <SelectField
        id="vw-content-sync-resource"
        label={intl.formatMessage(settingUpStepsMessages.contentSyncResource)}
        value={selectedResource?.id ?? ""}
        placeholder={intl.formatMessage(messages.selectResource)}
        description={
          config.provider === "gitlab" && !resources.gitlabConnected
            ? intl.formatMessage(messages.contentSyncGitLabNotConnected)
            : config.provider === "bitbucket" && !resources.bitbucketConnected
              ? intl.formatMessage(messages.contentSyncBitbucketNotConnected)
              : undefined
        }
        items={resourceOptions.map((option) => ({
          value: option.id,
          label: option.label,
        }))}
        onValueChange={(value) => {
          const option = resourceOptions.find((entry) => entry.id === value);
          if (!option) {
            return;
          }
          applyResource({
            provider: config.provider,
            connectionId: option.id,
            resourceKey: option.resourceKey,
          });
        }}
      />
      {contentSyncNeedsProviderFolder(config.provider) ? (
        <TextField
          id="vw-content-sync-provider-folder"
          label={intl.formatMessage(settingUpStepsMessages.contentSyncProviderFolder)}
          value={config.providerFolder}
          onChange={(value) => onChangeConfig({ ...config, providerFolder: value })}
        />
      ) : null}
      <TextField
        id="vw-content-sync-project-folder"
        label={intl.formatMessage(settingUpStepsMessages.contentSyncProjectFolder)}
        value={config.projectFolder}
        onChange={(value) => onChangeConfig({ ...config, projectFolder: value })}
      />
      {contentSyncNeedsPathTemplate(config.provider) ? (
        <>
          <TextField
            id="vw-content-sync-branch"
            label={intl.formatMessage(settingUpStepsMessages.contentSyncBranch)}
            value={config.branch ?? ""}
            placeholder={intl.formatMessage(messages.contentSyncBranchPlaceholder)}
            onChange={(value) => onChangeConfig({ ...config, branch: value })}
          />
          <TextField
            id="vw-content-sync-path-template"
            label={intl.formatMessage(settingUpStepsMessages.contentSyncPathTemplate)}
            value={config.pathTemplate ?? ""}
            placeholder={intl.formatMessage(messages.contentSyncPathTemplatePlaceholder, {
              example: "{{locale}}.json",
            })}
            description={intl.formatMessage(messages.contentSyncPathTemplateHelp, {
              placeholder: "{{locale}}",
            })}
            onChange={(value) => onChangeConfig({ ...config, pathTemplate: value })}
          />
        </>
      ) : null}
    </>
  );
}

function WebhookTriggerFields({
  config,
  webhookUrl,
  onChangeConfig,
}: {
  config: Extract<VisualNodeConfig, { kind: "trigger.webhook" }>;
  webhookUrl: WebhookUrl;
  onChangeConfig: (config: VisualNodeConfig) => void;
}) {
  const intl = useIntl();
  const url = webhookUrl.status === "ready" ? webhookUrl.url : undefined;

  return (
    <Box display="grid" spacing="1u">
      <Label htmlFor="vw-webhook-url">{intl.formatMessage(messages.webhookUrl)}</Label>
      {webhookUrl.status === "unsaved" ? (
        <Text size="xsmall" tone="subtle">
          <FormattedMessage {...messages.webhookUrlUnsaved} />
        </Text>
      ) : webhookUrl.status === "failed" ? (
        <Text size="xsmall" tone="critical">
          <FormattedMessage {...messages.webhookUrlLoadFailed} />
        </Text>
      ) : (
        <>
          <Row spacing="1u" alignY="center" width="auto">
            <Input
              id="vw-webhook-url"
              readOnly
              value={url ?? ""}
              font="mono"
              onFocus={(event) => event.currentTarget.select()}
            />
            <CopyButton
              value={url ?? ""}
              label={intl.formatMessage(messages.webhookCopy)}
              variant="outline"
              disabled={!url}
            />
          </Row>
          <Text size="small" tone="subtle">
            <FormattedMessage {...messages.webhookUrlHint} />
          </Text>
          <Text size="small" tone="subtle">
            <FormattedMessage {...messages.webhookIdempotencyHint} />
          </Text>
          <Row spacing="1u" alignY="center" width="auto">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onChangeConfig({ ...config, tokenVersion: config.tokenVersion + 1 })}
            >
              <ArrowsClockwiseIcon />
              <FormattedMessage {...messages.webhookRotate} />
            </Button>
          </Row>
          <Text size="small" tone="subtle">
            <FormattedMessage {...messages.webhookRotateHint} />
          </Text>
        </>
      )}
    </Box>
  );
}

const PICK_PROJECT_VALUE = "__pick_project__";
const PROJECT_FIELD_ID = "vw-localization-project";

/**
 * A step's project. One picked from the list shows by its name. Edited as text, to read the
 * project from an earlier step or to type an ID, or fed by a wire, it is drawn like the step's
 * other settings, with the list under it to go back to a picked project.
 */
function ProjectIdField({
  projects,
  loading = false,
  value,
  onChange,
  port,
  invalid,
}: {
  projects: readonly StepProjectOption[];
  /** The list has not arrived yet, so a stored ID cannot be given its name. */
  loading?: boolean;
  value: string;
  onChange: (value: string) => void;
  port?: BoundPort;
  invalid?: boolean;
}) {
  const intl = useIntl();
  // Set by Edit as text and by typing, so that emptying the text does not swap the editor for
  // the list in the middle of an edit. Picking a project clears it.
  const [asText, setAsText] = useState(false);
  // Going between the list and the text removes the control in use, so focus follows to the one
  // that takes its place: the text takes it as it appears, the list is given it here.
  const focusList = useRef(false);
  useEffect(() => {
    if (focusList.current) {
      focusList.current = false;
      document.getElementById(PROJECT_FIELD_ID)?.focus();
    }
  });
  const trimmed = value.trim();
  const project = projects.find((entry) => entry.id === trimmed);
  const label = intl.formatMessage(settingUpStepsMessages.localizationProjectId);
  const pickLabel = intl.formatMessage(messages.localizationPickProject);
  // While the list loads, a stored ID waits for its name instead of showing first.
  const listed = loading
    ? !trimmed.includes("{{")
    : projects.length > 0 && (trimmed === "" || project !== undefined);

  if (listed && !asText && !port?.source) {
    return (
      <Box display="grid" spacing="1u" data-slot="project-field">
        <Row spacing="1u" alignY="center" width="auto">
          {port ? <PortMark type={port.type} filled={false} /> : null}
          <Label htmlFor={PROJECT_FIELD_ID}>{label}</Label>
          {port ? (
            <Text tagName="span" size="xsmall" tone="subtle">
              {port.type}
            </Text>
          ) : null}
        </Row>
        <Row spacing="0.5u" alignY="center" width="auto">
          <Select
            value={project?.id ?? null}
            items={projects.map((entry) => ({ value: entry.id, label: entry.name }))}
            disabled={loading}
            onValueChange={(next) => {
              if (next) {
                onChange(next);
              }
            }}
          >
            <SelectTrigger id={PROJECT_FIELD_ID} width="fill" aria-invalid={invalid || undefined}>
              {/* No project passes no text, so the placeholder shows. */}
              <SelectValue placeholder={loading ? undefined : pickLabel}>
                {project?.name}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              {projects.map((entry) => (
                <SelectItem key={entry.id} value={entry.id} label={entry.name}>
                  {entry.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button type="button" variant="ghost" size="xs" onClick={() => setAsText(true)}>
            <FormattedMessage {...messages.editBindingAsText} />
          </Button>
        </Row>
      </Box>
    );
  }

  return (
    <Box display="grid" spacing="1u">
      <TextField
        id={PROJECT_FIELD_ID}
        label={label}
        description={
          project
            ? intl.formatMessage(messages.localizationProjectName, { name: project.name })
            : undefined
        }
        value={value}
        port={port}
        invalid={invalid}
        // Only Edit as text shows the text with this set: typing sets it on text already shown.
        autoFocus={asText}
        onChange={(next) => {
          setAsText(true);
          onChange(next);
        }}
        placeholder="{{ trigger.projectId }}"
      />
      {projects.length > 0 && !port?.source ? (
        <Select
          value={PICK_PROJECT_VALUE}
          items={[
            {
              value: PICK_PROJECT_VALUE,
              label: pickLabel,
            },
            ...projects.map((entry) => ({ value: entry.id, label: entry.name })),
          ]}
          onValueChange={(next) => {
            if (next && next !== PICK_PROJECT_VALUE) {
              focusList.current = true;
              setAsText(false);
              onChange(next);
            }
          }}
        >
          <SelectTrigger size="sm" width="full" aria-label={pickLabel}>
            <SelectValue>{pickLabel}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            {projects.map((entry) => (
              <SelectItem key={entry.id} value={entry.id} label={entry.name}>
                {entry.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      ) : null}
    </Box>
  );
}

const WORKSPACE_DEFAULT_MODEL_VALUE = "workspace-default";

function translationModelValue(model: VisualTranslationModel) {
  return `${model.provider}:${model.id}`;
}

/**
 * Which model AI translate runs with: the workspace default, or a model of a provider the workspace
 * has a key for, or a machine translation engine. A chosen model whose key was removed stays shown,
 * with what to do about it.
 */
function TranslationModelField({
  value,
  modelKeys,
  defaultModelKey,
  engines,
  enginesKnown,
  defaultChoice,
  known,
  onChange,
}: {
  value: VisualTranslationModel | undefined;
  modelKeys: readonly StepModelKeyOption[];
  defaultModelKey: StepModelKeyOption | null;
  /** The machine translation engines the workspace can choose. */
  engines: readonly MachineTranslationChoice[];
  /** False while the engines are loading or unknown. */
  enginesKnown: boolean;
  /** The workspace's translation default; null when unknown. */
  defaultChoice: ModelChoice | null;
  /** False while loading, or when this person cannot see the workspace's keys. */
  known: boolean;
  onChange: (model: VisualTranslationModel | undefined) => void;
}) {
  const intl = useIntl();
  const modelLabel = (model: VisualTranslationModel) =>
    isMachineTranslationChoice(model)
      ? intl.formatMessage(messages.translationModelEngine, {
          engine: formatModelName(model.id),
        })
      : intl.formatMessage(messages.translationModelOption, {
          model: formatModelName(model.id),
          provider: choiceProviderLabel(model.provider),
        });
  const choosableModels: VisualTranslationModel[] = [
    ...engines,
    ...modelKeys.flatMap((key) =>
      (llmProviderContentEditoralog[key.provider]?.models ?? []).map((id) => ({
        provider: key.provider,
        id,
      })),
    ),
  ];
  const defaultEngine =
    defaultChoice && isMachineTranslationChoice(defaultChoice) ? defaultChoice : null;
  const current = value ?? defaultEngine;
  const engine = current && isMachineTranslationChoice(current) ? current : null;
  const keyMissing =
    value !== undefined &&
    (isMachineTranslationChoice(value)
      ? value.source === "byok" &&
        enginesKnown &&
        !engines.some((item) => item.provider === value.provider)
      : known && !modelKeys.some((key) => key.provider === value.provider));
  const items = [
    {
      value: WORKSPACE_DEFAULT_MODEL_VALUE,
      label: defaultEngine
        ? intl.formatMessage(messages.translationModelWorkspaceDefault, {
            model: formatModelName(defaultEngine.id),
          })
        : !known
          ? intl.formatMessage(messages.translationModelWorkspaceDefaultUnknown)
          : intl.formatMessage(messages.translationModelWorkspaceDefault, {
              model: defaultModelKey
                ? formatModelName(defaultModelKey.defaultModel)
                : intl.formatMessage(messages.translationModelHyperlocalise),
            }),
    },
    ...choosableModels.map((model) => ({
      value: translationModelValue(model),
      label: modelLabel(model),
    })),
    // A chosen model stays listed when its key is gone or unknown here, so the box still names it.
    ...(value &&
    !choosableModels.some((model) => translationModelValue(model) === translationModelValue(value))
      ? [{ value: translationModelValue(value), label: modelLabel(value) }]
      : []),
  ];

  return (
    <Box display="grid" spacing="1u">
      <SelectField
        id="vw-machine-translate-model"
        label={intl.formatMessage(settingUpStepsMessages.translationModel)}
        value={value ? translationModelValue(value) : WORKSPACE_DEFAULT_MODEL_VALUE}
        items={items}
        invalid={keyMissing}
        description={
          keyMissing
            ? undefined
            : engine
              ? engineNote(intl.formatMessage, [engine])
              : intl.formatMessage(
                  !known || modelKeys.length > 0
                    ? messages.translationModelHint
                    : messages.translationModelNoKeysHint,
                )
        }
        onValueChange={(next) => {
          if (!next || next === WORKSPACE_DEFAULT_MODEL_VALUE) {
            onChange(undefined);
            return;
          }
          const model = choosableModels.find((entry) => translationModelValue(entry) === next);
          if (model) onChange(model);
        }}
      />
      {keyMissing ? (
        <Text size="xsmall" tone="critical">
          <FormattedMessage
            {...messages.translationModelKeyMissing}
            values={{ provider: choiceProviderLabel(value.provider) }}
          />
        </Text>
      ) : null}
    </Box>
  );
}

function SelectField({
  id,
  label,
  value,
  items,
  onValueChange,
  placeholder,
  description,
  invalid = false,
}: {
  id: string;
  label: string;
  value: string;
  items: { value: string; label: string }[];
  onValueChange: (value: string | null) => void;
  placeholder?: string;
  description?: string;
  invalid?: boolean;
}) {
  const selected = items.find((item) => item.value === value);
  return (
    <Box display="grid" spacing="1u">
      <Label htmlFor={id}>{label}</Label>
      <Select value={value || null} items={items} onValueChange={onValueChange}>
        <SelectTrigger id={id} width="full" aria-invalid={invalid || undefined}>
          {/* An empty value passes no text, so the placeholder shows. */}
          <SelectValue placeholder={placeholder}>
            {selected?.label ?? (value || undefined)}
          </SelectValue>
        </SelectTrigger>
        <SelectContent>
          {items.map((item) => (
            <SelectItem key={item.value} value={item.value} label={item.label}>
              {item.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {description ? (
        <Text size="xsmall" tone="subtle">
          {description}
        </Text>
      ) : null}
    </Box>
  );
}

function ContractFieldList({
  label,
  fields,
}: {
  label: string;
  fields: readonly VisualSubworkflowField[];
}) {
  return (
    <Box display="grid" spacing="1u">
      <Label>{label}</Label>
      {fields.length === 0 ? (
        <Text size="xsmall" tone="subtle">
          <FormattedMessage {...messages.contractNoFields} />
        </Text>
      ) : (
        <Box borderRadius="standard" border="standard" padding="1u">
          <List spacing="0.5u" size="xsmall">
            {fields.map((field) => (
              <Row
                tagName="li"
                key={field.id ?? field.name}
                spacing="1u"
                alignX="spaceBetween"
                alignY="center"
                width="auto"
              >
                <Text tagName="span" lineClamp={1} font="mono" size="inherit">
                  {field.name}
                </Text>
                <Text tagName="span" tone="subtle" size="inherit">
                  <FormattedMessage
                    {...(field.required === false
                      ? messages.contractFieldOptional
                      : messages.contractFieldRequired)}
                    values={{ type: field.type }}
                  />
                </Text>
              </Row>
            ))}
          </List>
        </Box>
      )}
    </Box>
  );
}

function TextField({
  id,
  label,
  value,
  onChange,
  placeholder,
  disabled = false,
  description,
  invalid = false,
  autoFocus = false,
  port,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  description?: string;
  invalid?: boolean;
  /** The text takes focus when it first appears. */
  autoFocus?: boolean;
  /** Set for a setting that a wire or an earlier step's field can feed. */
  port?: BoundPort;
}) {
  if (port) {
    return (
      <WorkflowBoundField
        id={id}
        label={label}
        value={value}
        onChange={onChange}
        placeholder={placeholder}
        invalid={invalid}
        description={description}
        autoFocus={autoFocus}
        port={port}
      />
    );
  }
  return (
    <Box display="grid" spacing="1u">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        value={value}
        disabled={disabled}
        autoFocus={autoFocus}
        aria-invalid={invalid || undefined}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
      />
      {description ? (
        <Text size="xsmall" tone="subtle">
          {description}
        </Text>
      ) : null}
    </Box>
  );
}

function TextAreaField({
  id,
  label,
  value,
  onChange,
  placeholder,
  disabled = false,
  description,
  invalid = false,
  port,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  description?: string;
  invalid?: boolean;
  /** Set for a setting that a wire or an earlier step's field can feed. */
  port?: BoundPort;
}) {
  if (port) {
    return (
      <WorkflowBoundField
        id={id}
        label={label}
        value={value}
        onChange={onChange}
        placeholder={placeholder}
        invalid={invalid}
        description={description}
        multiline
        port={port}
      />
    );
  }
  return (
    <Box display="grid" spacing="1u">
      <Label htmlFor={id}>{label}</Label>
      <Textarea
        id={id}
        value={value}
        disabled={disabled}
        aria-invalid={invalid || undefined}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
      />
      {description ? (
        <Text size="xsmall" tone="subtle">
          {description}
        </Text>
      ) : null}
    </Box>
  );
}

const ISSUE_PRIORITY_LABELS: Record<VisualIssuePriority, MessageDescriptor> = {
  urgent: messages.issuePriorityUrgent,
  high: messages.issuePriorityHigh,
  medium: messages.issuePriorityMedium,
  low: messages.issuePriorityLow,
};
const JOB_CHANGE_EVENT_LABELS: Record<JobChangeEventType, MessageDescriptor> = {
  "job.created": messages.jobChangedEventCreated,
  "job.status_changed": messages.jobChangedEventStatusChanged,
  "job.assignee_changed": messages.jobChangedEventAssigneeChanged,
  "job.due_date_changed": messages.jobChangedEventDueDateChanged,
  "job.urgency_changed": messages.jobChangedEventUrgencyChanged,
  "job.details_changed": messages.jobChangedEventDetailsChanged,
};
const JOB_KIND_LABELS: Record<VisualJobChangedJobKind, MessageDescriptor> = {
  translation: messages.jobKindTranslation,
  research: messages.jobKindResearch,
  review: messages.jobKindReview,
  post_edit: messages.jobKindPostEdit,
  proofread: messages.jobKindProofread,
  sync: messages.jobKindSync,
  asset_management: messages.jobKindAssetManagement,
};
const JOB_STATUS_LABELS: Record<JobStatus, MessageDescriptor> = {
  queued: messages.jobStatusQueued,
  running: messages.jobStatusRunning,
  succeeded: messages.jobStatusSucceeded,
  failed: messages.jobStatusFailed,
  waiting_for_review: messages.jobStatusWaitingForReview,
  cancelled: messages.jobStatusCancelled,
};

function toggleFilterValue<T>(values: readonly T[] | undefined, value: T, checked: boolean) {
  const current = values ?? [];
  const next = checked
    ? [...new Set([...current, value])]
    : current.filter((entry) => entry !== value);
  return next.length > 0 ? next : undefined;
}

function JobChangedFilterGroup<T extends string>(props: {
  idPrefix: string;
  label: MessageDescriptor;
  options: readonly T[];
  labels: Record<T, MessageDescriptor>;
  values: readonly T[] | undefined;
  onChange: (values: T[] | undefined) => void;
}) {
  const intl = useIntl();
  return (
    <Box display="grid" spacing="1u">
      <Label>
        <FormattedMessage {...props.label} />
      </Label>
      {props.options.map((option) => (
        <CheckboxField
          key={option}
          id={`${props.idPrefix}-${option}`}
          label={intl.formatMessage(props.labels[option])}
          checked={props.values?.includes(option) ?? false}
          onCheckedChange={(checked) =>
            props.onChange(toggleFilterValue(props.values, option, checked))
          }
        />
      ))}
    </Box>
  );
}

function JobChangedTriggerFields({
  config,
  projects,
  onChangeConfig,
  projectInvalid,
}: {
  config: VisualWorkflowJobChangedTriggerConfig;
  projects: { id: string; name: string }[];
  onChangeConfig: (config: VisualNodeConfig) => void;
  projectInvalid: boolean;
}) {
  const intl = useIntl();
  return (
    <>
      <SelectField
        id="vw-job-changed-project"
        label={intl.formatMessage(settingUpStepsMessages.jobChangedProject)}
        value={config.projectId ?? ANY_PROJECT_VALUE}
        invalid={projectInvalid}
        items={[
          { value: ANY_PROJECT_VALUE, label: intl.formatMessage(messages.anyProject) },
          ...projects.map((project) => ({ value: project.id, label: project.name })),
        ]}
        onValueChange={(value) => {
          if (!value) {
            return;
          }
          onChangeConfig({
            ...config,
            projectId: value === ANY_PROJECT_VALUE ? undefined : value,
          });
        }}
      />
      <JobChangedFilterGroup
        idPrefix="vw-job-changed-event"
        label={settingUpStepsMessages.jobChangedEventTypes}
        options={JOB_CHANGE_EVENT_TYPES}
        labels={JOB_CHANGE_EVENT_LABELS}
        values={config.eventTypes}
        onChange={(eventTypes) => onChangeConfig({ ...config, eventTypes })}
      />
      <JobChangedFilterGroup
        idPrefix="vw-job-changed-kind"
        label={settingUpStepsMessages.jobChangedJobKinds}
        options={JOB_CHANGED_JOB_KINDS}
        labels={JOB_KIND_LABELS}
        values={config.jobKinds}
        onChange={(jobKinds) => onChangeConfig({ ...config, jobKinds })}
      />
      <JobChangedFilterGroup
        idPrefix="vw-job-changed-status"
        label={settingUpStepsMessages.jobChangedToStatuses}
        options={JOB_STATUSES}
        labels={JOB_STATUS_LABELS}
        values={config.toStatuses}
        onChange={(toStatuses) => onChangeConfig({ ...config, toStatuses })}
      />
      <TypographyP size="small" tone="subtle">
        <FormattedMessage {...messages.jobChangedFiltersHint} />
      </TypographyP>
    </>
  );
}

function CheckboxField({
  id,
  label,
  checked,
  onCheckedChange,
}: {
  id: string;
  label: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
}) {
  return (
    <Row spacing="1u" alignY="center" width="auto">
      <Checkbox
        id={id}
        checked={checked}
        onCheckedChange={(value) => onCheckedChange(value === true)}
      />
      <Label htmlFor={id}>{label}</Label>
    </Row>
  );
}

function isHttpMethod(value: string): value is HttpMethod {
  return HTTP_METHODS.includes(value as HttpMethod);
}

const WORKFLOW_VALUE_TYPES: readonly WorkflowValueType[] = [
  "string",
  "number",
  "boolean",
  "object",
  "array",
  "unknown",
];
const ARRAY_TRANSFORM_OPERATIONS: readonly VisualArrayTransformOperation[] = [
  "filter",
  "map",
  "reduce",
  "find",
];

const COMPARISON_OPERATORS: readonly VisualComparisonOperator[] = [
  "equal",
  "not_equal",
  "greater_than",
  "greater_than_or_equal",
  "less_than",
  "less_than_or_equal",
  "contains",
  "starts_with",
  "ends_with",
  "and",
  "or",
  "not",
];

const COMPARISON_OPERATOR_MESSAGES: Record<VisualComparisonOperator, MessageDescriptor> = {
  equal: messages.compareEqual,
  not_equal: messages.compareNotEqual,
  greater_than: messages.compareGreaterThan,
  greater_than_or_equal: messages.compareGreaterThanOrEqual,
  less_than: messages.compareLessThan,
  less_than_or_equal: messages.compareLessThanOrEqual,
  contains: messages.compareContains,
  starts_with: messages.compareStartsWith,
  ends_with: messages.compareEndsWith,
  and: messages.compareAnd,
  or: messages.compareOr,
  not: messages.compareNot,
};

const COMPARISON_SENSITIVITIES = ["base", "accent", "case", "variant"] as const;

function isComparisonOperator(value: string | null): value is VisualComparisonOperator {
  return COMPARISON_OPERATORS.includes(value as VisualComparisonOperator);
}

function isComparisonSensitivity(
  value: string | null,
): value is (typeof COMPARISON_SENSITIVITIES)[number] {
  return COMPARISON_SENSITIVITIES.includes(value as (typeof COMPARISON_SENSITIVITIES)[number]);
}

function comparisonOperandsForOperator(
  operands: readonly VisualComparisonOperand[],
  operator: VisualComparisonOperator,
): VisualComparisonOperand[] {
  const count = operator === "not" ? 1 : 2;
  const booleanOperator = ["and", "or", "not"].includes(operator);
  const next = operands.slice(0, operator === "and" || operator === "or" ? operands.length : count);
  while (next.length < count) {
    next.push({
      id: createComparisonOperandId(),
      name: booleanOperator ? `Condition ${next.length + 1}` : next.length === 0 ? "Left" : "Right",
      type: booleanOperator ? "boolean" : "unknown",
    });
  }
  return next.map((operand, index) => ({
    ...operand,
    name:
      operand.name || (booleanOperator ? `Condition ${index + 1}` : index === 0 ? "Left" : "Right"),
    ...(booleanOperator ? { type: "boolean" as const } : {}),
  }));
}

function isWorkflowValueType(value: string | null): value is WorkflowValueType {
  return WORKFLOW_VALUE_TYPES.includes(value as WorkflowValueType);
}

function isArrayTransformOperation(value: string | null): value is VisualArrayTransformOperation {
  return ARRAY_TRANSFORM_OPERATIONS.includes(value as VisualArrayTransformOperation);
}

function defaultValueForWorkflowType(type: WorkflowValueType): unknown {
  switch (type) {
    case "string":
      return "";
    case "number":
      return 0;
    case "boolean":
      return false;
    case "object":
      return {};
    case "array":
      return [];
    case "unknown":
      return null;
  }
}

function formatSelectPath(path: readonly (string | number)[]): string {
  return path
    .map((segment, index) =>
      typeof segment === "number" ? `[${segment}]` : `${index === 0 ? "" : "."}${segment}`,
    )
    .join("");
}

function parseSelectPath(value: string): (string | number)[] | null {
  const path: (string | number)[] = [];
  const matcher = /(?:^|\.)([^.[\]]+)|\[(\d+)\]/g;
  let consumed = 0;
  for (const match of value.matchAll(matcher)) {
    if (match.index !== consumed) return null;
    if (match[1] !== undefined) path.push(match[1]);
    else if (match[2] !== undefined) path.push(Number(match[2]));
    consumed = match.index + match[0].length;
  }
  return consumed === value.length ? path : null;
}

function SelectPathField({
  label,
  description,
  path,
  invalid,
  port,
  onChange,
}: {
  label: string;
  description: string;
  path: readonly (string | number)[];
  invalid?: boolean;
  port?: BoundPort;
  onChange: (path: (string | number)[]) => void;
}) {
  const formatted = formatSelectPath(path);
  // Partial text such as `customer.` or `items[` cannot be stored as a path yet, so the
  // draft is kept until it parses. It is dropped when the stored path changes elsewhere.
  const [draft, setDraft] = useState<{ text: string; basePath: string } | null>(null);
  const display = draft && draft.basePath === formatted ? draft.text : formatted;
  const draftInvalid = parseSelectPath(display) === null;

  return (
    <TextField
      id="vw-select-path"
      label={label}
      value={display}
      description={description}
      port={port}
      invalid={invalid || draftInvalid}
      onChange={(text) => {
        const parsed = parseSelectPath(text);
        if (parsed === null) {
          setDraft({ text, basePath: formatted });
          return;
        }
        setDraft({ text, basePath: formatSelectPath(parsed) });
        onChange(parsed);
      }}
    />
  );
}

function defaultValueForType(type: WorkflowValueType): unknown {
  if (type === "number") return 0;
  if (type === "boolean") return false;
  if (type === "object") return {};
  if (type === "array") return [];
  return "";
}

function formatObjectDefault(value: unknown, type: WorkflowValueType): string {
  if (type === "string") return typeof value === "string" ? value : "";
  if (type === "number" || type === "boolean") return String(value);
  try {
    return JSON.stringify(value);
  } catch {
    return "";
  }
}

function parseObjectDefault(value: string, type: WorkflowValueType): unknown {
  if (type === "string") return value;
  if (type === "number") return Number(value);
  if (type === "boolean") return value === "true";
  return JSON.parse(value);
}

function usesJsonObjectDefault(type: WorkflowValueType): boolean {
  return type === "object" || type === "array";
}

function tryParseJson(value: string): { ok: true; value: unknown } | { ok: false } {
  try {
    return { ok: true, value: JSON.parse(value) };
  } catch {
    return { ok: false };
  }
}

function ObjectDefaultInput({
  ariaLabel,
  value,
  type,
  disabled,
  invalid,
  onChange,
}: {
  ariaLabel: string;
  value: unknown;
  type: WorkflowValueType;
  disabled?: boolean;
  invalid?: boolean;
  onChange: (value: unknown) => void;
}) {
  const formatted = formatObjectDefault(value, type);
  const [draft, setDraft] = useState<string | null>(null);
  const display = draft ?? formatted;
  const jsonDraftInvalid = usesJsonObjectDefault(type) && draft !== null && !tryParseJson(draft).ok;

  return (
    <Input
      aria-label={ariaLabel}
      value={display}
      disabled={disabled}
      aria-invalid={invalid || jsonDraftInvalid || undefined}
      onChange={(event) => {
        const next = event.target.value;
        if (!usesJsonObjectDefault(type)) {
          setDraft(null);
          onChange(parseObjectDefault(next, type));
          return;
        }

        setDraft(next);
        const parsed = tryParseJson(next);
        if (parsed.ok) {
          onChange(parsed.value);
        }
      }}
      onBlur={() => {
        if (!usesJsonObjectDefault(type)) {
          return;
        }

        const parsed = tryParseJson(draft ?? formatted);
        if (parsed.ok) {
          onChange(parsed.value);
          setDraft(null);
        }
      }}
    />
  );
}

function JsonBoundField({
  id,
  label,
  value,
  onChange,
  port,
  invalid = false,
  description,
  requireObject = false,
  allowOmit = false,
}: {
  id: string;
  label: string;
  value: unknown;
  onChange: (value: unknown) => void;
  port: BoundPort;
  invalid?: boolean;
  description?: string;
  requireObject?: boolean;
  allowOmit?: boolean;
}) {
  const formatted =
    allowOmit && value === undefined ? "" : (JSON.stringify(value, null, 2) ?? "null");
  const [draft, setDraft] = useState<{ text: string; base: string } | null>(null);
  const display = draft?.base === formatted ? draft.text : formatted;
  const parsed = tryParseJson(display);
  const draftInvalid =
    !(allowOmit && display.trim() === "") &&
    (!parsed.ok ||
      (requireObject &&
        (parsed.value === null ||
          typeof parsed.value !== "object" ||
          Array.isArray(parsed.value))));

  return (
    <WorkflowBoundField
      id={id}
      label={label}
      value={display}
      multiline
      description={description}
      invalid={invalid || draftInvalid}
      port={port}
      onChange={(text) => {
        if (allowOmit && text.trim() === "") {
          setDraft(null);
          onChange(undefined);
          return;
        }
        const next = tryParseJson(text);
        if (
          !next.ok ||
          (requireObject &&
            (next.value === null || typeof next.value !== "object" || Array.isArray(next.value)))
        ) {
          setDraft({ text, base: formatted });
          return;
        }
        const nextFormatted = JSON.stringify(next.value, null, 2) ?? "null";
        setDraft({ text, base: nextFormatted });
        onChange(next.value);
      }}
    />
  );
}

function isHttpAuthType(value: string): value is HttpAuthType {
  return value === "none" || value === "bearer" || value === "api_key";
}

function isErrorBehavior(value: string): value is VisualNodeErrorBehavior {
  return ERROR_BEHAVIORS.includes(value as VisualNodeErrorBehavior);
}

function isContentSyncProvider(value: string): value is StepSyncProvider {
  return CONTENT_SYNC_PROVIDERS.some((provider) => provider === value);
}

function contentSyncProviderMessage(provider: WorkflowSyncProvider) {
  switch (provider) {
    case "github":
      return messages.providerGithub;
    case "gitlab":
      return messages.providerGitlab;
    case "bitbucket":
      return messages.providerBitbucket;
    case "contentful":
      return messages.providerContentful;
    case "intercom":
      return messages.providerIntercom;
  }
}

function errorBehaviorMessage(behavior: VisualNodeErrorBehavior) {
  switch (behavior) {
    case "stop":
      return messages.onErrorStop;
    case "continue":
      return messages.onErrorContinue;
    case "branch":
      return messages.onErrorBranch;
  }
}

type ApplyJobTemplateConfig = Extract<VisualNodeConfig, { kind: "action.apply_job_template" }>;

function jobTemplateStepName(intl: IntlShape, step: JobTemplateStep): string {
  return (
    step.title ||
    intl.formatMessage(
      step.step === "translate"
        ? jobTemplateMessages.stepTranslate
        : step.step === "post_edit"
          ? jobTemplateMessages.stepPostEdit
          : jobTemplateMessages.stepProofread,
    )
  );
}

const JOB_TEMPLATE_WHO = {
  direct: jobTemplateMessages.stepWhoDirect,
  claim: jobTemplateMessages.stepWhoClaim,
  auto: jobTemplateMessages.stepWhoAuto,
  unassigned: jobTemplateMessages.stepWhoUnassigned,
  at_apply: jobTemplateMessages.stepWhoAtApply,
} as const;

function jobTemplateStepSummary(intl: IntlShape, step: JobTemplateStep): string {
  return [
    intl.formatMessage(JOB_TEMPLATE_WHO[step.assignment.mode]),
    ...(step.dueInHours
      ? [intl.formatMessage(jobTemplateMessages.stepDueIn, { hours: step.dueInHours })]
      : []),
    ...(step.differentReviewer && step.differentReviewer !== "none"
      ? [intl.formatMessage(jobTemplateMessages.stepDifferentReviewer)]
      : []),
  ].join(" · ");
}

type ReplaceGraph = (
  graph: { nodes: VisualWorkflowRfNode[]; edges: VisualWorkflowRfEdge[] },
  selectId: string,
) => void;

/**
 * Settings of Apply job template: the template, pinned at the revision picked; its steps, read
 * only; who does each step the template leaves to the workflow; when every chain starts and when
 * its last step is due. Expand into steps swaps the step for the Assign task steps it stands for.
 */
function ApplyJobTemplateFields({
  node,
  config,
  nodes,
  edges,
  templates: loadedTemplates,
  members,
  teams,
  connectedInputProps,
  invalidFields,
  onChangeConfig,
  onReplaceGraph,
  nextNodeId,
}: {
  node: VisualWorkflowRfNode;
  config: ApplyJobTemplateConfig;
  nodes: readonly VisualWorkflowRfNode[];
  edges: readonly VisualWorkflowRfEdge[];
  templates: readonly JobTemplateRecord[] | undefined;
  members: readonly StepMemberOption[];
  teams: readonly { id: string; label: string }[];
  connectedInputProps: (portId: string) => { port: BoundPort; invalid: boolean };
  invalidFields: ReadonlySet<string>;
  onChangeConfig: (config: VisualNodeConfig) => void;
  onReplaceGraph?: ReplaceGraph;
  nextNodeId?: NextNodeId;
}) {
  const intl = useIntl();
  const templates = loadedTemplates ?? [];
  const template = templates.find((entry) => entry.id === config.templateId);
  const choices = templates.filter((entry) => !entry.archivedAt || entry.id === config.templateId);
  const pinned = config.templateRevision;
  const pick = (picked: JobTemplateRecord) => {
    const stepIds = new Set(picked.steps.map((step) => step.id));
    const stepAssignments = Object.fromEntries(
      Object.entries(config.stepAssignments ?? {}).filter(([stepId]) => stepIds.has(stepId)),
    );
    const { stepAssignments: _previous, ...rest } = config;
    onChangeConfig({
      ...rest,
      templateId: picked.id,
      templateRevision: picked.revision,
      ...(Object.keys(stepAssignments).length ? { stepAssignments } : {}),
    });
  };
  const setStepAssignment = (stepId: string, row: VisualJobTemplateStepAssignment) =>
    onChangeConfig({
      ...config,
      stepAssignments: { ...config.stepAssignments, [stepId]: row },
    });

  return (
    <>
      <SelectField
        id="vw-apply-job-template"
        label={intl.formatMessage(jobTemplateMessages.templateLabel)}
        placeholder={intl.formatMessage(jobTemplateMessages.templatePlaceholder)}
        value={config.templateId}
        invalid={invalidFields.has("templateId")}
        items={choices.map((entry) => ({ value: entry.id, label: entry.name }))}
        onValueChange={(value) => {
          const picked = templates.find((entry) => entry.id === value);
          if (picked) pick(picked);
        }}
      />
      {loadedTemplates?.length === 0 ? (
        <Text size="xsmall" tone="subtle">
          <FormattedMessage {...jobTemplateMessages.templateNone} />
        </Text>
      ) : null}
      {template?.archivedAt ? (
        <Text role="alert" size="xsmall" tone="critical">
          <FormattedMessage {...jobTemplateMessages.templateArchived} />
        </Text>
      ) : null}
      {template && pinned !== undefined && pinned !== template.revision ? (
        <Box display="grid" spacing="1u" borderRadius="standard" border="standard" padding="1u">
          <Text size="xsmall">
            <FormattedMessage
              {...jobTemplateMessages.templateChanged}
              values={{ pinned, current: template.revision }}
            />
          </Text>
          <Button
            type="button"
            variant="outline"
            size="sm"
            width="content"
            onClick={() => pick(template)}
          >
            <FormattedMessage
              {...jobTemplateMessages.useRevision}
              values={{ revision: template.revision }}
            />
          </Button>
        </Box>
      ) : null}
      {template ? (
        <Box
          tagName="section"
          display="grid"
          spacing="1u"
          aria-labelledby="vw-apply-job-template-steps"
        >
          <Title tagName="h3" id="vw-apply-job-template-steps" typographyRole="group-title">
            <FormattedMessage {...jobTemplateMessages.stepsLabel} />
          </Title>
          <Box borderRadius="standard" border="standard" padding="1u">
            <List ordered spacing="0.5u" size="xsmall">
              {template.steps.map((step, index) => (
                <li key={step.id} className="flex flex-wrap gap-x-2">
                  <Text tagName="span" weight="medium" size="inherit">
                    {index + 1}. {jobTemplateStepName(intl, step)}
                  </Text>
                  <Text tagName="span" tone="subtle" size="inherit">
                    {jobTemplateStepSummary(intl, step)}
                  </Text>
                </li>
              ))}
            </List>
          </Box>
        </Box>
      ) : null}
      {template?.steps
        .filter((step) => step.assignment.mode === "at_apply")
        .map((step) => {
          const row: VisualJobTemplateStepAssignment = config.stepAssignments?.[step.id] ?? {
            assignmentMode: "direct",
            assigneeWorkosUserId: "",
          };
          return (
            <Box
              key={step.id}
              tagName="section"
              display="grid"
              spacing="1u"
              borderRadius="standard"
              border="standard"
              borderTone={invalidFields.has("stepAssignments") ? "critical" : "standard"}
              padding="1u"
            >
              <Title tagName="h3" typographyRole="group-title">
                <FormattedMessage
                  {...jobTemplateMessages.assignStepLabel}
                  values={{ step: jobTemplateStepName(intl, step) }}
                />
              </Title>
              <SelectField
                id={`vw-apply-job-template-mode-${step.id}`}
                label={intl.formatMessage(messages.createTaskMode)}
                value={row.assignmentMode}
                items={[
                  { value: "direct", label: intl.formatMessage(messages.createTaskModeDirect) },
                  { value: "claim", label: intl.formatMessage(messages.createTaskModeClaim) },
                  { value: "auto", label: intl.formatMessage(messages.createTaskModeAuto) },
                ]}
                onValueChange={(value) => {
                  if (value === "direct" || value === "claim" || value === "auto") {
                    setStepAssignment(step.id, { ...row, assignmentMode: value });
                  }
                }}
              />
              {row.assignmentMode === "direct" ? (
                <SelectField
                  id={`vw-apply-job-template-assignee-${step.id}`}
                  label={intl.formatMessage(settingUpStepsMessages.createTaskAssignee)}
                  value={row.assigneeWorkosUserId ?? ""}
                  items={[
                    ...members.map((member) => ({
                      value: member.workosUserId,
                      label: member.label,
                    })),
                    // A person from an earlier step, or someone who has since left, stays visible.
                    ...(row.assigneeWorkosUserId &&
                    !members.some((member) => member.workosUserId === row.assigneeWorkosUserId)
                      ? [{ value: row.assigneeWorkosUserId, label: row.assigneeWorkosUserId }]
                      : []),
                  ]}
                  onValueChange={(value) => {
                    if (value) setStepAssignment(step.id, { ...row, assigneeWorkosUserId: value });
                  }}
                />
              ) : (
                <>
                  <TaskAudienceRowsField
                    rows={row.assignTo ?? []}
                    members={members}
                    teams={teams}
                    onChange={(assignTo) => setStepAssignment(step.id, { ...row, assignTo })}
                  />
                  {row.assignmentMode === "auto" ? (
                    <SelectField
                      id={`vw-apply-job-template-strategy-${step.id}`}
                      label={intl.formatMessage(messages.createTaskAutoStrategy)}
                      value={row.autoStrategy ?? "least_busy"}
                      items={STRATEGY_CHOICES.map((choice) => ({
                        value: choice.value,
                        label: intl.formatMessage(choice.label),
                      }))}
                      onValueChange={(value) => {
                        const choice = STRATEGY_CHOICES.find((entry) => entry.value === value);
                        if (choice) {
                          setStepAssignment(step.id, { ...row, autoStrategy: choice.value });
                        }
                      }}
                    />
                  ) : null}
                </>
              )}
            </Box>
          );
        })}
      <TextField
        id="vw-apply-job-template-after"
        label={intl.formatMessage(settingUpStepsMessages.createTaskAfterJob)}
        description={intl.formatMessage(jobTemplateMessages.afterJobHint)}
        value={config.afterJobId ?? ""}
        {...connectedInputProps("afterJobId")}
        onChange={(value) => onChangeConfig({ ...config, afterJobId: value })}
        placeholder="{{ nodes.machine_translate.jobId }}"
      />
      <TextField
        id="vw-apply-job-template-due"
        label={intl.formatMessage(settingUpStepsMessages.taskDueAt)}
        description={intl.formatMessage(jobTemplateMessages.dueAtHint)}
        value={config.dueAt ?? ""}
        {...connectedInputProps("dueAt")}
        onChange={(value) => onChangeConfig({ ...config, dueAt: value })}
        placeholder="+5d"
      />
      {template && onReplaceGraph && nextNodeId ? (
        <Box display="grid" spacing="1u">
          <Button
            type="button"
            variant="outline"
            size="sm"
            width="content"
            onClick={() => {
              const expanded = expandJobTemplateNode({
                nodes,
                edges,
                nodeId: node.id,
                template,
                nextId: nextNodeId,
              });
              if (isErr(expanded)) return;
              onReplaceGraph(expanded.value, expanded.value.createdIds[0] ?? node.id);
            }}
          >
            <FormattedMessage {...jobTemplateMessages.expandButton} />
          </Button>
          <Text size="small" tone="subtle">
            <FormattedMessage {...jobTemplateMessages.expandHint} />
          </Text>
        </Box>
      ) : null}
    </>
  );
}

function taskChainErrorMessage(intl: IntlShape, error: TaskChainError): string {
  switch (error.code) {
    case "empty_selection":
    case "not_a_task":
      return intl.formatMessage(jobTemplateMessages.reasonNotATask);
    case "too_many_steps":
      return intl.formatMessage(jobTemplateMessages.reasonTooMany, { limit: error.limit });
    case "translate_step":
      return intl.formatMessage(jobTemplateMessages.reasonTranslate);
    case "rules_assignment":
      return intl.formatMessage(jobTemplateMessages.reasonRules);
    case "excluded_people":
      return intl.formatMessage(jobTemplateMessages.reasonExcluded);
    case "due_date_on_earlier_step":
      return intl.formatMessage(jobTemplateMessages.reasonDueDate);
    case "different_work":
      return intl.formatMessage(jobTemplateMessages.reasonDifferentWork);
    case "not_a_straight_run":
      return intl.formatMessage(jobTemplateMessages.reasonNotStraight);
    case "not_after_previous":
      return intl.formatMessage(jobTemplateMessages.reasonNotAfter);
  }
}

/**
 * Save as job template on an Assign task step: saves it and the post-edit and proofread tasks
 * chained with it as a new job template, then offers to put one Apply job template step in their
 * place.
 */
function SaveTaskChainAsTemplate({
  node,
  nodes,
  edges,
  onCreateJobTemplate,
  onReplaceGraph,
  nextNodeId,
}: {
  node: VisualWorkflowRfNode;
  nodes: readonly VisualWorkflowRfNode[];
  edges: readonly VisualWorkflowRfEdge[];
  onCreateJobTemplate: (body: JobTemplateBody) => Promise<CreateJobTemplateResult>;
  onReplaceGraph: ReplaceGraph;
  nextNodeId: NextNodeId;
}) {
  const intl = useIntl();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [saved, setSaved] = useState<{
    template: JobTemplateRecord;
    chain: TaskChainTemplate;
  } | null>(null);
  const chainIds = findTaskChainAround({ nodes, edges, nodeId: node.id });
  const chain = readTaskChainAsJobTemplate({ nodes, edges, selectedIds: chainIds });

  if (saved) {
    return (
      <Box display="grid" spacing="1u" borderRadius="standard" border="standard" padding="1u">
        <Text size="xsmall">
          <FormattedMessage
            {...jobTemplateMessages.savedTemplate}
            values={{ name: saved.template.name }}
          />
        </Text>
        <Button
          type="button"
          variant="outline"
          size="sm"
          width="content"
          onClick={() => {
            const replaced = replaceTaskChainWithApplyNode({
              nodes,
              edges,
              chain: saved.chain,
              template: { id: saved.template.id, revision: saved.template.revision },
              nextId: nextNodeId,
            });
            onReplaceGraph(replaced, replaced.nodeId);
          }}
        >
          <FormattedMessage {...jobTemplateMessages.replaceWithTemplate} />
        </Button>
      </Box>
    );
  }

  return (
    <Box display="grid" spacing="1u">
      {open ? (
        <form
          className="grid gap-2 rounded-md border border-border p-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (isErr(chain) || !name.trim() || saving) return;
            setSaving(true);
            setFailure(null);
            void onCreateJobTemplate({
              name: name.trim(),
              description: "",
              head: "none",
              steps: chain.value.steps,
            }).then((result) => {
              setSaving(false);
              if (result.ok) {
                setSaved({ template: result.jobTemplate, chain: chain.value });
              } else {
                setFailure(result.message ?? result.error);
              }
            });
          }}
        >
          <TextField
            id={`vw-save-job-template-name-${node.id}`}
            label={intl.formatMessage(jobTemplateMessages.templateNameLabel)}
            value={name}
            autoFocus
            onChange={setName}
          />
          {failure ? (
            <Text role="alert" size="xsmall" tone="critical">
              <FormattedMessage {...jobTemplateMessages.saveFailed} values={{ reason: failure }} />
            </Text>
          ) : null}
          <Row spacing="1u" width="auto">
            <Button type="submit" size="sm" disabled={saving || !name.trim()}>
              <FormattedMessage {...jobTemplateMessages.saveTemplate} />
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setOpen(false)}>
              <FormattedMessage {...jobTemplateMessages.cancel} />
            </Button>
          </Row>
        </form>
      ) : (
        <Button
          type="button"
          variant="outline"
          size="sm"
          width="content"
          disabled={isErr(chain)}
          onClick={() => setOpen(true)}
        >
          <FormattedMessage {...jobTemplateMessages.saveAsTemplateButton} />
        </Button>
      )}
      <Text size="xsmall" tone="subtle">
        {isErr(chain) ? (
          <FormattedMessage
            {...jobTemplateMessages.chainBlocked}
            values={{ reason: taskChainErrorMessage(intl, chain.error) }}
          />
        ) : (
          <FormattedMessage
            {...jobTemplateMessages.saveAsTemplateHint}
            values={{ count: chain.value.nodeIds.length }}
          />
        )}
      </Text>
    </Box>
  );
}
