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
// The API reads this catalog too. The main entry creates a React context, which fails there.
import type { Icon } from "@phosphor-icons/react";
import {
  ArrowClockwiseIcon,
  BracketsCurlyIcon,
  ChartBarIcon,
  CheckSquareIcon,
  ClockIcon,
  DownloadSimpleIcon,
  EnvelopeIcon,
  FileMagnifyingGlassIcon,
  FilesIcon,
  FolderIcon,
  GitBranchIcon,
  GitMergeIcon,
  GitPullRequestIcon,
  GlobeIcon,
  HandTapIcon,
  ListMagnifyingGlassIcon,
  PaperPlaneRightIcon,
  PathIcon,
  ScalesIcon,
  SealCheckIcon,
  SlackLogoIcon,
  StackIcon,
  TextTIcon,
  KanbanIcon,
  TranslateIcon,
  UploadSimpleIcon,
  UserCheckIcon,
  UserSwitchIcon,
  UsersThreeIcon,
  WebhooksLogoIcon,
} from "@phosphor-icons/react/ssr";
import {
  AutomationsIcon,
  FailedIcon,
  JobsIcon,
  QaIcon,
  TranslationMemoriesIcon,
} from "@/components/ui/app-icons";
import { UnicornIcon } from "@/components/unicorn-icon/unicorn-icon";

import { assertNever } from "@/lib/primitives/assert-never/assert-never";

import type {
  VisualAssignmentRule,
  VisualCatalogCategory,
  VisualCatalogType,
  VisualNodeConfig,
} from "../schema/types";
import {
  createDefaultVisualDecideConfig,
  visualDecideBranchHandles,
} from "../schema/decide-config";
import { createSwitchCaseId } from "../schema/switch-cases";

export type CatalogIcon = Icon;

export type VisualNodeCatalogItem = {
  type: VisualCatalogType;
  category: VisualCatalogCategory;
  enabled: boolean;
  icon: CatalogIcon;
};

