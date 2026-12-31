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
import type { Edge, Node } from "@xyflow/react";
import type { DifferentReviewer } from "@/lib/projects/jobs/different-reviewer";

import type { LlmProvider } from "@/lib/database/types";
import type { MachineTranslationChoice } from "@/lib/providers/shared/model-preferences";
import type { EmailProviderSlug } from "@/lib/email/constants";
import type { TranslationQaCheckType } from "@/packages/qa/setting-checks/qa-check";

import type { VisualAiAgentToolId } from "../catalog/ai-agent-tools";
import type { SourcePathMatchSyntax } from "../dispatch/source-path-filter";
import type { VisualDecideConfig } from "./decide-config";
import {
  JOB_KINDS,
  type JobChangeEventType,
  type JobKind,
  type JobStatus,
} from "@/lib/job-change-events/job-change-events-contract";

export const VISUAL_WORKFLOW_SCHEMA_VERSION = 2 as const;
export const VISUAL_WORKFLOW_SCHEMA_V3_VERSION = 3 as const;

export type VisualCatalogType =
  | "trigger.manual"
  | "trigger.scheduled"
  | "trigger.github"
  | "trigger.source_upload"
  | "trigger.webhook"
  | "trigger.job_changed"
  | "action.http"
  | "action.content_sync"
  | "action.create_pull_request"
  | "action.notify_slack"
  | "action.notify_email"
  | "action.create_issue"
  | "action.machine_translate"
  | "action.create_translation_job"
  | "action.create_task"
  | "action.apply_job_template"
  | "action.check_progress"
  | "action.run_qa"
  | "action.list_source_files"
  | "action.promote_to_master_tm"
  | "action.list_review_work"
  | "action.translation_as_source"
  | "action.find_string_context"
  | "action.file_read"
  | "action.file_write"
  | "action.file_convert"
  | "action.update_job"
  | "action.pick_assignee"
  | "action.crowdin_pre_translate"
  | "action.crowdin_create_task"
  | "action.crowdin_check_progress"
  | "action.tms_create_job"
  | "action.tms_check_progress"
  | "action.tms_get_translations"
  | "logic.if"
  | "logic.switch"
  | "logic.set"
  | "logic.create_object"
  | "logic.merge_objects"
  | "logic.select_path"
  | "logic.coalesce"
  | "logic.compare"
  | "logic.json_parse"
  | "logic.json_stringify"
  | "logic.schema_validate"
  | "logic.text_template"
  | "logic.concatenate"
  | "ai.agent"
  | "ai.decide"
  | "logic.for_each"
  | "logic.array_transform"
  | "logic.retry"
  | "flow.human_approval"
  | "flow.wait"
  | "flow.stop"
  | "flow.return"
  | "flow.fail"
  | "logic.merge"
  | "logic.sequence"
  | "logic.try_catch"
  | "flow.call_workflow";

export type VisualCatalogCategory = "trigger" | "action" | "localization" | "logic" | "ai" | "flow";

export type VisualTextMissingBehavior = "required" | "optional" | "fallback";

export type VisualTextTemplatePlaceholder = {
  id: string;
  name: string;
  type: WorkflowValueType;
  missingBehavior: VisualTextMissingBehavior;
  fallback?: string;
};

export type VisualConcatenateSegment =
  | { id: string; kind: "literal"; value: string }
  | {
      id: string;
      kind: "input";
      name: string;
      type: WorkflowValueType;
      missingBehavior: VisualTextMissingBehavior;
      fallback?: string;
    };

/** Who works on a human task: translating from scratch, post-editing a draft, or proofreading. */
export type VisualTaskStep = "translate" | "edit" | "proofread";

/**
 * The kinds a Job changed trigger can pick: the stored job kinds, and post-edit tasks as a kind of
 * their own. A post-edit task is stored as a proofread job, so here `proofread` means every other
 * proofread job.
 */
export type VisualJobChangedJobKind = JobKind | "post_edit";
export const JOB_CHANGED_JOB_KINDS: readonly VisualJobChangedJobKind[] = JOB_KINDS.flatMap(
  (kind): VisualJobChangedJobKind[] => (kind === "proofread" ? ["post_edit", kind] : [kind]),
);

export type VisualCrowdinTaskType = "translate" | "proofread";

/** The TMSs the provider-neutral TMS steps work with. Crowdin has steps of its own. */
/** Where a Create Linear or Jira issue step can create one. */
export const VISUAL_ISSUE_TRACKERS = ["linear", "jira"] as const;
export type VisualIssueTracker = (typeof VISUAL_ISSUE_TRACKERS)[number];

export const VISUAL_ISSUE_PRIORITIES = ["urgent", "high", "medium", "low"] as const;
export type VisualIssuePriority = (typeof VISUAL_ISSUE_PRIORITIES)[number];

export const VISUAL_TMS_PROVIDERS = ["smartling", "phrase", "lokalise"] as const;
export type VisualTmsProvider = (typeof VISUAL_TMS_PROVIDERS)[number];

