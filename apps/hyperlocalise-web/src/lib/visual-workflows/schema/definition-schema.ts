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
import { z } from "zod";
import { DIFFERENT_REVIEWER_MODES } from "@/lib/projects/jobs/different-reviewer";

import {
  refineVisualDecideConfig,
  VISUAL_DECIDE_LIMITS,
  visualDecideInputSchema,
  visualDecideQuestionSchema,
} from "./decide-config";
import { VISUAL_ISSUE_PRIORITIES, VISUAL_ISSUE_TRACKERS, VISUAL_TMS_PROVIDERS } from "./types";
import { isValidTextPlaceholderName, parseTextTemplate } from "./text-template";
import {
  MAX_SOURCE_PATH_PATTERN_LENGTH,
  MAX_SOURCE_PATH_PATTERNS,
} from "../dispatch/source-path-filter";
import {
  VISUAL_AI_AGENT_INSTRUCTIONS_MAX_LENGTH,
  VISUAL_AI_AGENT_SKILLS,
  VISUAL_AI_AGENT_TOOL_IDS,
  hasConflictingVisualAiAgentTools,
  isVisualAiAgentSkillId,
  missingVisualAiAgentSkillTools,
} from "../catalog/ai-agent-tools";
import { WORKFLOW_LIMITS } from "../runtime/limits";

import { WORKFLOW_SYNC_PROVIDERS } from "@/lib/agents/content-sync/content-sync-types";
import { EMAIL_PROVIDER_SLUGS } from "@/lib/email/constants";
import { isSupportedModelForProvider, llmProviderSchema } from "@/lib/providers/shared/catalog";
import { machineTranslationChoiceSchema } from "@/lib/providers/shared/model-preferences";
import { translationQaCheckTypes } from "@/packages/qa/setting-checks/qa-check";
import {
  JOB_CHANGE_EVENT_TYPES,
  JOB_STATUSES,
} from "@/lib/job-change-events/job-change-events-contract";
import {
  JOB_CHANGED_JOB_KINDS,
  VISUAL_WORKFLOW_SCHEMA_VERSION,
  VISUAL_WORKFLOW_SCHEMA_V3_VERSION,
} from "./types";

const httpMethodSchema = z.enum(["GET", "POST", "PUT", "PATCH", "DELETE"]);

const visualKeyValuePairSchema = z.object({
  key: z.string().max(256),
  value: z.string().max(4000),
});

const visualNodeErrorBehaviorSchema = z.enum(["stop", "continue", "branch"]);

/** A workspace-key model the translation runs with; only models the provider's catalogue lists are accepted. */
const visualLlmTranslationModelSchema = z
  .object({ provider: llmProviderSchema, id: z.string().trim().min(1).max(128) })
  .refine((model) => isSupportedModelForProvider(model.provider, model.id), {
    message: "unsupported_model",
    path: ["id"],
  });
const visualTranslationModelSchema = z.union([
  machineTranslationChoiceSchema,
  visualLlmTranslationModelSchema,
]);

const visualTargetLocalesSchema = z.string().trim().max(2000);
const MAX_SCOPE_LOCALES = 200;
const MAX_SCOPE_PICKED_FILES = 500;
const MAX_SCOPE_TAGS = 10;
const MAX_SCOPE_KEYS = 500;
const scopeLocaleSchema = z.string().trim().min(1).max(32);

/** What a localisation step works on; see `VisualWorkScope`. */
export const visualWorkScopeSchema = z.object({
  files: z.discriminatedUnion("mode", [
    z.object({ mode: z.literal("trigger") }),
    z.object({ mode: z.literal("step"), nodeId: z.string().trim().min(1).max(128) }),
    z.object({
      mode: z.literal("patterns"),
      syntax: z.enum(["glob", "regex"]).optional(),
      patterns: z
        .array(z.string().max(MAX_SOURCE_PATH_PATTERN_LENGTH))
        .max(MAX_SOURCE_PATH_PATTERNS),
    }),
    z.object({
      mode: z.literal("picked"),
      sourceFileIds: z.array(z.string().trim().min(1).max(128)).max(MAX_SCOPE_PICKED_FILES),
    }),
    z.object({ mode: z.literal("project") }),
    z.object({ mode: z.literal("value"), template: z.string().max(2000) }),
  ]),
  languages: z.discriminatedUnion("mode", [
    z.object({ mode: z.literal("project") }),
    z.object({
      mode: z.literal("only"),
      locales: z.array(scopeLocaleSchema).max(MAX_SCOPE_LOCALES),
    }),
    z.object({
      mode: z.literal("except"),
      locales: z.array(scopeLocaleSchema).max(MAX_SCOPE_LOCALES),
    }),
    z.object({ mode: z.literal("group"), groupId: z.string().trim().max(64) }),
    z.object({ mode: z.literal("except_group"), groupId: z.string().trim().max(64) }),
    z.object({ mode: z.literal("value"), template: z.string().max(2000) }),
  ]),
  strings: z.object({
    state: z.enum(["all", "untranslated", "unapproved"]),
    changedInBatch: z.boolean().optional(),
    tags: z.array(z.string().trim().min(1).max(64)).max(MAX_SCOPE_TAGS).optional(),
    keys: z.array(z.string().trim().min(1).max(1000)).max(MAX_SCOPE_KEYS).optional(),
  }),
});

export const visualWorkSplitSchema = z.enum(["language", "file", "file_and_language", "all"]);

/** When a notification step sends; see `VisualNotifySend`. */
export const visualNotifySendSchema = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("each") }),
  z.object({ mode: z.literal("gather"), minutes: z.number().int().min(1).max(60) }),
  z.object({ mode: z.literal("hourly") }),
  z.object({ mode: z.literal("daily"), hourUtc: z.number().int().min(0).max(23) }),
]);

const visualIdListSchema = z.string().trim().max(2000);
const visualCrowdinIdSchema = z.string().trim().max(256);
const visualTmsIdSchema = z.string().trim().max(256);
/** Empty until the person picks a TMS; publishing asks for one. */
const visualTmsProviderSchema = z.enum(["", ...VISUAL_TMS_PROVIDERS]);
const visualDueAtSchema = z.string().trim().max(256).optional();
/** Up to a year ahead, in whole hours. */
const MAX_DUE_IN_HOURS = 24 * 366;
const visualDueInHoursSchema = z.number().int().min(1).max(MAX_DUE_IN_HOURS);

function isValidIntlLocale(locale: string): boolean {
  try {
    Intl.getCanonicalLocales(locale);
    return true;
  } catch {
    return false;
  }
}