export const VISUAL_NODE_CATALOG: readonly VisualNodeCatalogItem[] = [
  {
    type: "trigger.manual",
    category: "trigger",
    enabled: true,
    icon: HandTapIcon,
  },
  {
    type: "trigger.scheduled",
    category: "trigger",
    enabled: true,
    icon: ClockIcon,
  },
  {
    type: "trigger.github",
    category: "trigger",
    enabled: true,
    icon: GitBranchIcon,
  },
  {
    type: "trigger.source_upload",
    category: "trigger",
    enabled: true,
    icon: UploadSimpleIcon,
  },
  {
    type: "trigger.webhook",
    category: "trigger",
    enabled: true,
    icon: WebhooksLogoIcon,
  },
  {
    type: "trigger.job_changed",
    category: "trigger",
    enabled: true,
    icon: JobsIcon,
  },
  {
    type: "action.http",
    category: "action",
    enabled: true,
    icon: GlobeIcon,
  },
  {
    type: "action.content_sync",
    category: "action",
    enabled: true,
    icon: FolderIcon,
  },
  {
    type: "action.create_pull_request",
    category: "action",
    enabled: true,
    icon: GitPullRequestIcon,
  },
  {
    type: "action.notify_slack",
    category: "action",
    enabled: true,
    icon: SlackLogoIcon,
  },
  {
    type: "action.notify_email",
    category: "action",
    enabled: true,
    icon: EnvelopeIcon,
  },
  {
    type: "action.create_issue",
    category: "action",
    enabled: true,
    icon: KanbanIcon,
  },
  {
    type: "action.machine_translate",
    category: "localization",
    enabled: true,
    icon: TranslateIcon,
  },
  {
    type: "action.create_translation_job",
    category: "localization",
    enabled: true,
    icon: TranslateIcon,
  },
  {
    type: "action.create_task",
    category: "localization",
    enabled: true,
    icon: UserCheckIcon,
  },
  {
    type: "action.apply_job_template",
    category: "localization",
    enabled: true,
    icon: StackIcon,
  },
  {
    type: "action.check_progress",
    category: "localization",
    enabled: true,
    icon: ChartBarIcon,
  },
  {
    type: "action.run_qa",
    category: "localization",
    enabled: true,
    icon: QaIcon,
  },
  {
    type: "action.list_source_files",
    category: "localization",
    enabled: true,
    icon: FilesIcon,
  },
  {
    type: "action.promote_to_master_tm",
    category: "localization",
    enabled: true,
    icon: TranslationMemoriesIcon,
  },
  {
    type: "action.list_review_work",
    category: "localization",
    enabled: true,
    icon: ListMagnifyingGlassIcon,
  },
  {
    type: "action.translation_as_source",
    category: "localization",
    enabled: true,
    icon: UploadSimpleIcon,
  },
  {
    type: "action.find_string_context",
    category: "localization",
    enabled: true,
    icon: FileMagnifyingGlassIcon,
  },
  {
    type: "action.file_read",
    category: "action",
    enabled: true,
    icon: FilesIcon,
  },
  {
    type: "action.file_write",
    category: "action",
    enabled: true,
    icon: FilesIcon,
  },
  {
    type: "action.file_convert",
    category: "localization",
    enabled: true,
    icon: TranslateIcon,
  },
  {
    type: "action.update_job",
    category: "localization",
    enabled: true,
    icon: UserSwitchIcon,
  },
  {
    type: "action.pick_assignee",
    category: "localization",
    enabled: true,
    icon: UsersThreeIcon,
  },
  {
    type: "action.crowdin_pre_translate",
    category: "localization",
    enabled: true,
    icon: TranslateIcon,
  },
  {
    type: "action.crowdin_create_task",
    category: "localization",
    enabled: true,
    icon: UserCheckIcon,
  },
  {
    type: "action.crowdin_check_progress",
    category: "localization",
    enabled: true,
    icon: ChartBarIcon,
  },
  {
    type: "action.tms_create_job",
    category: "localization",
    enabled: true,
    icon: PaperPlaneRightIcon,
  },
  {
    type: "action.tms_check_progress",
    category: "localization",
    enabled: true,
    icon: ChartBarIcon,
  },
  {
    type: "action.tms_get_translations",
    category: "localization",
    enabled: true,
    icon: DownloadSimpleIcon,
  },
  {
    type: "logic.if",
    category: "logic",
    enabled: true,
    icon: GitBranchIcon,
  },
  {
    type: "logic.switch",
    category: "logic",
    enabled: true,
    icon: PathIcon,
  },
  {
    type: "logic.set",
    category: "logic",
    enabled: true,
    icon: BracketsCurlyIcon,
  },
  {
    type: "logic.create_object",
    category: "logic",
    enabled: true,
    icon: BracketsCurlyIcon,
  },
  {
    type: "logic.merge_objects",
    category: "logic",
    enabled: true,
    icon: GitMergeIcon,
  },
  {
    type: "logic.select_path",
    category: "logic",
    enabled: true,
    icon: PathIcon,
  },
  {
    type: "logic.coalesce",
    category: "logic",
    enabled: true,
    icon: GitMergeIcon,
  },
  {
    type: "logic.compare",
    category: "logic",
    enabled: true,
    icon: CheckSquareIcon,
  },
  {
    type: "logic.json_parse",
    category: "logic",
    enabled: true,
    icon: BracketsCurlyIcon,
  },
  {
    type: "logic.json_stringify",
    category: "logic",
    enabled: true,
    icon: BracketsCurlyIcon,
  },
  {
    type: "logic.schema_validate",
    category: "logic",
    enabled: true,
    icon: SealCheckIcon,
  },
  {
    type: "logic.text_template",
    category: "logic",
    enabled: true,
    icon: TextTIcon,
  },
  {
    type: "logic.concatenate",
    category: "logic",
    enabled: true,
    icon: TextTIcon,
  },
  {
    type: "ai.agent",
    category: "ai",
    enabled: true,
    icon: UnicornIcon,
  },
  {
    type: "ai.decide",
    category: "ai",
    enabled: true,
    icon: ScalesIcon,
  },
  {
    type: "logic.for_each",
    category: "flow",
    enabled: true,
    icon: CheckSquareIcon,
  },
  {
    type: "logic.array_transform",
    category: "flow",
    enabled: true,
    icon: BracketsCurlyIcon,
  },
  {
    type: "logic.retry",
    category: "flow",
    enabled: true,
    icon: ArrowClockwiseIcon,
  },
  {
    type: "flow.human_approval",
    category: "flow",
    enabled: true,
    icon: UserCheckIcon,
  },
  {
    type: "flow.wait",
    category: "flow",
    enabled: true,
    icon: ClockIcon,
  },
  {
    type: "flow.stop",
    category: "flow",
    enabled: true,
    icon: CheckSquareIcon,
  },
  {
    type: "flow.return",
    category: "flow",
    enabled: true,
    icon: PathIcon,
  },
  {
    type: "flow.fail",
    category: "flow",
    enabled: true,
    icon: FailedIcon,
  },
  {
    type: "logic.merge",
    category: "logic",
    enabled: true,
    icon: GitMergeIcon,
  },
  {
    type: "logic.sequence",
    category: "flow",
    enabled: true,
    icon: PathIcon,
  },
  {
    type: "logic.try_catch",
    category: "flow",
    enabled: true,
    icon: GitBranchIcon,
  },
  {
    type: "flow.call_workflow",
    category: "flow",
    enabled: true,
    icon: PathIcon,
  },
];