/** Translations brought back go to review, or the ones that changed are approved. */
export type VisualTmsImportMode = "needs_review" | "approve_changed";

export type VisualComparisonOperator =
  | "equal"
  | "not_equal"
  | "greater_than"
  | "greater_than_or_equal"
  | "less_than"
  | "less_than_or_equal"
  | "contains"
  | "starts_with"
  | "ends_with"
  | "and"
  | "or"
  | "not";

export type VisualComparisonOperand = {
  id: string;
  name: string;
  type: WorkflowValueType;
};

export type VisualArrayTransformOperation = "filter" | "map" | "reduce" | "find";

/**
 * How Pick assignee chooses among the people of the matched rule: the first one listed, each in
 * turn across runs, or whoever has the fewest open jobs.
 */
/**
 * What a translate step runs with: a model of a provider the workspace has its own key for, such as
 * Anthropic's claude-sonnet-5, or a machine translation engine. A model without a source is read as
 * the workspace's own key, so an engine stores its source.
 */
export type VisualTranslationModel =
  | { provider: LlmProvider; id: string }
  | MachineTranslationChoice;

export type VisualAssignmentStrategy = "first" | "round_robin" | "least_busy";

export type VisualAssigneeSource = "workspace" | "crowdin";

/**
 * One row of **Assign to** on **Assign task**: a person (a WorkOS user id) or a team, fixed or
 * from a template, narrowed to some workspace roles when `roles` is not empty. A template may give
 * several ids, such as a list from **Pick assignee** or a trigger.
 */
export type VisualTaskAudienceRow = {
  id: string;
  kind: "user" | "team";
  value: string;
  roles?: string[];
};

/**
 * What a localisation step works on: some files, in some languages, some of their strings. The
 * three parts are joined by "and". A step without a scope reads its older `sourceFileId` and
 * `targetLocales` settings instead.
 */
export type VisualWorkScopeFiles =
  /** The files the trigger gave: the files of the sync or upload, or the one uploaded file. */
  | { mode: "trigger" }
  /** The files an earlier step worked on, as that step resolved them. */
  | { mode: "step"; nodeId: string }
  | { mode: "patterns"; syntax?: SourcePathMatchSyntax; patterns: string[] }
  /** Stored file ids, as the files list returns them. */
  | { mode: "picked"; sourceFileIds: string[] }
  | { mode: "project" }
  /** A template giving one file id or a list of them. */
  | { mode: "value"; template: string };

export type VisualWorkScopeLanguages =
  | { mode: "project" }
  | { mode: "only"; locales: string[] }
  | { mode: "except"; locales: string[] }
  /** A workspace language group, or every project language outside it. */
  | { mode: "group"; groupId: string }
  | { mode: "except_group"; groupId: string }
  /** A template giving one locale or a list of them. */
  | { mode: "value"; template: string };

export type VisualWorkScopeStringState = "all" | "untranslated" | "unapproved";

export type VisualWorkScopeStrings = {
  /** Untranslated or not approved in at least one of the scope's languages. */
  state: VisualWorkScopeStringState;
  /** Only strings the trigger's sync or upload added or changed. */
  changedInBatch?: boolean;
  /** Only strings carrying every one of these tags. */
  tags?: string[];
  /** Only strings with one of these key names. */
  keys?: string[];
};

export type VisualWorkScope = {
  files: VisualWorkScopeFiles;
  languages: VisualWorkScopeLanguages;
  strings: VisualWorkScopeStrings;
};

/** How a step divides its scope into separate jobs or tasks. */
export type VisualWorkSplit = "language" | "file" | "file_and_language" | "all";

/** When a notification step sends: at once, or gathered with other runs of the same step. */
export type VisualNotifySend =
  | { mode: "each" }
  /** One message for the runs of this step within `minutes` of the first. */
  | { mode: "gather"; minutes: number }
  | { mode: "hourly" }
  /** Once a day at this hour, UTC. */
  | { mode: "daily"; hourUtc: number };

/** Whether a Source upload trigger starts one run per file or one per sync or upload. */
export type VisualSourceUploadStartRun = "file" | "batch";

/**
 * Who does one step of a job template on a run of **Apply job template**: the same **Assign to**
 * settings as **Assign task**. A person may be a template, such as Pick assignee's `assigneeId`.
 */
export type VisualJobTemplateStepAssignment = {
  assignmentMode: "direct" | "claim" | "auto";
  /** With `direct`: a WorkOS user id or a template. */
  assigneeWorkosUserId?: string;
  /** With `claim` or `auto`: the people and teams the task is for. */
  assignTo?: VisualTaskAudienceRow[];
  /** With `auto`: how the person is picked; least busy when empty. */
  autoStrategy?: VisualAssignmentStrategy;
};