const httpAuthSchema = z.object({
  type: z.enum(["none", "bearer", "api_key"]),
  token: z.string().max(4000).optional(),
  credentialId: z.string().uuid().optional(),
  headerName: z.string().trim().min(1).max(128).optional(),
});

const visualWorkflowScheduleSchema = z.object({
  cadence: z.enum(["hourly", "daily", "weekly"]),
  hourUtc: z.number().int().min(0).max(23).optional(),
  dayOfWeek: z.number().int().min(0).max(6).optional(),
  timezone: z.string().trim().min(1).max(64).optional(),
});

const branchPatternSchema = z
  .string()
  .trim()
  .min(1)
  .max(255)
  .regex(/^[A-Za-z0-9._\-/*?]+$/);

export const visualCatalogTypeSchema = z.enum([
  "trigger.manual",
  "trigger.scheduled",
  "trigger.github",
  "trigger.source_upload",
  "trigger.webhook",
  "trigger.job_changed",
  "action.http",
  "action.content_sync",
  "action.create_pull_request",
  "action.notify_slack",
  "action.notify_email",
  "action.create_issue",
  "action.machine_translate",
  "action.create_translation_job",
  "action.create_task",
  "action.apply_job_template",
  "action.check_progress",
  "action.run_qa",
  "action.list_source_files",
  "action.promote_to_master_tm",
  "action.list_review_work",
  "action.translation_as_source",
  "action.find_string_context",
  "action.file_read",
  "action.file_write",
  "action.file_convert",
  "action.update_job",
  "action.pick_assignee",
  "action.crowdin_pre_translate",
  "action.crowdin_create_task",
  "action.crowdin_check_progress",
  "action.tms_create_job",
  "action.tms_check_progress",
  "action.tms_get_translations",
  "logic.if",
  "logic.switch",
  "logic.set",
  "logic.create_object",
  "logic.merge_objects",
  "logic.select_path",
  "logic.coalesce",
  "logic.compare",
  "logic.json_parse",
  "logic.json_stringify",
  "logic.schema_validate",
  "logic.text_template",
  "logic.concatenate",
  "ai.agent",
  "ai.decide",
  "logic.for_each",
  "logic.array_transform",
  "logic.retry",
  "flow.human_approval",
  "flow.wait",
  "flow.stop",
  "flow.return",
  "flow.fail",
  "logic.merge",
  "logic.sequence",
  "logic.try_catch",
  "flow.call_workflow",
]);

const visualTaskAudienceRowsSchema = z
  .array(
    z.object({
      id: z.string().trim().min(1).max(64),
      kind: z.enum(["user", "team"]),
      value: z.string().trim().max(1024),
      roles: z.array(z.string().trim().min(1).max(64)).max(8).optional(),
    }),
  )
  .max(50);

const visualMemberIdsSchema = z.array(z.string().trim().min(1).max(256)).max(50);

const visualAssignmentRuleSchema = z
  .object({
    id: z.string().trim().min(1).max(128),
    name: z.string().max(128),
    locales: visualTargetLocalesSchema,
    jobTypes: z.array(z.enum(["translate", "edit", "proofread"])).max(3),
    minSize: z.number().int().min(0).optional(),
    maxSize: z.number().int().min(0).optional(),
    dueWithinHours: z.number().int().min(0).max(8760).optional(),
    assigneeIds: visualMemberIdsSchema,
  })
  .refine(
    (rule) =>
      rule.minSize === undefined || rule.maxSize === undefined || rule.minSize <= rule.maxSize,
    { message: "min_size_above_max_size", path: ["maxSize"] },
  );

const visualSubworkflowFieldSchema = z.object({
  id: z.string().trim().min(1).max(128),
  name: z.string().trim().min(1).max(128),
  type: z.enum(["string", "number", "boolean", "object", "array", "unknown"]),
  required: z.boolean().optional(),
});

const visualSubworkflowFieldsSchema = z
  .array(visualSubworkflowFieldSchema)
  .max(32)
  .superRefine((fields, context) => {
    const ids = new Set<string>();
    const names = new Set<string>();

    for (const [index, field] of fields.entries()) {
      if (ids.has(field.id)) {
        context.addIssue({
          code: "custom",
          path: [index, "id"],
          message: "duplicate_subworkflow_field_id",
        });
      }
      if (names.has(field.name)) {
        context.addIssue({
          code: "custom",
          path: [index, "name"],
          message: "duplicate_subworkflow_field_name",
        });
      }
      ids.add(field.id);
      names.add(field.name);
    }
  });

const visualObjectFieldsSchema = z
  .array(
    z.object({
      id: z.string().trim().min(1).max(128),
      name: z.string().trim().min(1).max(128),
      type: z.enum(["string", "number", "boolean", "object", "array", "unknown"]),
      defaultValue: z.unknown().optional(),
    }),
  )
  .max(100)
  .superRefine((fields, context) => {
    const ids = new Set<string>();
    const names = new Set<string>();
    for (const [index, field] of fields.entries()) {
      if (ids.has(field.id)) {
        context.addIssue({
          code: "custom",
          path: [index, "id"],
          message: "duplicate_object_field_id",
        });
      }
      if (names.has(field.name)) {
        context.addIssue({
          code: "custom",
          path: [index, "name"],
          message: "duplicate_object_field_name",
        });
      }
      if (["__proto__", "prototype", "constructor"].includes(field.name)) {
        context.addIssue({
          code: "custom",
          path: [index, "name"],
          message: "unsafe_object_field_name",
        });
      }
      if (Object.hasOwn(field, "defaultValue")) {
        const value = field.defaultValue;
        const matchesType =
          field.type === "unknown" ||
          (field.type === "array"
            ? Array.isArray(value)
            : field.type === "object"
              ? value !== null && typeof value === "object" && !Array.isArray(value)
              : typeof value === field.type);
        if (!matchesType) {
          context.addIssue({
            code: "custom",
            path: [index, "defaultValue"],
            message: "invalid_object_field_default",
          });
        }
      }
      ids.add(field.id);
      names.add(field.name);
    }
  });

const visualObjectMergeInputsSchema = z
  .array(
    z.object({
      id: z.string().trim().min(1).max(128),
      name: z.string().trim().min(1).max(128),
    }),
  )
  .min(2)
  .max(32)
  .superRefine((inputs, context) => {
    const ids = new Set<string>();
    const names = new Set<string>();
    for (const [index, input] of inputs.entries()) {
      if (ids.has(input.id)) {
        context.addIssue({
          code: "custom",
          path: [index, "id"],
          message: "duplicate_object_input_id",
        });
      }
      if (names.has(input.name)) {
        context.addIssue({
          code: "custom",
          path: [index, "name"],
          message: "duplicate_object_input_name",
        });
      }
      ids.add(input.id);
      names.add(input.name);
    }
  });

const visualCoalesceInputsSchema = z
  .array(
    z.object({
      id: z.string().trim().min(1).max(128),
      name: z.string().trim().min(1).max(128),
      type: z.enum(["string", "number", "boolean", "object", "array", "unknown"]),
      defaultValue: z.unknown().optional(),
    }),
  )
  .min(2)
  .max(32)
  .superRefine((inputs, context) => {
    const ids = new Set<string>();
    const names = new Set<string>();
    for (const [index, input] of inputs.entries()) {
      if (ids.has(input.id)) {
        context.addIssue({
          code: "custom",
          path: [index, "id"],
          message: "duplicate_coalesce_input_id",
        });
      }
      if (names.has(input.name)) {
        context.addIssue({
          code: "custom",
          path: [index, "name"],
          message: "duplicate_coalesce_input_name",
        });
      }
      if (Object.hasOwn(input, "defaultValue")) {
        const value = input.defaultValue;
        const matches =
          input.type === "unknown" ||
          (input.type === "array"
            ? Array.isArray(value)
            : input.type === "object"
              ? value !== null && typeof value === "object" && !Array.isArray(value)
              : typeof value === input.type);
        if (!matches) {
          context.addIssue({
            code: "custom",
            path: [index, "defaultValue"],
            message: "invalid_coalesce_input_default",
          });
        }
      }
      ids.add(input.id);
      names.add(input.name);
    }
  });

const visualNodeConfigBaseSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("trigger.manual") }),
  z.object({
    kind: z.literal("trigger.scheduled"),
    schedule: visualWorkflowScheduleSchema,
  }),
  z.object({
    kind: z.literal("trigger.github"),
    githubInstallationRepositoryId: z.string().uuid(),
    branches: z.array(branchPatternSchema).min(1).max(32),
    events: z
      .array(z.enum(["push", "pull_request"]))
      .min(1)
      .max(2)
      .optional(),
  }),
  z.object({
    kind: z.literal("trigger.source_upload"),
    projectId: z.string().trim().min(1).max(128).optional(),
    uploads: z.enum(["new", "new_and_updated"]).optional(),
    pathSyntax: z.enum(["glob", "regex"]).optional(),
    // Whether each pattern can be used is a publish check, so a half-typed pattern still saves.
    pathPatterns: z
      .array(z.string().max(MAX_SOURCE_PATH_PATTERN_LENGTH))
      .max(MAX_SOURCE_PATH_PATTERNS)
      .optional(),
    startRun: z.enum(["file", "batch"]).optional(),
    skipUnchanged: z.boolean().optional(),
  }),
  z.object({
    kind: z.literal("trigger.webhook"),
    tokenVersion: z.number().int().min(1).max(1_000_000),
  }),
  z.object({
    kind: z.literal("trigger.job_changed"),
    projectId: z.string().trim().min(1).max(128).optional(),
    eventTypes: z
      .array(z.enum(JOB_CHANGE_EVENT_TYPES))
      .max(JOB_CHANGE_EVENT_TYPES.length)
      .optional(),
    jobKinds: z.array(z.enum(JOB_CHANGED_JOB_KINDS)).max(JOB_CHANGED_JOB_KINDS.length).optional(),
    toStatuses: z.array(z.enum(JOB_STATUSES)).max(JOB_STATUSES.length).optional(),
  }),
  z.object({
    kind: z.literal("action.http"),
    method: httpMethodSchema,
    idempotencyHeader: z
      .string()
      .regex(/^[A-Za-z0-9-]+$/)
      .max(128)
      .optional(),
    url: z.string().max(2048),
    headers: z.array(visualKeyValuePairSchema).max(32).optional(),
    queryParams: z.array(visualKeyValuePairSchema).max(32).optional(),
    body: z.string().max(100_000).optional(),
    bodyType: z.enum(["none", "json", "text"]).optional(),
    auth: httpAuthSchema.optional(),
    parseJsonBody: z.boolean().optional(),
    failOnHttpError: z.boolean().optional(),
    onError: visualNodeErrorBehaviorSchema.optional(),
  }),
  z.object({
    kind: z.literal("action.content_sync"),
    projectId: z.string().trim().max(128),
    provider: z.enum(WORKFLOW_SYNC_PROVIDERS),
    connectionId: z.string().trim().max(256),
    resourceKey: z.string().trim().max(512),
    providerFolder: z
      .string()
      .trim()
      .max(512)
      .regex(/^[^\\:*?"<>|]*$/, "invalid_folder_path"),
    projectFolder: z
      .string()
      .trim()
      .max(512)
      .regex(/^[^\\:*?"<>|]*$/, "invalid_folder_path"),
    branch: z.string().trim().max(256).optional(),
    pathTemplate: z.string().trim().max(512).optional(),
    commitMessage: z.string().trim().max(512).optional(),
    onError: visualNodeErrorBehaviorSchema.optional(),
  }),
  z.object({
    kind: z.literal("action.create_pull_request"),
    provider: z.enum(["github", "gitlab", "bitbucket"]),
    connectionId: z.string().trim().max(256),
    repositoryId: z.string().trim().max(256),
    repositoryFullName: z.string().trim().max(512),
    headRef: z.string().trim().max(256),
    baseRef: z.string().trim().max(256),
    changeReference: z.string().trim().max(512),
    title: z.string().trim().max(512),
    description: z.string().max(65_536),
    draft: z.boolean(),
    reviewers: z.string().max(8_192),
    labels: z.string().max(8_192),
    onError: visualNodeErrorBehaviorSchema.optional(),
  }),
  z.object({
    kind: z.literal("action.notify_slack"),
    // Empty until the person picks a channel; publish reports it as required.
    channelId: z.string().trim().max(64),
    message: z.string().max(4000),
    send: visualNotifySendSchema.optional(),
    replyInThread: z.boolean().optional(),
    onError: visualNodeErrorBehaviorSchema.optional(),
  }),
  z.object({
    kind: z.literal("action.notify_email"),
    provider: z.enum(EMAIL_PROVIDER_SLUGS).default("resend"),
    workosUserId: z.string().trim().min(1).max(128).optional(),
    from: z.string().max(320),
    // Empty until the person adds recipients; publish reports it as required.
    recipients: z.string().trim().max(4000),
    subject: z.string().max(1000),
    message: z.string().max(4000),
    send: visualNotifySendSchema.optional(),
    onError: visualNodeErrorBehaviorSchema.optional(),
  }),
  z.object({
    kind: z.literal("action.create_issue"),
    // Empty until the person picks a tracker; publishing asks for one.
    tracker: z.enum(["", ...VISUAL_ISSUE_TRACKERS]),
    destination: z.string().trim().max(256),
    title: z.string().max(1000),
    description: z.string().max(4000),
    priority: z.enum(["", ...VISUAL_ISSUE_PRIORITIES]),
    workosUserId: z.string().trim().min(1).max(128).optional(),
    onError: visualNodeErrorBehaviorSchema.optional(),
  }),
  z.object({
    kind: z.literal("action.machine_translate"),
    projectId: z.string().trim().max(128),
    sourceFileId: z.string().trim().max(256),
    targetLocales: visualTargetLocalesSchema,
    scope: visualWorkScopeSchema.optional(),
    useTranslationMemory: z.boolean().optional(),
    model: visualTranslationModelSchema.optional(),
    onError: visualNodeErrorBehaviorSchema.optional(),
  }),
  z.object({
    kind: z.literal("action.create_translation_job"),
    sourceKind: z.enum(["string", "file"]),
    projectId: z.string().trim().max(128),
    sourceText: z.string().max(100_000),
    sourceFileId: z.string().trim().max(256),
    sourceLocale: z.string().trim().max(32),
    targetLocales: visualTargetLocalesSchema,
    instructions: z.string().max(20_000),
    contextOverrides: z.string().max(20_000),
    onError: visualNodeErrorBehaviorSchema.optional(),
  }),
  z.object({
    kind: z.literal("action.create_task"),
    projectId: z.string().trim().max(128),
    sourceFileId: z.string().trim().max(256),
    targetLocales: visualTargetLocalesSchema,
    scope: visualWorkScopeSchema.optional(),
    split: visualWorkSplitSchema.optional(),
    rules: z.array(visualAssignmentRuleSchema).max(50).optional(),
    fallbackAssigneeIds: visualMemberIdsSchema.optional(),
    rulesStrategy: z.enum(["first", "round_robin", "least_busy"]).optional(),
    step: z.enum(["translate", "edit", "proofread"]),
    assigneeWorkosUserId: z.string().trim().max(256),
    title: z.string().max(256),
    dueAt: visualDueAtSchema,
    afterJobId: z.string().trim().max(256).optional(),
    dueInHours: visualDueInHoursSchema.optional(),
    assignmentMode: z.enum(["direct", "claim", "auto", "rules"]).optional(),
    assignTo: visualTaskAudienceRowsSchema.optional(),
    autoStrategy: z.enum(["first", "round_robin", "least_busy"]).optional(),
    differentReviewer: z.union([z.boolean(), z.enum(DIFFERENT_REVIEWER_MODES)]).optional(),
    excludeAssigneeIds: z.string().trim().max(1024).optional(),
    claimWithinHours: z
      .number()
      .int()
      .min(1)
      .max(24 * 30)
      .optional(),
    onError: visualNodeErrorBehaviorSchema.optional(),
  }),
  z.object({
    kind: z.literal("action.apply_job_template"),
    // Empty until the person picks a template; publish reports it as required.
    templateId: z.string().trim().max(128),
    templateRevision: z.number().int().min(1).optional(),
    projectId: z.string().trim().max(128),
    sourceFileId: z.string().trim().max(4096),
    targetLocales: visualTargetLocalesSchema,
    scope: visualWorkScopeSchema.optional(),
    afterJobId: z.string().trim().max(256).optional(),
    dueAt: visualDueAtSchema,
    stepAssignments: z
      .record(
        z.string().regex(/^[a-z0-9_]{1,32}$/),
        z.object({
          assignmentMode: z.enum(["direct", "claim", "auto"]),
          assigneeWorkosUserId: z.string().trim().max(256).optional(),
          assignTo: visualTaskAudienceRowsSchema.optional(),
          autoStrategy: z.enum(["first", "round_robin", "least_busy"]).optional(),
        }),
      )
      .optional(),
    onError: visualNodeErrorBehaviorSchema.optional(),
  }),
  z.object({
    kind: z.literal("action.check_progress"),
    projectId: z.string().trim().max(128),
    sourceFileId: z.string().trim().max(256),
    targetLocales: visualTargetLocalesSchema,
    scope: visualWorkScopeSchema.optional(),
    jobId: z.string().trim().max(256),
    onError: visualNodeErrorBehaviorSchema.optional(),
  }),
  z.object({
    kind: z.literal("action.run_qa"),
    mode: z.enum(["project", "inline"]).default("project"),
    projectId: z.string().trim().max(128),
    sourceFileId: z.string().trim().max(256).optional(),
    targetLocales: visualTargetLocalesSchema.optional(),
    scope: visualWorkScopeSchema.optional(),
    jobId: z.string().trim().max(256).optional(),
    source: z.string().max(100_000).default(""),
    translation: z.string().max(100_000).default(""),
    sourceLocale: z.string().trim().max(32).default(""),
    targetLocale: z.string().trim().max(32).default(""),
    projectPolicies: z.record(z.string(), z.unknown()).default({}),
    glossaryReferences: z.array(z.record(z.string(), z.unknown())).max(100).default([]),
    translationMemoryReferences: z.array(z.record(z.string(), z.unknown())).max(100).default([]),
    selectedChecks: z
      .array(z.enum(translationQaCheckTypes))
      .max(translationQaCheckTypes.length)
      .default([]),
    onError: visualNodeErrorBehaviorSchema.optional(),
  }),
  z.object({
    kind: z.literal("action.list_source_files"),
    projectId: z.string().trim().max(128),
    pathPrefix: z.string().trim().max(1024),
    onError: visualNodeErrorBehaviorSchema.optional(),
  }),
  z.object({
    kind: z.literal("action.promote_to_master_tm"),
    projectId: z.string().trim().max(128),
    targetLocale: z.string().trim().max(64),
    onError: visualNodeErrorBehaviorSchema.optional(),
  }),
  z.object({
    kind: z.literal("action.list_review_work"),
    projectId: z.string().trim().max(128),
    pathPrefix: z.string().trim().max(1024),
    onError: visualNodeErrorBehaviorSchema.optional(),
  }),
  z.object({
    kind: z.literal("action.translation_as_source"),
    jobId: z.string().trim().max(256),
    allowAnyProject: z.boolean().optional(),
    destinationProjectId: z.string().trim().max(128),
    onError: visualNodeErrorBehaviorSchema.optional(),
  }),
  z.object({
    kind: z.literal("action.find_string_context"),
    projectId: z.string().trim().max(256),
    sourcePath: z.string().trim().max(1024),
    branchName: z.string().trim().max(256),
    repositoryFullName: z.string().trim().max(256),
    refresh: z.boolean(),
    maxKeys: z.number().int().min(1).max(WORKFLOW_LIMITS.stringContextMaxKeys),
    onError: visualNodeErrorBehaviorSchema.optional(),
  }),
  z.object({
    kind: z.literal("action.file_read"),
    fileId: z.string().trim().max(256),
    encoding: z.enum(["utf-8", "base64"]),
  }),
  z.object({
    kind: z.literal("action.file_write"),
    content: z.string().max(7_000_000),
    filename: z.string().trim().max(512),
    contentType: z.string().trim().max(256),
    encoding: z.enum(["utf-8", "base64"]),
    locale: z.string().trim().max(64).optional(),
    sourceFileId: z.string().trim().max(256).optional(),
  }),
  z.object({
    kind: z.literal("action.file_convert"),
    fileId: z.string().trim().max(256),
    targetFormat: z.enum(["json", "yaml", "arb"]),
    filename: z.string().trim().max(512).optional(),
    locale: z.string().trim().max(64).optional(),
  }),
  z.object({
    kind: z.literal("action.update_job"),
    jobId: z.string().trim().max(256),
    expectedVersion: z.number().int().positive().max(2_147_483_647).optional(),
    expectedStatus: z.enum(JOB_STATUSES).optional(),
    transition: z.enum(JOB_STATUSES).optional(),
    assigneeWorkosUserId: z.string().trim().max(256),
    title: z.string().max(256),
    dueAt: visualDueAtSchema,
    dueInHours: visualDueInHoursSchema.optional(),
    outputs: z.unknown().optional(),
    errors: z.unknown().optional(),
    auditNote: z.string().trim().max(2_000).optional(),
    onError: visualNodeErrorBehaviorSchema.optional(),
  }),
  z.object({
    kind: z.literal("action.pick_assignee"),
    locale: visualTargetLocalesSchema,
    jobType: z.string().trim().max(256),
    size: z.string().trim().max(256),
    dueAt: z.string().trim().max(256),
    rules: z.array(visualAssignmentRuleSchema).max(50),
    fallbackAssigneeIds: visualMemberIdsSchema,
    excludeAssigneeIds: z.string().trim().max(1024).optional(),
    strategy: z.enum(["first", "round_robin", "least_busy"]),
    peopleSource: z.enum(["workspace", "crowdin"]).optional(),
    crowdinProjectId: visualCrowdinIdSchema.optional(),
    workosUserId: z.string().trim().min(1).max(128).optional(),
    onError: visualNodeErrorBehaviorSchema.optional(),
  }),
  z.object({
    kind: z.literal("action.crowdin_pre_translate"),
    crowdinProjectId: visualCrowdinIdSchema,
    fileIds: visualIdListSchema,
    languageIds: visualTargetLocalesSchema,
    method: z.enum(["tm", "mt", "ai"]),
    engineId: visualCrowdinIdSchema,
    aiPromptId: visualCrowdinIdSchema,
    workosUserId: z.string().trim().min(1).max(128).optional(),
    onError: visualNodeErrorBehaviorSchema.optional(),
  }),
  z.object({
    kind: z.literal("action.crowdin_create_task"),
    crowdinProjectId: visualCrowdinIdSchema,
    fileIds: visualIdListSchema,
    languageIds: visualTargetLocalesSchema,
    taskType: z.enum(["translate", "proofread"]),
    assigneeIds: visualIdListSchema,
    title: z.string().max(256),
    description: z.string().max(4000),
    dueAt: visualDueAtSchema,
    workosUserId: z.string().trim().min(1).max(128).optional(),
    onError: visualNodeErrorBehaviorSchema.optional(),
  }),
  z.object({
    kind: z.literal("action.crowdin_check_progress"),
    crowdinProjectId: visualCrowdinIdSchema,
    fileIds: visualIdListSchema,
    languageIds: visualTargetLocalesSchema,
    taskIds: visualIdListSchema,
    preTranslationId: z.string().trim().max(256),
    workosUserId: z.string().trim().min(1).max(128).optional(),
    onError: visualNodeErrorBehaviorSchema.optional(),
  }),
  z.object({
    kind: z.literal("action.tms_create_job"),
    provider: visualTmsProviderSchema,
    tmsProjectId: visualTmsIdSchema,
    sourceFileId: z.string().trim().max(256),
    languageIds: visualTargetLocalesSchema,
    title: z.string().max(256),
    description: z.string().max(1900),
    dueAt: visualDueAtSchema,
    assigneeIds: visualIdListSchema,
    workosUserId: z.string().trim().min(1).max(128).optional(),
    onError: visualNodeErrorBehaviorSchema.optional(),
  }),
  z.object({
    kind: z.literal("action.tms_check_progress"),
    provider: visualTmsProviderSchema,
    tmsProjectId: visualTmsIdSchema,
    jobIds: visualIdListSchema,
    workosUserId: z.string().trim().min(1).max(128).optional(),
    onError: visualNodeErrorBehaviorSchema.optional(),
  }),
  z.object({
    kind: z.literal("action.tms_get_translations"),
    provider: visualTmsProviderSchema,
    tmsProjectId: visualTmsIdSchema,
    jobIds: visualIdListSchema,
    sourceFileId: z.string().trim().max(256),
    languageIds: visualTargetLocalesSchema,
    importMode: z.enum(["needs_review", "approve_changed"]),
    workosUserId: z.string().trim().min(1).max(128).optional(),
    onError: visualNodeErrorBehaviorSchema.optional(),
  }),
  z.object({
    kind: z.literal("logic.if"),
    condition: z.string().max(2000),
  }),
  z.object({
    kind: z.literal("logic.switch"),
    expression: z.string().max(2000),
    cases: z
      .array(
        z.object({
          id: z
            .string()
            .trim()
            .min(1)
            .max(64)
            .refine((id) => id !== "default", { message: "Switch case id cannot be default." }),
          value: z.string().max(2000),
        }),
      )
      .min(1)
      .max(12)
      .superRefine((cases, ctx) => {
        const seen = new Set<string>();
        for (const [index, entry] of cases.entries()) {
          if (seen.has(entry.id)) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              message: "Switch case ids must be unique.",
              path: [index, "id"],
            });
          }
          seen.add(entry.id);
        }
      }),
  }),
  z.object({
    kind: z.literal("logic.set"),
    assignments: z.array(visualKeyValuePairSchema).max(32),
  }),
  z.object({
    kind: z.literal("logic.create_object"),
    fields: visualObjectFieldsSchema,
  }),
  z.object({
    kind: z.literal("logic.merge_objects"),
    inputs: visualObjectMergeInputsSchema,
    conflictPolicy: z.enum(["reject", "first_wins", "last_wins"]),
  }),
  z.object({
    kind: z.literal("logic.select_path"),
    path: z
      .array(
        z.union([
          z
            .string()
            .min(1)
            .max(256)
            .refine(
              (segment) => !["__proto__", "prototype", "constructor"].includes(segment),
              "unsafe_path_segment",
            ),
          z.number().int().nonnegative().max(1_000_000),
        ]),
      )
      .max(32),
    outputType: z.enum(["string", "number", "boolean", "object", "array", "unknown"]),
    missingBehavior: z.enum(["error", "optional", "default"]),
    defaultValue: z.unknown().optional(),
  }),
  z.object({
    kind: z.literal("logic.coalesce"),
    inputs: visualCoalesceInputsSchema,
    treatNullAsMissing: z.boolean(),
    treatEmptyStringAsMissing: z.boolean(),
    treatEmptyArrayAsMissing: z.boolean(),
    treatEmptyObjectAsMissing: z.boolean(),
  }),
  z
    .object({
      kind: z.literal("logic.compare"),
      operator: z.enum([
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
      ]),
      operands: z
        .array(
          z.object({
            id: z.string().uuid(),
            name: z.string().trim().min(1).max(128),
            type: z.enum(["string", "number", "boolean", "object", "array", "unknown"]),
          }),
        )
        .min(1)
        .max(12),
      locale: z.string().trim().min(1).max(64).refine(isValidIntlLocale).optional(),
      sensitivity: z.enum(["base", "accent", "case", "variant"]).optional(),
    })
    .superRefine((config, context) => {
      const expectedCount = config.operator === "not" ? 1 : 2;
      if (!["and", "or"].includes(config.operator) && config.operands.length !== expectedCount) {
        context.addIssue({
          code: "custom",
          path: ["operands"],
          message: "invalid_comparison_operand_count",
        });
      }
      if (["and", "or", "not"].includes(config.operator)) {
        config.operands.forEach((operand, index) => {
          if (operand.type !== "boolean") {
            context.addIssue({
              code: "custom",
              path: ["operands", index, "type"],
              message: "boolean_operator_requires_boolean_operands",
            });
          }
        });
      }
      const ids = new Set<string>();
      config.operands.forEach((operand, index) => {
        if (ids.has(operand.id)) {
          context.addIssue({
            code: "custom",
            path: ["operands", index, "id"],
            message: "duplicate_comparison_operand_id",
          });
        }
        ids.add(operand.id);
      });
      if (config.sensitivity && !config.locale) {
        context.addIssue({
          code: "custom",
          path: ["sensitivity"],
          message: "comparison_sensitivity_requires_locale",
        });
      }
    }),
  z.object({
    kind: z.literal("logic.json_parse"),
    text: z.string().max(1_000_000),
  }),
  z.object({
    kind: z.literal("logic.json_stringify"),
    value: z.unknown(),
  }),
  z.object({
    kind: z.literal("logic.schema_validate"),
    value: z.unknown(),
    schema: z.record(z.string(), z.unknown()),
  }),
  z
    .object({
      kind: z.literal("logic.text_template"),
      template: z.string().max(100_000),
      placeholders: z
        .array(
          z.object({
            id: z.string().uuid(),
            name: z
              .string()
              .trim()
              .min(1)
              .max(128)
              .refine(isValidTextPlaceholderName, { message: "invalid_text_placeholder_name" }),
            type: z.enum(["string", "number", "boolean", "object", "array", "unknown"]),
            missingBehavior: z.enum(["required", "optional", "fallback"]),
            fallback: z.string().max(20_000).optional(),
          }),
        )
        .max(32),
    })
    .superRefine((config, context) => {
      const ids = new Set<string>();
      const names = new Set<string>();
      config.placeholders.forEach((placeholder, index) => {
        if (ids.has(placeholder.id)) {
          context.addIssue({
            code: "custom",
            path: ["placeholders", index, "id"],
            message: "duplicate_text_placeholder_id",
          });
        }
        if (names.has(placeholder.name)) {
          context.addIssue({
            code: "custom",
            path: ["placeholders", index, "name"],
            message: "duplicate_text_placeholder_name",
          });
        }
        if (placeholder.missingBehavior === "fallback" && placeholder.fallback === undefined) {
          context.addIssue({
            code: "custom",
            path: ["placeholders", index, "fallback"],
            message: "text_placeholder_fallback_required",
          });
        }
        ids.add(placeholder.id);
        names.add(placeholder.name);
      });
      const parsed = parseTextTemplate(config.template);
      if (!parsed.valid) {
        context.addIssue({
          code: "custom",
          path: ["template"],
          message: "malformed_text_template",
        });
        return;
      }
      const used = new Set(parsed.placeholderNames);
      for (const name of used) {
        if (!names.has(name)) {
          context.addIssue({
            code: "custom",
            path: ["template"],
            message: "unknown_text_placeholder",
          });
        }
      }
      config.placeholders.forEach((placeholder, index) => {
        if (!used.has(placeholder.name)) {
          context.addIssue({
            code: "custom",
            path: ["placeholders", index, "name"],
            message: "unused_text_placeholder",
          });
        }
      });
    }),
  z
    .object({
      kind: z.literal("logic.concatenate"),
      segments: z
        .array(
          z.discriminatedUnion("kind", [
            z.object({
              id: z.string().uuid(),
              kind: z.literal("literal"),
              value: z.string().max(20_000),
            }),
            z.object({
              id: z.string().uuid(),
              kind: z.literal("input"),
              name: z.string().trim().min(1).max(128),
              type: z.enum(["string", "number", "boolean", "object", "array", "unknown"]),
              missingBehavior: z.enum(["required", "optional", "fallback"]),
              fallback: z.string().max(20_000).optional(),
            }),
          ]),
        )
        .min(1)
        .max(32),
      separator: z.string().max(1_000),
    })
    .superRefine((config, context) => {
      const ids = new Set<string>();
      const names = new Set<string>();
      config.segments.forEach((segment, index) => {
        if (ids.has(segment.id)) {
          context.addIssue({
            code: "custom",
            path: ["segments", index, "id"],
            message: "duplicate_concatenate_segment_id",
          });
        }
        if (segment.kind === "input") {
          if (names.has(segment.name)) {
            context.addIssue({
              code: "custom",
              path: ["segments", index, "name"],
              message: "duplicate_concatenate_input_name",
            });
          }
          names.add(segment.name);
        }
        if (
          segment.kind === "input" &&
          segment.missingBehavior === "fallback" &&
          segment.fallback === undefined
        ) {
          context.addIssue({
            code: "custom",
            path: ["segments", index, "fallback"],
            message: "concatenate_segment_fallback_required",
          });
        }
        ids.add(segment.id);
      });
    }),
  z.object({
    kind: z.literal("ai.agent"),
    prompt: z.string().max(20_000),
    instructions: z.string().max(VISUAL_AI_AGENT_INSTRUCTIONS_MAX_LENGTH).optional(),
    skillIds: z
      .array(z.string().refine(isVisualAiAgentSkillId, "ai_agent_skill_not_supported"))
      .max(VISUAL_AI_AGENT_SKILLS.length)
      .optional(),
    tools: z
      .array(z.enum(VISUAL_AI_AGENT_TOOL_IDS))
      .max(VISUAL_AI_AGENT_TOOL_IDS.length)
      .optional(),
    githubInstallationRepositoryId: z.string().max(200).optional(),
    githubRef: z.string().max(500).optional(),
    onError: visualNodeErrorBehaviorSchema.optional(),
  }),
  z
    .object({
      kind: z.literal("ai.decide"),
      inputs: z.array(visualDecideInputSchema).max(VISUAL_DECIDE_LIMITS.inputs),
      questions: z.array(visualDecideQuestionSchema).min(1).max(VISUAL_DECIDE_LIMITS.questions),
      branchOn: z.string().trim().min(1).max(VISUAL_DECIDE_LIMITS.idLength).optional(),
      onError: visualNodeErrorBehaviorSchema.optional(),
    })
    .superRefine(refineVisualDecideConfig),
  z.object({
    kind: z.literal("logic.for_each"),
    collection: z.string().max(2000),
  }),
  z
    .object({
      kind: z.literal("logic.array_transform"),
      operation: z.enum(["filter", "map", "reduce", "find"]),
      collection: z.string().max(2000),
      itemType: z.enum(["string", "number", "boolean", "object", "array", "unknown"]),
      resultType: z.enum(["string", "number", "boolean", "object", "array", "unknown"]),
      initialValue: z.unknown().optional(),
    })
    .superRefine((config, context) => {
      if (config.operation === "reduce" && config.initialValue === undefined) {
        context.addIssue({
          code: "custom",
          path: ["initialValue"],
          message: "array_reduce_requires_initial_value",
        });
      }
    }),
  z.object({
    kind: z.literal("logic.retry"),
    maxAttempts: z.number().int().min(1).max(10).optional(),
    initialDelayMs: z.number().int().min(0).max(3_600_000).optional(),
    backoffMultiplier: z.number().min(1).max(10).optional(),
    jitter: z.boolean().optional(),
    retryableErrorCodes: z.array(z.string().trim().min(1).max(64)).max(32).optional(),
    acknowledgeDuplicateRisk: z.boolean().optional(),
  }),
  z.object({
    kind: z.literal("flow.human_approval"),
    reviewerType: z.enum(["user", "team"]),
    reviewerId: z.string().trim().max(256),
    prompt: z.string().max(4_000),
    artifactReference: z.string().trim().max(512).optional(),
    jobReference: z.string().trim().max(256).optional(),
    deadline: z.string().datetime({ offset: true }).optional(),
    dueInHours: visualDueInHoursSchema.optional(),
  }),
  z
    .object({
      kind: z.literal("flow.wait"),
      mode: z.enum(["duration", "timestamp", "condition"]),
      durationMs: z.number().int().min(0).max(31_536_000_000).optional(),
      timestamp: z.string().datetime({ offset: true }).optional(),
      condition: z.string().trim().min(1).max(2_000).optional(),
      pollingIntervalMs: z.number().int().min(1_000).max(3_600_000).optional(),
      timeoutMs: z.number().int().min(1_000).max(31_536_000_000).optional(),
    })
    .superRefine((config, context) => {
      if (config.mode === "duration" && config.durationMs === undefined) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["durationMs"],
          message: "Duration is required when wait mode is duration.",
        });
      }

      if (config.mode === "timestamp" && config.timestamp === undefined) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["timestamp"],
          message: "Timestamp is required when wait mode is timestamp.",
        });
      }

      if (config.mode === "condition") {
        if (config.condition === undefined) {
          context.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["condition"],
            message: "Condition is required when wait mode is condition.",
          });
        }

        if (config.pollingIntervalMs === undefined) {
          context.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["pollingIntervalMs"],
            message: "Polling interval is required when wait mode is condition.",
          });
        }

        if (config.timeoutMs === undefined) {
          context.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["timeoutMs"],
            message: "Timeout is required when wait mode is condition.",
          });
        }
      }
    }),
  z.object({
    kind: z.literal("flow.stop"),
    outcome: z.enum(["completed", "cancelled"]),
    reason: z.string().trim().min(1).max(500).optional(),
  }),
  z.object({
    kind: z.literal("flow.return"),
    outputs: z
      .array(
        z.object({
          id: z.string().trim().min(1).max(128),
          name: z
            .string()
            .trim()
            .min(1)
            .max(128)
            .regex(/^[A-Za-z_][A-Za-z0-9_]*$/, "invalid_return_output_name"),
          type: z.enum(["string", "number", "boolean", "object", "array", "unknown"]),
        }),
      )
      .max(32)
      .superRefine((outputs, context) => {
        const ids = new Set<string>();
        const names = new Set<string>();

        for (const [index, output] of outputs.entries()) {
          if (ids.has(output.id)) {
            context.addIssue({
              code: "custom",
              path: [index, "id"],
              message: "duplicate_return_output_id",
            });
          }
          if (names.has(output.name)) {
            context.addIssue({
              code: "custom",
              path: [index, "name"],
              message: "duplicate_return_output_name",
            });
          }
          ids.add(output.id);
          names.add(output.name);
        }
      }),
  }),
  z.object({
    kind: z.literal("flow.fail"),
    errorCode: z
      .string()
      .trim()
      .min(1)
      .max(64)
      .regex(/^[A-Z][A-Z0-9_]*$/, "invalid_workflow_error_code"),
    message: z.string().trim().min(1).max(500),
  }),
  z.object({
    kind: z.literal("logic.merge"),
    mode: z.enum(["all", "any", "first_success"]),
    inputs: z
      .array(
        z.object({
          id: z.string().trim().min(1).max(128),
          name: z.string().trim().min(1).max(128),
        }),
      )
      .min(2)
      .max(32)
      .superRefine((inputs, context) => {
        const ids = new Set<string>();

        for (const [index, input] of inputs.entries()) {
          if (ids.has(input.id)) {
            context.addIssue({
              code: "custom",
              path: [index, "id"],
              message: "duplicate_merge_input_id",
            });
          }

          ids.add(input.id);
        }
      }),
    timeoutMs: z.number().int().positive().max(86_400_000).optional(),
  }),
  z.object({
    kind: z.literal("logic.sequence"),
    outputs: z
      .array(
        z.object({
          id: z.string().trim().min(1).max(128),
          label: z.string().trim().min(1).max(128),
        }),
      )
      .max(32)
      .superRefine((outputs, context) => {
        const ids = new Set<string>();

        for (const [index, output] of outputs.entries()) {
          if (ids.has(output.id)) {
            context.addIssue({
              code: "custom",
              path: [index, "id"],
              message: "duplicate_sequence_output_id",
            });
          }

          ids.add(output.id);
        }
      }),
  }),
  z.object({ kind: z.literal("logic.try_catch") }),
  z.object({
    kind: z.literal("flow.call_workflow"),
    workflowId: z.string().uuid(),
    version: z.number().int().positive(),
    inputFields: visualSubworkflowFieldsSchema,
    outputFields: visualSubworkflowFieldsSchema,
    onError: visualNodeErrorBehaviorSchema.optional(),
  }),
]);

export const visualNodeConfigSchema = visualNodeConfigBaseSchema.superRefine((config, context) => {
  if (config.kind === "ai.agent") {
    const tools = config.tools ?? [];
    if (new Set(tools).size !== tools.length) {
      context.addIssue({ code: "custom", path: ["tools"], message: "ai_agent_tools_duplicate" });
    }
    if (hasConflictingVisualAiAgentTools(tools)) {
      context.addIssue({ code: "custom", path: ["tools"], message: "ai_agent_tools_conflict" });
    }
    // A skill runs on its tools, so it cannot be added without them.
    if (missingVisualAiAgentSkillTools(config.skillIds ?? [], tools).length > 0) {
      context.addIssue({
        code: "custom",
        path: ["skillIds"],
        message: "ai_agent_skill_tools_required",
      });
    }
    return;
  }
  if (config.kind !== "logic.select_path") return;

  const hasDefault = Object.hasOwn(config, "defaultValue");
  if (config.missingBehavior === "default" && !hasDefault) {
    context.addIssue({
      code: "custom",
      path: ["defaultValue"],
      message: "missing_path_default",
    });
    return;
  }
  if (config.missingBehavior !== "default" && hasDefault) {
    context.addIssue({
      code: "custom",
      path: ["defaultValue"],
      message: "unexpected_path_default",
    });
    return;
  }
  if (!hasDefault || config.outputType === "unknown") return;

  const matchesType =
    config.outputType === "array"
      ? Array.isArray(config.defaultValue)
      : config.outputType === "object"
        ? config.defaultValue !== null &&
          typeof config.defaultValue === "object" &&
          !Array.isArray(config.defaultValue)
        : typeof config.defaultValue === config.outputType;
  if (!matchesType) {
    context.addIssue({
      code: "custom",
      path: ["defaultValue"],
      message: "incompatible_path_default",
    });
  }
});

export const workflowBindingSchema = z.intersection(
  z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("literal"), value: z.unknown() }),
    z.object({
      kind: z.literal("reference"),
      nodeId: z.string().min(1),
      path: z.array(z.union([z.string(), z.number().int().nonnegative()])).max(32),
    }),
    z.object({ kind: z.literal("template"), template: z.string().max(100000) }),
    z.object({ kind: z.literal("secret"), credentialId: z.string().uuid() }),
  ]),
  z.object({ optional: z.boolean().optional(), fallback: z.unknown().optional() }),
);
const visualWorkflowNodeSchema = z
  .object({
    id: z.string().trim().min(1).max(128),
    type: visualCatalogTypeSchema,
    config: visualNodeConfigSchema,
    inputs: z.record(z.string(), workflowBindingSchema).optional(),
    outputFields: z
      .array(
        z.object({
          path: z.string().min(1),
          type: z.enum(["string", "number", "boolean", "object", "array", "unknown"]),
          optional: z.boolean().optional(),
        }),
      )
      .max(100)
      .optional(),
    bodyNodeIds: z.array(z.string()).max(200).optional(),
    collect: z.record(z.string(), workflowBindingSchema).optional(),
  })
  .strict()
  .superRefine((node, ctx) => {
    if (node.type !== node.config.kind) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `Node type ${node.type} must match config kind ${node.config.kind}.`,
        path: ["config", "kind"],
      });
    }
  });

const visualWorkflowEdgeSchema = z
  .object({
    id: z.string().trim().min(1).max(128),
    source: z.string().trim().min(1).max(128),
    target: z.string().trim().min(1).max(128),
    sourceHandle: z.string().max(64).nullable(),
    targetHandle: z.string().max(64).nullable(),
  })
  .strict();

const visualWorkflowV3EdgeBaseSchema = z.object({
  id: z.string().trim().min(1).max(128),
  source: z.string().trim().min(1).max(128),
  target: z.string().trim().min(1).max(128),
  sourcePortId: z.string().trim().min(1).max(128),
  targetPortId: z.string().trim().min(1).max(128),
});

export const visualWorkflowV3EdgeSchema = z.discriminatedUnion("kind", [
  visualWorkflowV3EdgeBaseSchema.extend({ kind: z.literal("execution") }).strict(),
  visualWorkflowV3EdgeBaseSchema.extend({ kind: z.literal("data") }).strict(),
]);

export const visualWorkflowDefinitionSchema = z
  .object({
    schemaVersion: z.literal(VISUAL_WORKFLOW_SCHEMA_VERSION),
    name: z.string().trim().min(1).max(120),
    nodes: z.array(visualWorkflowNodeSchema).max(200),
    edges: z.array(visualWorkflowEdgeSchema).max(400),
    editor: z
      .object({
        positions: z.record(
          z.string(),
          z.object({ x: z.number().finite(), y: z.number().finite() }),
        ),
      })
      .strict(),
  })
  .strict();

export const visualWorkflowV3DefinitionSchema = visualWorkflowDefinitionSchema.extend({
  schemaVersion: z.literal(VISUAL_WORKFLOW_SCHEMA_V3_VERSION),
  edges: z.array(visualWorkflowV3EdgeSchema).max(400),
});

export type VisualWorkflowDefinitionInput = z.infer<typeof visualWorkflowDefinitionSchema>;