export const VISUAL_CATALOG_CATEGORY_ORDER: readonly VisualCatalogCategory[] = [
  "trigger",
  "action",
  "localization",
  "logic",
  "ai",
  "flow",
];

export const TRIGGER_BADGE_ICON = AutomationsIcon;

export function createDefaultConfig(type: VisualCatalogType): VisualNodeConfig {
  switch (type) {
    case "trigger.manual":
      return { kind: "trigger.manual" };
    case "trigger.scheduled":
      return {
        kind: "trigger.scheduled",
        schedule: { cadence: "daily", hourUtc: 9, timezone: "UTC" },
      };
    case "trigger.github":
      return {
        kind: "trigger.github",
        githubInstallationRepositoryId: "",
        branches: ["main"],
        events: ["push"],
      };
    case "trigger.source_upload":
      return { kind: "trigger.source_upload" };
    case "trigger.webhook":
      return { kind: "trigger.webhook", tokenVersion: 1 };
    case "trigger.job_changed":
      return { kind: "trigger.job_changed", eventTypes: ["job.status_changed"] };
    case "action.http":
      return {
        kind: "action.http",
        method: "GET",
        url: "",
        headers: [],
        queryParams: [],
        bodyType: "none",
        auth: { type: "none" },
        parseJsonBody: true,
        failOnHttpError: true,
        onError: "stop",
      };
    case "action.content_sync":
      return {
        kind: "action.content_sync",
        projectId: "",
        provider: "github",
        connectionId: "",
        resourceKey: "",
        providerFolder: "locales",
        projectFolder: "",
        onError: "stop",
      };
    case "action.create_pull_request":
      return {
        kind: "action.create_pull_request",
        provider: "github",
        connectionId: "",
        repositoryId: "",
        repositoryFullName: "",
        headRef: "",
        baseRef: "main",
        changeReference: "",
        title: "",
        description: "",
        draft: false,
        reviewers: "",
        labels: "",
        onError: "stop",
      };
    case "action.notify_slack":
      return { kind: "action.notify_slack", channelId: "", message: "", onError: "stop" };
    case "action.notify_email":
      return {
        kind: "action.notify_email",
        provider: "resend",
        from: "",
        recipients: "",
        subject: "",
        message: "",
        onError: "stop",
      };
    case "action.create_issue":
      return {
        kind: "action.create_issue",
        tracker: "",
        destination: "",
        title: "",
        description: "",
        priority: "",
        onError: "stop",
      };
    case "action.machine_translate":
      return {
        kind: "action.machine_translate",
        projectId: "",
        sourceFileId: "",
        targetLocales: "",
        useTranslationMemory: true,
        onError: "stop",
      };
    case "action.create_translation_job":
      return {
        kind: "action.create_translation_job",
        sourceKind: "string",
        projectId: "",
        sourceText: "",
        sourceFileId: "",
        sourceLocale: "",
        targetLocales: "",
        instructions: "",
        contextOverrides: "",
        onError: "stop",
      };
    case "action.create_task":
      return {
        kind: "action.create_task",
        projectId: "",
        sourceFileId: "",
        targetLocales: "",
        step: "edit",
        assigneeWorkosUserId: "",
        title: "",
        dueAt: "",
        onError: "stop",
      };
    case "action.apply_job_template":
      return {
        kind: "action.apply_job_template",
        templateId: "",
        projectId: "",
        sourceFileId: "",
        targetLocales: "",
        afterJobId: "",
        dueAt: "",
        onError: "stop",
      };
    case "action.check_progress":
      return {
        kind: "action.check_progress",
        projectId: "",
        sourceFileId: "",
        targetLocales: "",
        jobId: "",
        onError: "stop",
      };
    case "action.run_qa":
      return {
        kind: "action.run_qa",
        mode: "project",
        projectId: "",
        source: "",
        translation: "",
        sourceLocale: "",
        targetLocale: "",
        projectPolicies: {},
        glossaryReferences: [],
        translationMemoryReferences: [],
        selectedChecks: [],
        onError: "stop",
      };
    case "action.list_source_files":
      return { kind: "action.list_source_files", projectId: "", pathPrefix: "", onError: "stop" };
    case "action.list_review_work":
      return { kind: "action.list_review_work", projectId: "", pathPrefix: "", onError: "stop" };
    case "action.promote_to_master_tm":
      return {
        kind: "action.promote_to_master_tm",
        projectId: "",
        targetLocale: "",
        onError: "stop",
      };
    case "action.translation_as_source":
      return {
        kind: "action.translation_as_source",
        jobId: "{{ trigger.jobId }}",
        destinationProjectId: "",
        onError: "stop",
      };
    case "action.find_string_context":
      return {
        kind: "action.find_string_context",
        projectId: "{{ trigger.projectId }}",
        sourcePath: "{{ trigger.sourcePath }}",
        branchName: "{{ trigger.branchName }}",
        repositoryFullName: "",
        refresh: false,
        maxKeys: 50,
        onError: "stop",
      };
    case "action.file_read":
      return { kind: "action.file_read", fileId: "", encoding: "utf-8" };
    case "action.file_write":
      return {
        kind: "action.file_write",
        content: "",
        filename: "output.json",
        contentType: "application/json",
        encoding: "utf-8",
        locale: "",
        sourceFileId: "",
      };
    case "action.file_convert":
      return {
        kind: "action.file_convert",
        fileId: "",
        targetFormat: "json",
        filename: "",
        locale: "",
      };
    case "action.update_job":
      return {
        kind: "action.update_job",
        jobId: "",
        assigneeWorkosUserId: "",
        title: "",
        dueAt: "",
        onError: "stop",
      };
    case "action.pick_assignee":
      return {
        kind: "action.pick_assignee",
        locale: "",
        jobType: "",
        size: "",
        dueAt: "",
        rules: [createAssignmentRule()],
        fallbackAssigneeIds: [],
        strategy: "least_busy",
        peopleSource: "workspace",
        crowdinProjectId: "",
        onError: "stop",
      };
    case "action.crowdin_pre_translate":
      return {
        kind: "action.crowdin_pre_translate",
        crowdinProjectId: "",
        fileIds: "",
        languageIds: "",
        method: "mt",
        engineId: "",
        aiPromptId: "",
        onError: "stop",
      };
    case "action.crowdin_create_task":
      return {
        kind: "action.crowdin_create_task",
        crowdinProjectId: "",
        fileIds: "",
        languageIds: "",
        taskType: "proofread",
        assigneeIds: "",
        title: "",
        description: "",
        dueAt: "",
        onError: "stop",
      };
    case "action.crowdin_check_progress":
      return {
        kind: "action.crowdin_check_progress",
        crowdinProjectId: "",
        fileIds: "",
        languageIds: "",
        taskIds: "",
        preTranslationId: "",
        onError: "stop",
      };
    case "action.tms_create_job":
      return {
        kind: "action.tms_create_job",
        provider: "",
        tmsProjectId: "",
        sourceFileId: "{{ trigger.sourceFileId }}",
        languageIds: "",
        title: "{{ trigger.fileName }}",
        description: "",
        dueAt: "",
        assigneeIds: "",
        onError: "stop",
      };
    case "action.tms_check_progress":
      return {
        kind: "action.tms_check_progress",
        provider: "",
        tmsProjectId: "",
        jobIds: "",
        onError: "stop",
      };
    case "action.tms_get_translations":
      return {
        kind: "action.tms_get_translations",
        provider: "",
        tmsProjectId: "",
        jobIds: "",
        sourceFileId: "{{ trigger.sourceFileId }}",
        languageIds: "",
        importMode: "needs_review",
        onError: "stop",
      };
    case "logic.if":
      return { kind: "logic.if", condition: "" };
    case "logic.switch":
      return {
        kind: "logic.switch",
        expression: "",
        cases: [
          { id: createSwitchCaseId(), value: "" },
          { id: createSwitchCaseId(), value: "" },
        ],
      };
    case "logic.set":
      return { kind: "logic.set", assignments: [{ key: "", value: "" }] };
    case "logic.create_object":
      return { kind: "logic.create_object", fields: [] };
    case "logic.merge_objects":
      return {
        kind: "logic.merge_objects",
        inputs: [
          { id: createObjectPortId(), name: "Object 1" },
          { id: createObjectPortId(), name: "Object 2" },
        ],
        conflictPolicy: "reject",
      };
    case "logic.select_path":
      return {
        kind: "logic.select_path",
        path: [],
        outputType: "unknown",
        missingBehavior: "error",
      };
    case "logic.coalesce":
      return {
        kind: "logic.coalesce",
        inputs: [
          { id: createCoalesceInputId(), name: "Value 1", type: "unknown" },
          { id: createCoalesceInputId(), name: "Value 2", type: "unknown" },
        ],
        treatNullAsMissing: true,
        treatEmptyStringAsMissing: false,
        treatEmptyArrayAsMissing: false,
        treatEmptyObjectAsMissing: false,
      };
    case "logic.compare":
      return {
        kind: "logic.compare",
        operator: "equal",
        operands: [
          { id: createComparisonOperandId(), name: "Left", type: "unknown" },
          { id: createComparisonOperandId(), name: "Right", type: "unknown" },
        ],
      };
    case "logic.json_parse":
      return { kind: "logic.json_parse", text: "{}" };
    case "logic.json_stringify":
      return { kind: "logic.json_stringify", value: null };
    case "logic.schema_validate":
      return { kind: "logic.schema_validate", value: null, schema: {} };
    case "logic.text_template":
      return {
        kind: "logic.text_template",
        template: "Hello, {{name}}!",
        placeholders: [
          {
            id: createTextInputId(),
            name: "name",
            type: "string",
            missingBehavior: "required",
          },
        ],
      };
    case "logic.concatenate":
      return {
        kind: "logic.concatenate",
        separator: " ",
        segments: [
          { id: createTextInputId(), kind: "literal", value: "Hello," },
          {
            id: createTextInputId(),
            kind: "input",
            name: "Name",
            type: "string",
            missingBehavior: "required",
          },
        ],
      };
    case "ai.agent":
      return { kind: "ai.agent", prompt: "", onError: "stop" };
    case "ai.decide":
      return createDefaultVisualDecideConfig();
    case "logic.for_each":
      return { kind: "logic.for_each", collection: "[]" };
    case "logic.array_transform":
      return {
        kind: "logic.array_transform",
        operation: "map",
        collection: "[]",
        itemType: "unknown",
        resultType: "unknown",
      };
    case "logic.retry":
      return {
        kind: "logic.retry",
        maxAttempts: 3,
        initialDelayMs: 1000,
        backoffMultiplier: 2,
        jitter: true,
        acknowledgeDuplicateRisk: false,
      };
    case "flow.human_approval":
      return {
        kind: "flow.human_approval",
        reviewerType: "user",
        reviewerId: "",
        prompt: "",
        // A period, not a date: a workflow that runs again needs a new deadline each time.
        dueInHours: 24,
      };
    case "flow.wait":
      return {
        kind: "flow.wait",
        mode: "duration",
        durationMs: 60_000,
      };
    case "flow.stop":
      return { kind: "flow.stop", outcome: "completed" };
    case "flow.return":
      return { kind: "flow.return", outputs: [] };
    case "flow.fail":
      return {
        kind: "flow.fail",
        errorCode: "WORKFLOW_FAILED",
        message: "Workflow failed",
      };
    case "logic.merge":
      return {
        kind: "logic.merge",
        mode: "all",
        inputs: [
          { id: createMergeInputId(), name: "Input 1" },
          { id: createMergeInputId(), name: "Input 2" },
        ],
      };
    case "logic.sequence":
      return {
        kind: "logic.sequence",
        outputs: [
          { id: createSequenceOutputId(), label: "Output 1" },
          { id: createSequenceOutputId(), label: "Output 2" },
        ],
      };
    case "logic.try_catch":
      return { kind: "logic.try_catch" };
    case "flow.call_workflow":
      return {
        kind: "flow.call_workflow",
        workflowId: "",
        version: 1,
        inputFields: [],
        outputFields: [],
        onError: "stop",
      };
    default:
      return assertNever(type);
  }
}