/** One row of Pick assignee's rule table. An empty condition matches any value. */
export type VisualAssignmentRule = {
  id: string;
  name: string;
  /** Comma-separated locales; a language alone ("fr") also matches its regions ("fr-CA"). */
  locales: string;
  jobTypes: VisualTaskStep[];
  minSize?: number;
  maxSize?: number;
  /** Matches work due within this many hours from the run, or already overdue. */
  dueWithinHours?: number;
  /** WorkOS ids of workspace members, or Crowdin user ids when the step routes to Crowdin people. */
  assigneeIds: string[];
};

/** Pre-translates with translation memory, a machine translation engine, or an AI prompt. */
export type VisualCrowdinPreTranslateMethod = "tm" | "mt" | "ai";

export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export type HttpBodyType = "none" | "json" | "text";

export type HttpAuthType = "none" | "bearer" | "api_key";

export type VisualNodeErrorBehavior = "stop" | "continue" | "branch";

export type VisualKeyValuePair = {
  key: string;
  value: string;
};

export type VisualWorkflowScheduleCadence = "hourly" | "daily" | "weekly";

export type VisualWorkflowGithubTriggerEvent = "push" | "pull_request";

/** Which uploads start a Source upload workflow. */
export type VisualSourceUploadScope = "new" | "new_and_updated";

export type VisualWorkflowSourceUploadTriggerConfig = {
  kind: "trigger.source_upload";
  /** Only uploads to this project; every project when unset. */
  projectId?: string;
  /** Every new version of a file (the default), or only files uploaded for the first time. */
  uploads?: VisualSourceUploadScope;
  /** How `pathPatterns` are read; glob when unset. */
  pathSyntax?: SourcePathMatchSyntax;
  /** Only files whose path matches one of these; every file when unset or empty. */
  pathPatterns?: string[];
  /**
   * `batch` starts one run for all the files a sync or upload brought; `file` (the default, and
   * what workflows saved before this setting keep) starts one run per file.
   */
  startRun?: VisualSourceUploadStartRun;
  /** With `batch`: leave out files whose content is the same as their previous version. */
  skipUnchanged?: boolean;
};

export type VisualWorkflowJobChangedTriggerConfig = {
  kind: "trigger.job_changed";
  /** Only jobs in this project; every project when unset. */
  projectId?: string;
  /** Which job changes start a run; every change when unset or empty. */
  eventTypes?: JobChangeEventType[];
  /** Only jobs of these kinds; every kind when unset or empty. */
  jobKinds?: VisualJobChangedJobKind[];
  /** Only changes that leave the job in one of these statuses; any status when unset or empty. */
  toStatuses?: JobStatus[];
};

export type VisualWorkflowScheduleConfig = {
  cadence: VisualWorkflowScheduleCadence;
  hourUtc?: number;
  dayOfWeek?: number;
  timezone?: string;
};

export type MockNodeRunStatus =
  | "idle"
  | "running"
  | "succeeded"
  | "failed"
  | "skipped"
  | "blocked"
  | "cancelled"
  | "handled_error"
  | "needs_attention";
export type WorkflowValueType = "string" | "number" | "boolean" | "object" | "array" | "unknown";
export type VisualSelectPathSegment = string | number;
export type VisualSelectPathMissingBehavior = "error" | "optional" | "default";
export type WorkflowBinding = (
  | { kind: "literal"; value: unknown }
  | { kind: "reference"; nodeId: string; path: (string | number)[] }
  | { kind: "template"; template: string }
  | { kind: "secret"; credentialId: string }
) & { optional?: boolean; fallback?: unknown };
export type WorkflowOutputField = { path: string; type: WorkflowValueType; optional?: boolean };
export type WorkflowNodeContract = {
  inputs?: Record<string, WorkflowBinding>;
  outputFields?: WorkflowOutputField[];
  bodyNodeIds?: string[];
  collect?: Record<string, WorkflowBinding>;
};