export function getVisualNodeDimensions(
  type: VisualCatalogType,
  config?: VisualNodeConfig,
): {
  width: number;
  height: number;
} {
  if (type === "ai.agent") {
    return { width: 280, height: 156 };
  }
  if (type === "ai.decide") {
    const handles = config?.kind === "ai.decide" ? visualDecideBranchHandles(config) : null;
    return { width: 280, height: Math.max(140, 56 + (handles?.length ?? 1) * 32) };
  }
  if (type === "logic.if") {
    return { width: 280, height: 120 };
  }
  if (type === "logic.switch") {
    return { width: 280, height: 140 };
  }
  if (type === "logic.retry") {
    return { width: 280, height: 140 };
  }
  if (type === "logic.array_transform") {
    return { width: 280, height: 140 };
  }
  if (type.startsWith("trigger.")) {
    return { width: 280, height: 120 };
  }
  if (type === "flow.human_approval" || type === "flow.wait") {
    return { width: 280, height: 140 };
  }
  if (["flow.stop", "flow.return", "flow.fail"].includes(type)) {
    return { width: 280, height: 120 };
  }
  if (type === "logic.merge") {
    return { width: 280, height: 140 };
  }
  if (type === "logic.sequence") {
    const outputCount = config?.kind === "logic.sequence" ? config.outputs.length : 2;
    return { width: 280, height: Math.max(140, 56 + outputCount * 32) };
  }
  if (type === "logic.try_catch") {
    return { width: 280, height: 156 };
  }
  if (type === "flow.call_workflow") {
    return { width: 280, height: 140 };
  }
  return { width: 280, height: 104 };
}

/** Steps that work in Crowdin, Smartling, Phrase or Lokalise. */
export function isTmsStepType(type: VisualCatalogType): boolean {
  return type.startsWith("action.crowdin_") || type.startsWith("action.tms_");
}

export function isTriggerType(type: VisualCatalogType): boolean {
  return type.startsWith("trigger.");
}

export function catalogItemByType(type: VisualCatalogType): VisualNodeCatalogItem {
  const item = VISUAL_NODE_CATALOG.find((entry) => entry.type === type);
  if (!item) {
    throw new Error(`Unknown visual catalog type: ${type}`);
  }
  return item;
}

const JOB_CHANGED_EVENT_LABELS: Record<string, string> = {
  "job.created": "Created",
  "job.status_changed": "Status changed",
  "job.assignee_changed": "Assignee changed",
  "job.due_date_changed": "Due date changed",
  "job.urgency_changed": "Marked as urgent or not",
  "job.details_changed": "Title or description changed",
};

function jobChangedSubtitle(config: Extract<VisualNodeConfig, { kind: "trigger.job_changed" }>) {
  const parts: string[] = [];
  if (config.eventTypes?.length) {
    parts.push(config.eventTypes.map((type) => JOB_CHANGED_EVENT_LABELS[type] ?? type).join(", "));
  }
  if (config.jobKinds?.length) {
    parts.push(
      config.jobKinds.map((kind) => (kind === "post_edit" ? "post-edit" : kind)).join(", "),
    );
  }
  if (config.toStatuses?.length) {
    parts.push(config.toStatuses.join(", "));
  }
  return parts.length > 0 ? parts.join(" · ") : "Any job change";
}