export type VisualNodeConfig =
  | { kind: "trigger.manual" }
  | { kind: "trigger.scheduled"; schedule: VisualWorkflowScheduleConfig }
  | {
      kind: "trigger.github";
      githubInstallationRepositoryId: string;
      branches: string[];
      events?: VisualWorkflowGithubTriggerEvent[];
    }
  | VisualWorkflowSourceUploadTriggerConfig
  | {
      kind: "trigger.webhook";
      /** Part of the signed webhook token; raising it invalidates every URL handed out before. */
      tokenVersion: number;
    }
  | VisualWorkflowJobChangedTriggerConfig
  | {
      kind: "action.http";
      method: HttpMethod;
      idempotencyHeader?: string;
      url: string;
      headers?: VisualKeyValuePair[];
      queryParams?: VisualKeyValuePair[];
      body?: string;
      bodyType?: HttpBodyType;
      auth?: {
        type: HttpAuthType;
        token?: string;
        credentialId?: string;
        headerName?: string;
      };
      parseJsonBody?: boolean;
      failOnHttpError?: boolean;
      onError?: VisualNodeErrorBehavior;
    }
  | {
      kind: "action.content_sync";
      projectId: string;
      provider: "github" | "gitlab" | "bitbucket" | "contentful" | "intercom";
      connectionId: string;
      resourceKey: string;
      providerFolder: string;
      projectFolder: string;
      /** Git providers: the branch to read; the default branch when empty. */
      branch?: string;
      /** Git providers: where each language's files sit, with `{{locale}}` for the code. */
      pathTemplate?: string;
      /** Git providers: the message of the step's commits and pull requests; ours when empty. */
      commitMessage?: string;
      onError?: VisualNodeErrorBehavior;
    }
  | {
      kind: "action.create_pull_request";
      provider: "github" | "gitlab" | "bitbucket";
      /** Workspace-owned connection or installation selected for the provider. */
      connectionId: string;
      /** Stable provider or internal repository identifier. */
      repositoryId: string;
      /** Provider-qualified repository path used for display and API routing. */
      repositoryFullName: string;
      headRef: string;
      baseRef: string;
      /** Commit, prepared change, or branch revision that the head ref must contain. */
      changeReference: string;
      title: string;
      description: string;
      draft: boolean;
      /** Comma-separated provider usernames or stable reviewer identifiers. */
      reviewers: string;
      /** Comma-separated provider label names. */
      labels: string;
      onError?: VisualNodeErrorBehavior;
    }
  | {
      kind: "action.notify_slack";
      channelId: string;
      message: string;
      /** When the message is sent; each run when unset. */
      send?: VisualNotifySend;
      /** Post as a reply to the first message this run sent to the channel. */
      replyInThread?: boolean;
      onError?: VisualNodeErrorBehavior;
    }
  | {
      kind: "action.notify_email";
      provider: EmailProviderSlug;
      workosUserId?: string;
      from: string;
      recipients: string;
      subject: string;
      message: string;
      /** When the email is sent; each run when unset. */
      send?: VisualNotifySend;
      onError?: VisualNodeErrorBehavior;
    }
  | {
      kind: "action.create_issue";
      /** Empty until the person picks one; publishing asks for it. */
      tracker: VisualIssueTracker | "";
      /**
       * A Linear team by its ID or key, or a Jira project as `<site ID>:<project ID>` or its key.
       */
      destination: string;
      title: string;
      description: string;
      /** Empty leaves the priority to the tracker. */
      priority: VisualIssuePriority | "";
      /** Whose Linear or Jira account the step uses; set by the server when the workflow is saved. */
      workosUserId?: string;
      onError?: VisualNodeErrorBehavior;
    }
  | {
      kind: "action.machine_translate";
      projectId: string;
      sourceFileId: string;
      /** Comma-separated locales; empty means every target locale of the project. */
      targetLocales: string;
      /** What to translate; replaces `sourceFileId` and `targetLocales` when set. */
      scope?: VisualWorkScope;
      useTranslationMemory?: boolean;
      /** The model to translate with, from a provider the workspace has a key for; unset uses the workspace default. */
      model?: VisualTranslationModel;
      onError?: VisualNodeErrorBehavior;
    }
  | {
      kind: "action.create_translation_job";
      sourceKind: "string" | "file";
      projectId: string;
      sourceText: string;
      sourceFileId: string;
      sourceLocale: string;
      /** Comma-separated locales. */
      targetLocales: string;
      instructions: string;
      /** JSON or a template that resolves to structured job context. */
      contextOverrides: string;
      onError?: VisualNodeErrorBehavior;
    }
  | {
      kind: "action.create_task";
      projectId: string;
      sourceFileId: string;
      /** Comma-separated locales; empty means every target locale of the project. */
      targetLocales: string;
      /** What the tasks cover; replaces `sourceFileId` and `targetLocales` when set. */
      scope?: VisualWorkScope;
      /** With `scope`: one task per language (the default), per file, per both, or one for all. */
      split?: VisualWorkSplit;
      /** With `assignmentMode: "rules"`: checked top to bottom for each task's language. */
      rules?: VisualAssignmentRule[];
      /** With `rules`: the people when no rule matches. */
      fallbackAssigneeIds?: string[];
      /** With `rules`: how one of a rule's people is picked; least busy when empty. */
      rulesStrategy?: VisualAssignmentStrategy;
      step: VisualTaskStep;
      assigneeWorkosUserId: string;
      title: string;
      /** ISO date or a template; empty means no due date. */
      dueAt?: string;
      /** A job id or a template; the task waits until that job is marked done. */
      afterJobId?: string;
      /** Due this many hours after the step runs, when `dueAt` is empty. */
      dueInHours?: number;
      /**
       * `claim` gives the task to the people and teams in `assignTo` instead of
       * `assigneeWorkosUserId`: the first of them to claim it does it. `auto` gives it to one of
       * them when it opens, picked with `autoStrategy`. Empty or `direct` keeps one assignee.
       */
      assignmentMode?: "direct" | "claim" | "auto" | "rules";
      /** With `claim` or `auto`: the people and teams the task is for, in order. */
      assignTo?: VisualTaskAudienceRow[];
      /** With `auto`: how the person is picked; least busy when empty. */
      autoStrategy?: VisualAssignmentStrategy;
      /**
       * Who may not have the task: nobody, whoever owns the task it comes after (`afterJobId`), or
       * whoever owns any earlier task in its chain. `true`, saved by older versions, means
       * `previous` (`different-reviewer.ts`).
       */
      differentReviewer?: boolean | DifferentReviewer;
      /** Comma-separated WorkOS user ids or templates of people never given the task. */
      excludeAssigneeIds?: string;
      /** With `claim`: tell the workflow's owner if nobody claimed the task this long after it opened. */
      claimWithinHours?: number;
      onError?: VisualNodeErrorBehavior;
    }
  | {
      kind: "action.apply_job_template";
      /** The workspace job template to apply; empty until one is chosen. */
      templateId: string;
      /**
       * The template's revision when it was chosen. A run passes it along, so a template changed
       * since then fails with `job_template_revision_conflict` instead of making other steps.
       */
      templateRevision?: number;
      projectId: string;
      /** One file id, several separated by commas, or a template giving a list of them. */
      sourceFileId: string;
      /** Comma-separated locales; empty means every target locale of the project. */
      targetLocales: string;
      /** What the chains cover; replaces `sourceFileId` and `targetLocales` when set. */
      scope?: VisualWorkScope;
      /** A job id or a template; every chain waits until that job is done. */
      afterJobId?: string;
      /** ISO date, a period such as `+3d`, or a template: the due date of each chain's last step. */
      dueAt?: string;
      /** Per template step id: who does it on this run. Required for an `at_apply` step. */
      stepAssignments?: Record<string, VisualJobTemplateStepAssignment>;
      onError?: VisualNodeErrorBehavior;
    }
  | {
      kind: "action.check_progress";
      projectId: string;
      /** Limits the counts to the strings of one source file; empty counts the whole project. */
      sourceFileId: string;
      /** Comma-separated locales; empty means every target locale of the project. */
      targetLocales: string;
      /** What to count; replaces `sourceFileId` and `targetLocales` when set. */
      scope?: VisualWorkScope;
      /** A job whose status is reported alongside the counts. */
      jobId: string;
      onError?: VisualNodeErrorBehavior;
    }
  | {
      kind: "action.run_qa";
      /** Stored-project scans preserve the existing behavior; inline evaluates one text pair. */
      mode?: "project" | "inline";
      projectId: string;
      /** Checks only the strings of this source file; empty checks the whole project. */
      sourceFileId?: string;
      /** Comma-separated locales; empty checks every target locale of the project. */
      targetLocales?: string;
      /** What to check; replaces `sourceFileId` and `targetLocales` when set. */
      scope?: VisualWorkScope;
      /** Checks the file and languages of this job, unless the settings above narrow them. */
      jobId?: string;
      source?: string;
      translation?: string;
      sourceLocale?: string;
      targetLocale?: string;
      projectPolicies?: Record<string, unknown>;
      glossaryReferences?: Record<string, unknown>[];
      translationMemoryReferences?: Record<string, unknown>[];
      /** Empty uses the project's enabled QA policy. */
      selectedChecks?: TranslationQaCheckType[];
      onError?: VisualNodeErrorBehavior;
    }
  | {
      kind: "action.list_source_files";
      projectId: string;
      /** Keeps only files whose path starts with this; empty lists every source file. */
      pathPrefix: string;
      onError?: VisualNodeErrorBehavior;
    }
  | {
      kind: "action.promote_to_master_tm";
      /** The project whose approved translations go into its Master TMs. */
      projectId: string;
      /** One language to promote; empty promotes every language. */
      targetLocale: string;
      onError?: VisualNodeErrorBehavior;
    }
  | {
      kind: "action.list_review_work";
      projectId: string;
      /** Keeps only files whose path starts with this; empty looks at every file. */
      pathPrefix: string;
      onError?: VisualNodeErrorBehavior;
    }
  | {
      kind: "action.translation_as_source";
      /** The task whose file is sent; wired from the Job changed trigger. */
      jobId: string;
      /** Whether a Job changed trigger with no project is meant, so tasks of any project are sent. */
      allowAnyProject?: boolean;
      /** The project that takes the file as its source, in its source language. */
      destinationProjectId: string;
      onError?: VisualNodeErrorBehavior;
    }
  | {
      kind: "action.find_string_context";
      /** Wired from the Source upload trigger by default. */
      projectId: string;
      sourcePath: string;
      /** Empty means `main`. */
      branchName: string;
      /** The GitHub repository to search; empty uses the workspace's only enabled repository. */
      repositoryFullName: string;
      /** Whether strings that already have context for their current text are looked up again. */
      refresh: boolean;
      /** The most strings this step looks up in one run; the rest are left for the next run. */
      maxKeys: number;
      onError?: VisualNodeErrorBehavior;
    }
  | {
      kind: "action.file_read";
      fileId: string;
      encoding: "utf-8" | "base64";
    }
  | {
      kind: "action.file_write";
      content: string;
      filename: string;
      contentType: string;
      encoding: "utf-8" | "base64";
      locale?: string;
      sourceFileId?: string;
    }
  | {
      kind: "action.file_convert";
      fileId: string;
      targetFormat: "json" | "yaml" | "arb";
      filename?: string;
      locale?: string;
    }
  | {
      kind: "action.update_job";
      jobId: string;
      /** Rejects the write when another update has already advanced the job version. */
      expectedVersion?: number;
      /** Rejects the write when the job is no longer in this state. */
      expectedStatus?: JobStatus;
      /** Moves the job through the canonical state machine when provided. */
      transition?: JobStatus;
      /** Empty leaves the owner unchanged. */
      assigneeWorkosUserId: string;
      /** Empty leaves the title unchanged. */
      title: string;
      /** Empty leaves the due date unchanged. */
      dueAt?: string;
      /** Due this many hours after the step runs, when `dueAt` is empty. */
      dueInHours?: number;
      /** Optional terminal or intermediate output payload to persist with the transition. */
      outputs?: unknown;
      /** Optional structured failure details to persist with the transition. */
      errors?: unknown;
      /** Human-readable reason recorded with the update's audit event. */
      auditNote?: string;
      onError?: VisualNodeErrorBehavior;
    }
  | {
      kind: "action.pick_assignee";
      /** The work being routed, usually wired from earlier steps. */
      locale: string;
      jobType: string;
      size: string;
      dueAt: string;
      /** Checked top to bottom; the first rule whose conditions all hold supplies the people. */
      rules: VisualAssignmentRule[];
      /** The people when no rule matches; empty fails the step. */
      fallbackAssigneeIds: string[];
      /**
       * People never picked: comma-separated ids or a template, such as an earlier Pick assignee
       * step's `assigneeId`, so a proofreader is not the person who edited.
       */
      excludeAssigneeIds?: string;
      strategy: VisualAssignmentStrategy;
      /** Whose ids the rules list: workspace members (the default) or Crowdin project members. */
      peopleSource?: VisualAssigneeSource;
      crowdinProjectId?: string;
      /** Whose Crowdin connection the step uses; set by the server when the workflow is saved. */
      workosUserId?: string;
      onError?: VisualNodeErrorBehavior;
    }
  | {
      kind: "action.crowdin_pre_translate";
      crowdinProjectId: string;
      /** Comma-separated Crowdin file ids. */
      fileIds: string;
      /** Comma-separated Crowdin language ids; empty means every target language of the project. */
      languageIds: string;
      method: VisualCrowdinPreTranslateMethod;
      /** The machine translation engine, when the method is mt. */
      engineId: string;
      /** The AI prompt, when the method is ai. */
      aiPromptId: string;
      /** Whose Crowdin connection the step uses; set by the server when the workflow is saved. */
      workosUserId?: string;
      onError?: VisualNodeErrorBehavior;
    }
  | {
      kind: "action.crowdin_create_task";
      crowdinProjectId: string;
      /** Comma-separated Crowdin file ids. */
      fileIds: string;
      /** Comma-separated Crowdin language ids; empty means every target language of the project. */
      languageIds: string;
      taskType: VisualCrowdinTaskType;
      /** Comma-separated Crowdin user ids. */
      assigneeIds: string;
      title: string;
      description: string;
      /** ISO date or a template; empty means no due date. */
      dueAt?: string;
      /** Whose Crowdin connection the step uses; set by the server when the workflow is saved. */
      workosUserId?: string;
      onError?: VisualNodeErrorBehavior;
    }
  | {
      kind: "action.crowdin_check_progress";
      crowdinProjectId: string;
      /** Comma-separated Crowdin file ids; empty checks the whole project. */
      fileIds: string;
      /** Comma-separated Crowdin language ids; empty means every target language of the project. */
      languageIds: string;
      /** Comma-separated Crowdin task ids whose status is reported alongside the progress. */
      taskIds: string;
      /** A pre-translation whose status is reported alongside the progress. */
      preTranslationId: string;
      /** Whose Crowdin connection the step uses; set by the server when the workflow is saved. */
      workosUserId?: string;
      onError?: VisualNodeErrorBehavior;
    }
  | {
      kind: "action.tms_create_job";
      /** Empty until the person picks one; publishing asks for it. */
      provider: VisualTmsProvider | "";
      /** The project's ID in the TMS. */
      tmsProjectId: string;
      /** The uploaded source file, a version of a project file here. */
      sourceFileId: string;
      /** Comma-separated language codes; empty means every target language of the TMS project. */
      languageIds: string;
      title: string;
      description: string;
      /** ISO date, a period such as `+3d`, or a template; empty means no due date. */
      dueAt?: string;
      /** Comma-separated user ids. Lokalise only: the other TMSs assign by their own workflow. */
      assigneeIds: string;
      /** Whose TMS connection the step uses; set by the server when the workflow is saved. */
      workosUserId?: string;
      onError?: VisualNodeErrorBehavior;
    }
  | {
      kind: "action.tms_check_progress";
      provider: VisualTmsProvider | "";
      tmsProjectId: string;
      /** Comma-separated job ids; empty looks over every open job of the TMS project. */
      jobIds: string;
      /** Whose TMS connection the step uses; set by the server when the workflow is saved. */
      workosUserId?: string;
      onError?: VisualNodeErrorBehavior;
    }
  | {
      kind: "action.tms_get_translations";
      provider: VisualTmsProvider | "";
      tmsProjectId: string;
      jobIds: string;
      /** The source file the translations belong to, the one that was sent. */
      sourceFileId: string;
      /** Comma-separated language codes; empty means every language of the jobs. */
      languageIds: string;
      importMode: VisualTmsImportMode;
      /** Whose TMS connection the step uses; set by the server when the workflow is saved. */
      workosUserId?: string;
      onError?: VisualNodeErrorBehavior;
    }
  | { kind: "logic.if"; condition: string }
  | {
      kind: "logic.switch";
      expression: string;
      cases: { id: string; value: string }[];
    }
  | {
      kind: "logic.set";
      assignments: VisualKeyValuePair[];
    }
  | {
      kind: "logic.create_object";
      fields: VisualObjectField[];
    }
  | {
      kind: "logic.merge_objects";
      inputs: VisualObjectMergeInput[];
      conflictPolicy: VisualObjectConflictPolicy;
    }
  | {
      kind: "logic.select_path";
      path: VisualSelectPathSegment[];
      outputType: WorkflowValueType;
      missingBehavior: VisualSelectPathMissingBehavior;
      defaultValue?: unknown;
    }
  | {
      kind: "logic.coalesce";
      inputs: VisualCoalesceInput[];
      treatNullAsMissing: boolean;
      treatEmptyStringAsMissing: boolean;
      treatEmptyArrayAsMissing: boolean;
      treatEmptyObjectAsMissing: boolean;
    }
  | {
      kind: "logic.compare";
      operator: VisualComparisonOperator;
      operands: VisualComparisonOperand[];
      locale?: string;
      sensitivity?: "base" | "accent" | "case" | "variant";
    }
  | { kind: "logic.json_parse"; text: string }
  | { kind: "logic.json_stringify"; value: unknown }
  | { kind: "logic.schema_validate"; value: unknown; schema: Record<string, unknown> }
  | {
      kind: "logic.text_template";
      template: string;
      placeholders: VisualTextTemplatePlaceholder[];
    }
  | {
      kind: "logic.concatenate";
      segments: VisualConcatenateSegment[];
      separator: string;
    }
  | {
      kind: "ai.agent";
      prompt: string;
      /** Standing guidance for the agent, kept apart from the task in `prompt`. */
      instructions?: string;
      /** Automation skills whose procedures the agent follows. */
      skillIds?: string[];
      tools?: VisualAiAgentToolId[];
      /** Repository the `github_repository` tool reads. */
      githubInstallationRepositoryId?: string;
      /** Branch, tag or commit to read; the repository's default branch when blank. */
      githubRef?: string;
      onError?: VisualNodeErrorBehavior;
    }
  | VisualDecideConfig
  | { kind: "logic.for_each"; collection: string }
  | {
      kind: "logic.array_transform";
      operation: VisualArrayTransformOperation;
      collection: string;
      itemType: WorkflowValueType;
      resultType: WorkflowValueType;
      initialValue?: unknown;
    }
  | {
      kind: "logic.retry";
      maxAttempts?: number;
      initialDelayMs?: number;
      backoffMultiplier?: number;
      jitter?: boolean;
      retryableErrorCodes?: string[];
      acknowledgeDuplicateRisk?: boolean;
    }
  | {
      kind: "flow.human_approval";
      reviewerType: "user" | "team";
      reviewerId: string;
      prompt: string;
      artifactReference?: string;
      jobReference?: string;
      /** A fixed date and time. Wins over `dueInHours` when both are set. */
      deadline?: string;
      /** Hours to decide in, counted from when the run asks for the approval. */
      dueInHours?: number;
    }
  | {
      kind: "flow.wait";
      mode: "duration" | "timestamp" | "condition";
      durationMs?: number;
      timestamp?: string;
      condition?: string;
      pollingIntervalMs?: number;
      timeoutMs?: number;
    }
  | {
      kind: "flow.stop";
      outcome: "completed" | "cancelled";
      reason?: string;
    }
  | {
      kind: "flow.return";
      outputs: VisualReturnOutput[];
    }
  | {
      kind: "flow.fail";
      errorCode: string;
      message: string;
    }
  | {
      kind: "logic.merge";
      mode: VisualMergeMode;
      inputs: VisualMergeInput[];
      timeoutMs?: number;
    }
  | {
      kind: "logic.sequence";
      outputs: VisualSequenceOutput[];
    }
  | { kind: "logic.try_catch" }
  | {
      kind: "flow.call_workflow";
      workflowId: string;
      version: number;
      inputFields: VisualSubworkflowField[];
      outputFields: VisualSubworkflowField[];
      onError?: VisualNodeErrorBehavior;
    };

export type VisualWorkflowNodeData = WorkflowNodeContract & {
  catalogType: VisualCatalogType;
  config: VisualNodeConfig;
  runStatus: MockNodeRunStatus;
  lastInput?: Record<string, unknown> | null;
  lastOutput?: Record<string, unknown> | null;
  lastError?: Record<string, unknown> | null;
  previewSubtitle?: string;
  hideAddAction?: boolean;
};

export type VisualWorkflowRfNode = Node<VisualWorkflowNodeData, VisualCatalogType>;
export type VisualWorkflowRfEdgeData = {
  kind?: "execution" | "data";
};

export type VisualWorkflowRfEdge = Edge<VisualWorkflowRfEdgeData>;

/**
 * An edge as the canvas draws it: a stored edge, or a `reference` line for a field read inside a
 * setting's text, which is only ever drawn and never stored with the workflow.
 */
export type VisualWorkflowCanvasEdge = Edge<{ kind?: "execution" | "data" | "reference" }>;

export type CanonicalVisualWorkflowNode = WorkflowNodeContract & {
  id: string;
  type: VisualCatalogType;
  config: VisualNodeConfig;
};

export type CanonicalVisualWorkflowEdge = {
  id: string;
  source: string;
  target: string;
  sourceHandle: string | null;
  targetHandle: string | null;
};