export function resolveNodeSubtitle(config: VisualNodeConfig): string {
  switch (config.kind) {
    case "trigger.manual":
      return "On demand";
    case "trigger.scheduled":
      return config.schedule.cadence;
    case "trigger.github":
      return config.branches[0] ?? "GitHub";
    case "trigger.source_upload":
      return config.projectId ? "Project upload" : "Any project";
    case "trigger.webhook":
      return "Incoming HTTP POST";
    case "trigger.job_changed":
      return jobChangedSubtitle(config);
    case "action.http":
      return config.method;
    case "action.content_sync":
      return config.resourceKey.trim() || config.provider;
    case "action.create_pull_request":
      return config.repositoryFullName.trim() || config.provider;
    case "action.notify_slack":
      return config.channelId ? "Slack" : "Slack channel";
    case "action.notify_email":
      return config.from ? config.provider : "Email";
    case "action.create_issue":
      return config.tracker === "linear"
        ? "Linear"
        : config.tracker === "jira"
          ? "Jira"
          : "No tracker";
    case "action.machine_translate":
      return config.targetLocales.trim() || "All target locales";
    case "action.create_translation_job":
      return config.sourceKind === "file" ? "Stored file" : "Text content";
    case "action.create_task":
      return config.step === "translate"
        ? "Translate"
        : config.step === "edit"
          ? "Post-edit"
          : "Proofread";
    case "action.apply_job_template":
      return config.templateId ? "Job template" : "Select job template";
    case "action.check_progress":
      return config.jobId.trim() ? "Job and strings" : "Strings";
    case "action.run_qa":
      return config.mode === "inline"
        ? config.targetLocale || "Translation pair"
        : config.projectId
          ? "Project QA"
          : "Select project";
    case "action.list_source_files":
      return config.pathPrefix.trim() || "All source files";
    case "action.list_review_work":
      return config.pathPrefix.trim() || "All files";
    case "action.promote_to_master_tm":
      return config.targetLocale.trim() || "All languages";
    case "action.translation_as_source":
      return config.destinationProjectId ? "Send to project" : "Select project";
    case "action.find_string_context":
      return config.repositoryFullName.trim() || "All project repositories";
    case "action.file_read":
      return config.encoding === "base64" ? "Read as base64" : "Read as UTF-8";
    case "action.file_write":
      return config.filename.trim() || "Create stored file";
    case "action.file_convert":
      return `Convert to ${config.targetFormat.toUpperCase()}`;
    case "action.update_job":
      return config.assigneeWorkosUserId.trim() ? "Reassign job" : "Update job";
    case "action.pick_assignee":
      return `${config.rules.length === 1 ? "1 rule" : `${config.rules.length} rules`} · ${
        config.strategy === "first"
          ? "first listed"
          : config.strategy === "round_robin"
            ? "round-robin"
            : "least busy"
      }${config.peopleSource === "crowdin" ? " · Crowdin" : ""}`;
    case "action.crowdin_pre_translate":
      return config.method === "tm" ? "Translation memory" : config.method === "mt" ? "MT" : "AI";
    case "action.crowdin_create_task":
      return config.taskType === "translate" ? "Translate" : "Proofread";
    case "action.crowdin_check_progress":
      return config.taskIds.trim() ? "Tasks and strings" : "Strings";
    case "action.tms_create_job":
      return config.provider || "No TMS";
    case "action.tms_check_progress":
      return config.jobIds.trim() ? "Jobs" : "All open jobs";
    case "action.tms_get_translations":
      return config.importMode === "approve_changed" ? "Approve" : "To review";
    case "logic.if":
      return config.condition.trim() ? "1 condition" : "No condition";
    case "logic.switch":
      return config.cases.length > 0 ? `${config.cases.length} cases` : "No cases";
    case "logic.set":
      return config.assignments.length > 0
        ? `${config.assignments.length} fields`
        : "No assignments";
    case "logic.create_object":
      return config.fields.length === 1 ? "1 field" : `${config.fields.length} fields`;
    case "logic.merge_objects":
      return `${config.inputs.length} objects · ${config.conflictPolicy.replace("_", " ")}`;
    case "logic.select_path":
      return config.path.length > 0
        ? config.path.map((segment) => String(segment)).join(" › ")
        : "No path selected";
    case "logic.coalesce":
      return `${config.inputs.length} ordered values`;
    case "logic.compare":
      return config.operator.replaceAll("_", " ");
    case "logic.json_parse":
      return "JSON text to value";
    case "logic.json_stringify":
      return "Value to JSON text";
    case "logic.schema_validate":
      return "Validate JSON value";
    case "logic.text_template":
      return `${config.placeholders.length} placeholders`;
    case "logic.concatenate":
      return `${config.segments.length} segments`;
    case "ai.agent":
      return "Tools agent";
    case "ai.decide":
      return config.questions.length === 1 ? "1 question" : `${config.questions.length} questions`;
    case "logic.for_each":
      return "For each item";
    case "logic.array_transform":
      return `${config.operation} array`;
    case "logic.retry":
      return config.maxAttempts ? `${config.maxAttempts} attempts` : "Retry policy";
    case "flow.human_approval":
      return config.reviewerId ? `Approval by ${config.reviewerType}` : "Select reviewer or team";
    case "flow.wait":
      if (config.mode === "duration") {
        return formatWaitDuration(config.durationMs ?? 0);
      }

      if (config.mode === "timestamp") {
        return config.timestamp ?? "Wait until timestamp";
      }

      return "Wait until condition";
    case "flow.stop":
      return config.outcome === "completed" ? "Complete workflow" : "Cancel workflow";
    case "flow.return":
      return config.outputs.length === 1 ? "1 returned output" : `${config.outputs.length} outputs`;
    case "flow.fail":
      return config.errorCode;
    case "logic.merge":
      return `${config.inputs.length} inputs · ${config.mode.replace("_", " ")}`;
    case "logic.sequence":
      return config.outputs.length === 1 ? "1 output" : `${config.outputs.length} outputs`;
    case "logic.try_catch":
      return "Try / Catch boundary";
    case "flow.call_workflow":
      return config.workflowId ? `Version ${config.version}` : "Select workflow";
    default:
      return assertNever(config);
  }
}