type VisualWorkflowV3EdgeBase = {
  id: string;
  source: string;
  target: string;
  sourcePortId: string;
  targetPortId: string;
};

export type VisualWorkflowV3Edge =
  | (VisualWorkflowV3EdgeBase & { kind: "execution" })
  | (VisualWorkflowV3EdgeBase & { kind: "data" });

export type VisualWorkflowDefinition = {
  schemaVersion: typeof VISUAL_WORKFLOW_SCHEMA_VERSION;
  name: string;
  nodes: CanonicalVisualWorkflowNode[];
  edges: CanonicalVisualWorkflowEdge[];
  editor: {
    positions: Record<string, { x: number; y: number }>;
  };
};

export type VisualWorkflowV3Definition = Omit<
  VisualWorkflowDefinition,
  "schemaVersion" | "edges"
> & {
  schemaVersion: typeof VISUAL_WORKFLOW_SCHEMA_V3_VERSION;
  edges: VisualWorkflowV3Edge[];
};

/** @deprecated Use VisualWorkflowDefinition */
export type CanonicalVisualWorkflowDraft = VisualWorkflowDefinition;

export type VisualWorkflowValidationIssue = {
  code:
    | "missing_trigger"
    | "multiple_triggers"
    | "orphan_node"
    | "invalid_edge"
    | "invalid_trigger_config"
    | "invalid_node_config"
    | "nested_for_each"
    | "nested_retry"
    | "invalid_retry"
    | "retry_foreach_nesting"
    | "non_idempotent_retry"
    | "trigger_project_required"
    | "translation_as_source_same_project"
    | "invalid_retry_policy"
    | "duplicate_id"
    | "cycle"
    | "invalid_handle"
    | "invalid_binding"
    | "invalid_loop"
    | "invalid_try_catch_region"
    | "overlapping_try_catch_region"
    | "subworkflow_not_found"
    | "subworkflow_version_not_found"
    | "subworkflow_contract_mismatch"
    | "recursive_subworkflow"
    | "subworkflow_depth_exceeded";
  nodeId?: string;
  edgeId?: string;
  /** The setting or input of the step that is at fault, by its key, when the issue is about one. */
  field?: string;
  reason?: VisualWorkflowIssueReason;
};

/** What is wrong with a step, where the issue's code alone does not say. */
export type VisualWorkflowIssueReason =
  | "required"
  | "invalid"
  | "literal_credential"
  /** The setting's text holds a `{{ }}` reference that starts with neither trigger nor nodes. */
  | "unreadable_reference";

/** @deprecated Use VisualWorkflowValidationIssue */
export type MockValidationIssue = VisualWorkflowValidationIssue;

export type VisualWorkflowEditorState = {
  name: string;
  nodes: VisualWorkflowRfNode[];
  edges: VisualWorkflowRfEdge[];
};

export type VisualMergeMode = "all" | "any" | "first_success";

export type VisualMergeInput = {
  id: string;
  name: string;
};

export type VisualSequenceOutput = {
  id: string;
  label: string;
};

export type VisualReturnOutput = {
  id: string;
  name: string;
  type: WorkflowValueType;
};

export type VisualSubworkflowField = {
  id: string;
  name: string;
  type: WorkflowValueType;
  required?: boolean;
};

export type VisualObjectField = {
  id: string;
  name: string;
  type: WorkflowValueType;
  defaultValue?: unknown;
};

export type VisualObjectMergeInput = {
  id: string;
  name: string;
};

export type VisualCoalesceInput = {
  id: string;
  name: string;
  type: WorkflowValueType;
  defaultValue?: unknown;
};

export type VisualObjectConflictPolicy = "reject" | "first_wins" | "last_wins";