const WAIT_DURATION_UNITS: readonly (readonly [ms: number, unit: string])[] = [
  [86_400_000, "d"],
  [3_600_000, "h"],
  [60_000, "min"],
  [1000, "s"],
];

export function formatWaitDuration(durationMs: number): string {
  for (const [unitMs, unit] of WAIT_DURATION_UNITS) {
    if (durationMs >= unitMs && durationMs % unitMs === 0) {
      return `Wait ${durationMs / unitMs} ${unit}`;
    }
  }
  return `Wait ${durationMs} ms`;
}

export function createMergeInputId(): string {
  return crypto.randomUUID();
}

export function createSequenceOutputId(): string {
  return crypto.randomUUID();
}

export function createReturnOutputId(): string {
  return crypto.randomUUID();
}

export function createObjectPortId(): string {
  return crypto.randomUUID();
}

export function createCoalesceInputId(): string {
  return crypto.randomUUID();
}

export function createComparisonOperandId(): string {
  return crypto.randomUUID();
}

export function createTextInputId(): string {
  return crypto.randomUUID();
}

export function createAssignmentRule(): VisualAssignmentRule {
  return {
    id: crypto.randomUUID(),
    name: "",
    locales: "",
    jobTypes: [],
    assigneeIds: [],
  };
}
