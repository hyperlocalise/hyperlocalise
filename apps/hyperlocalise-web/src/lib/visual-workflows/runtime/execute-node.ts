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
import { validateContentSyncConfig } from "@/lib/agents/content-sync/content-sync-config";
import { SYNC_COMMIT_MESSAGE_MAX_LENGTH } from "@/lib/agents/content-sync/content-sync-types";
import { executeContentSyncConfig } from "@/lib/agents/content-sync/execute-content-sync";
import { AI_DISABLED_CODE, aiDisabledMessage } from "@/lib/ai/ai-disabled";
import {
  AI_FEATURES_CHECK_FAILED_CODE,
  type AiFeaturesError,
  ensureAiFeaturesAllowed,
} from "@/lib/billing/ai-features";
import { db, schema } from "@/lib/database/client";
import { createLogger } from "@/lib/log";
import { err, isErr, ok, type Result } from "@/lib/primitives/result/results";
import { safeErrorLogFields } from "@/lib/safe-error-log-fields";
import { readBoundedResponseBody, withPublicHttpFetch } from "@/lib/security/public-http-fetch";

import type { CanonicalVisualWorkflowNode } from "../schema/types";
import type { VisualWorkflowExecutionContext } from "./context";
import { runPickAssigneeAction } from "./assignment-actions";
import { executeLogicVisualWorkflowNode } from "./execute-logic-node";
import { executeFileConvertNode, executeFileReadNode, executeFileWriteNode } from "./file-nodes";
import type { VisualWorkflowNodeExecutionResult } from "./execution-result";
import {
  runCreatePullRequestAction,
  type CreatePullRequestProviderAdapter,
} from "./create-pull-request-action";
import { resolveVisualWorkflowTemplate } from "./expressions";
import {
  appendQueryParams,
  buildHttpRequestHeaders,
  parseHttpResponseBody,
  resolveHttpRequestBody,
  resolveKeyValuePairs,
} from "./http-request";
import {
  runCrowdinCheckProgressAction,
  runCrowdinCreateTaskAction,
  runCrowdinPreTranslateAction,
} from "./crowdin-actions";
import {
  runCheckProgressAction,
  runCreateTranslationJobAction,
  runCreateTaskAction,
  runListSourceFilesAction,
  runMachineTranslateAction,
  runQaChecksAction,
  runUpdateJobAction,
} from "./localization-actions";
import { runApplyJobTemplateAction } from "./job-template-actions";
import { executeTmsNode } from "./tms/execute-tms-node";
import { runCreateIssueAction } from "./create-issue-action";
import { runNotifyEmailAction, runNotifySlackAction } from "./notify-actions";
import { runListReviewWorkAction } from "./review-work-actions";
import { runPromoteToMasterTmAction } from "./promote-to-master-tm-node";
import { implicitBatchWorkScope } from "./implicit-batch-scope";
import {
  runScopedCheckProgressAction,
  runScopedCreateTaskAction,
  runScopedMachineTranslateAction,
  runScopedQaChecksAction,
} from "./scoped-localization-actions";

export type { VisualWorkflowNodeExecutionResult } from "./execution-result";

import { and, eq } from "drizzle-orm";
import { WORKFLOW_LIMITS } from "./limits";
import { collectWorkflowSecrets, redactWorkflowSnapshot } from "./snapshots";

const logger = createLogger("visual-workflow-execute-node");

const MAX_HTTP_BODY_CHARS = 8_000;

/** The gate of a step that sends its input to a model, whichever projects the input came from. */
async function ensureStepMayUseAi(input: {
  node: CanonicalVisualWorkflowNode;
  context: VisualWorkflowExecutionContext;
  organizationId: string;
  visualWorkflowId?: string;
  visualWorkflowRunId?: string;
}): Promise<Result<void, AiFeaturesError>> {
  // The workspace's switch, plan and credit.
  const aiFeatures = await ensureAiFeaturesAllowed({
    organizationId: input.organizationId,
    projectId: null,
  });
  if (isErr(aiFeatures)) return aiFeatures;
  try {
    const { readStepAiDisabledBy } = await import("./step-ai-policy");
    const disabledBy = await readStepAiDisabledBy({ ...input, config: input.node.config });
    return disabledBy
      ? err({ code: AI_DISABLED_CODE, message: aiDisabledMessage(disabledBy) })
      : ok(undefined);
  } catch (error) {
    // The database error names the query; the run only shows that the check failed.
    logger.error(
      { runId: input.visualWorkflowRunId, ...safeErrorLogFields(error) },
      "workflow AI access check failed",
    );
    return err({
      code: AI_FEATURES_CHECK_FAILED_CODE,
      message: "Unable to verify AI feature access.",
    });
  }
}

export async function executeVisualWorkflowNode(input: {
  node: CanonicalVisualWorkflowNode;
  context: VisualWorkflowExecutionContext;
  organizationId: string;
  visualWorkflowId?: string;
  visualWorkflowRunId?: string;
  signal?: AbortSignal;
  inputsResolved?: boolean;
  idempotencyKey?: string;
  secrets?: readonly string[];
  createPullRequestAdapter?: CreatePullRequestProviderAdapter;
}): Promise<VisualWorkflowNodeExecutionResult> {
  const { node, context } = input;
  const text = (value: string) =>
    input.inputsResolved ? value : resolveVisualWorkflowTemplate(value, context);
  // Text a person reads: a list prints joined by ", " (see `workflowSettingTemplateOptions`).
  const humanText = (value: string) =>
    input.inputsResolved
      ? value
      : resolveVisualWorkflowTemplate(value, context, { arrays: "joined" });
  // A wired list setting holds the earlier step's array, not text.
  const list = (value: unknown) => (typeof value === "string" ? text(value) : value);
  const logicResult = executeLogicVisualWorkflowNode({
    node,
    context,
    inputsResolved: input.inputsResolved,
  });
  if (logicResult.ok || logicResult.error.code !== "not_logic_node") {
    return logicResult;
  }

  switch (node.config.kind) {
    case "action.file_read":
      return executeFileReadNode({
        organizationId: input.organizationId,
        visualWorkflowId: input.visualWorkflowId,
        fileId: text(node.config.fileId),
        encoding: node.config.encoding,
        signal: input.signal,
      });
    case "action.file_write":
      return executeFileWriteNode({
        organizationId: input.organizationId,
        visualWorkflowId: input.visualWorkflowId,
        visualWorkflowRunId: input.visualWorkflowRunId,
        nodeId: node.id,
        idempotencyKey: input.idempotencyKey,
        content: text(node.config.content),
        filename: text(node.config.filename),
        contentType: text(node.config.contentType),
        encoding: node.config.encoding,
        locale: node.config.locale ? text(node.config.locale) : undefined,
        sourceFileId: node.config.sourceFileId ? text(node.config.sourceFileId) : undefined,
        signal: input.signal,
      });
    case "action.file_convert":
      return executeFileConvertNode({
        organizationId: input.organizationId,
        visualWorkflowId: input.visualWorkflowId,
        visualWorkflowRunId: input.visualWorkflowRunId,
        nodeId: node.id,
        idempotencyKey: input.idempotencyKey,
        fileId: text(node.config.fileId),
        targetFormat: node.config.targetFormat,
        filename: node.config.filename ? text(node.config.filename) : undefined,
        locale: node.config.locale ? text(node.config.locale) : undefined,
        signal: input.signal,
      });
    case "action.http": {
      const httpConfig = node.config;
      const url = text(httpConfig.url).trim();
      if (!url) {
        return { ok: false, error: { code: "missing_url", message: "HTTP URL is required." } };
      }

      const queryParams = resolveKeyValuePairs(httpConfig.queryParams, context, {
        resolved: input.inputsResolved,
      });
      const resolvedUrl = appendQueryParams(url, queryParams);
      const bodyType = httpConfig.bodyType ?? "none";
      const requestBody = resolveHttpRequestBody({
        body: httpConfig.body,
        bodyType,
        context,
        method: httpConfig.method,
        resolved:
          input.inputsResolved ||
          Boolean(node.inputs?.body) ||
          Object.keys(node.inputs ?? {}).some((name) => name.startsWith("body.")),
      });
      const headers = buildHttpRequestHeaders({
        headers: resolveKeyValuePairs(httpConfig.headers, context, {
          resolved: input.inputsResolved,
        }),
        auth: httpConfig.auth
          ? {
              type: httpConfig.auth.type,
              token: httpConfig.auth.token
                ? input.inputsResolved || httpConfig.auth.credentialId
                  ? httpConfig.auth.token
                  : resolveVisualWorkflowTemplate(httpConfig.auth.token, context)
                : undefined,
              headerName: httpConfig.auth.headerName,
            }
          : undefined,
        bodyType,
        hasBody: Boolean(requestBody),
      });
      if (httpConfig.idempotencyHeader && input.idempotencyKey)
        headers[httpConfig.idempotencyHeader] = input.idempotencyKey;
      const parseJsonBody = httpConfig.parseJsonBody ?? true;

      try {
        const result = await withPublicHttpFetch(
          resolvedUrl,
          {
            method: httpConfig.method,
            redirect: "manual",
            signal: input.signal
              ? AbortSignal.any([input.signal, AbortSignal.timeout(WORKFLOW_LIMITS.httpTimeoutMs)])
              : AbortSignal.timeout(WORKFLOW_LIMITS.httpTimeoutMs),
            headers,
            body: requestBody,
          },
          async (response) => {
            const bodyBytes = await readBoundedResponseBody(response);
            const bodyText = new TextDecoder().decode(bodyBytes);
            const json = parseHttpResponseBody(bodyText, parseJsonBody);
            return {
              status: response.status,
              statusText: response.statusText,
              ok: response.ok,
              body: bodyText,
              bodyPreview: bodyText.slice(0, MAX_HTTP_BODY_CHARS),
              headers: Object.fromEntries(
                [...response.headers].filter(
                  ([key]) => !/^(set-cookie|authorization|cookie|x-api-key)$/i.test(key),
                ),
              ),
              json,
            };
          },
        );

        const failOnHttpError = httpConfig.failOnHttpError ?? true;
        if (failOnHttpError && !result.ok) {
          return {
            ok: false,
            error: {
              code: "http_error",
              message: `HTTP ${result.status} ${result.statusText}`,
            },
          };
        }

        return { ok: true, output: result };
      } catch (error) {
        const code =
          error instanceof Error && error.message === "invalid_http_json"
            ? "invalid_http_json"
            : error instanceof Error && error.message.startsWith("Response too large")
              ? "http_response_too_large"
              : "http_request_failed";
        return {
          ok: false,
          error: {
            code,
            message: "HTTP request failed. Check the URL, response format, size, and timeout.",
          },
        };
      }
    }
    case "action.machine_translate": {
      const targetLocales = list(node.config.targetLocales);
      const scope =
        node.config.scope ??
        implicitBatchWorkScope({
          trigger: context.trigger,
          sourceFileId: list(node.config.sourceFileId ?? ""),
          targetLocales,
        });
      if (scope) {
        return runScopedMachineTranslateAction({
          organizationId: input.organizationId,
          idempotencyKey: input.idempotencyKey,
          projectId: text(node.config.projectId).trim(),
          scope,
          trigger: context.trigger,
          nodes: context.nodes,
          useTranslationMemory: node.config.useTranslationMemory !== false,
          model: node.config.model,
        });
      }
      return runMachineTranslateAction({
        organizationId: input.organizationId,
        idempotencyKey: input.idempotencyKey,
        projectId: text(node.config.projectId).trim(),
        sourceFileId: text(node.config.sourceFileId).trim(),
        targetLocales,
        useTranslationMemory: node.config.useTranslationMemory !== false,
        model: node.config.model,
      });
    }
    case "action.create_translation_job":
      return runCreateTranslationJobAction({
        organizationId: input.organizationId,
        idempotencyKey: input.idempotencyKey,
        sourceKind: node.config.sourceKind,
        projectId: text(node.config.projectId).trim(),
        sourceText: text(node.config.sourceText),
        sourceFileId: text(node.config.sourceFileId).trim(),
        sourceLocale: text(node.config.sourceLocale).trim(),
        targetLocales: list(node.config.targetLocales),
        instructions: text(node.config.instructions),
        contextOverrides: node.config.contextOverrides,
        signal: input.signal,
      });
    case "action.create_pull_request":
      return runCreatePullRequestAction({
        adapter: input.createPullRequestAdapter,
        provider: node.config.provider,
        organizationId: input.organizationId,
        idempotencyKey: input.idempotencyKey,
        connectionId: text(node.config.connectionId).trim(),
        repositoryId: text(node.config.repositoryId).trim(),
        repositoryFullName: text(node.config.repositoryFullName).trim(),
        headRef: text(node.config.headRef).trim(),
        baseRef: text(node.config.baseRef).trim(),
        changeReference: text(node.config.changeReference).trim(),
        title: text(node.config.title),
        description: text(node.config.description),
        draft: node.config.draft,
        reviewers: list(node.config.reviewers),
        labels: list(node.config.labels),
        signal: input.signal,
      });
    case "action.create_task": {
      const targetLocales = list(node.config.targetLocales);
      const configuredScope = node.config.scope;
      const scope =
        configuredScope ??
        implicitBatchWorkScope({
          trigger: context.trigger,
          sourceFileId: list(node.config.sourceFileId ?? ""),
          targetLocales,
        });
      if (scope) {
        return runScopedCreateTaskAction({
          organizationId: input.organizationId,
          idempotencyKey: input.idempotencyKey,
          visualWorkflowId: input.visualWorkflowId,
          projectId: text(node.config.projectId).trim(),
          scope,
          trigger: context.trigger,
          nodes: context.nodes,
          // A step that still names one file keeps one task per file, not one per language.
          split: configuredScope ? node.config.split : (node.config.split ?? "file"),
          step: node.config.step,
          assigneeWorkosUserId: text(node.config.assigneeWorkosUserId).trim(),
          title: text(node.config.title),
          dueAt: text(node.config.dueAt ?? ""),
          dueInHours: node.config.dueInHours,
          afterJobId: text(node.config.afterJobId ?? "").trim(),
          nodeId: node.id,
          // Rules pick a person for each task of a written scope; a step on one file keeps one assignee.
          assignmentMode: configuredScope
            ? (node.config.assignmentMode ?? "direct")
            : node.config.assignmentMode === "rules"
              ? "direct"
              : (node.config.assignmentMode ?? "direct"),
          assignTo: node.config.assignTo ?? [],
          autoStrategy: node.config.autoStrategy,
          differentReviewer: node.config.differentReviewer,
          excludeAssigneeIds: list(node.config.excludeAssigneeIds ?? ""),
          claimWithinHours: node.config.claimWithinHours,
          rules: node.config.rules,
          fallbackAssigneeIds: node.config.fallbackAssigneeIds,
          rulesStrategy: node.config.rulesStrategy,
          signal: input.signal,
        });
      }
      return runCreateTaskAction({
        organizationId: input.organizationId,
        idempotencyKey: input.idempotencyKey,
        visualWorkflowId: input.visualWorkflowId,
        projectId: text(node.config.projectId).trim(),
        sourceFileId: text(node.config.sourceFileId).trim(),
        targetLocales,
        step: node.config.step,
        assigneeWorkosUserId: text(node.config.assigneeWorkosUserId).trim(),
        title: text(node.config.title),
        dueAt: text(node.config.dueAt ?? ""),
        dueInHours: node.config.dueInHours,
        afterJobId: text(node.config.afterJobId ?? "").trim(),
        nodeId: node.id,
        // Rules pick a person for each task of a scope; a step on one file keeps one assignee.
        assignmentMode:
          node.config.assignmentMode === "rules"
            ? "direct"
            : (node.config.assignmentMode ?? "direct"),
        assignTo: node.config.assignTo ?? [],
        autoStrategy: node.config.autoStrategy,
        differentReviewer: node.config.differentReviewer,
        excludeAssigneeIds: list(node.config.excludeAssigneeIds ?? ""),
        claimWithinHours: node.config.claimWithinHours,
      });
    }
    case "action.apply_job_template": {
      const targetLocales = list(node.config.targetLocales);
      const scope =
        node.config.scope ??
        implicitBatchWorkScope({
          trigger: context.trigger,
          sourceFileId: list(node.config.sourceFileId ?? ""),
          targetLocales,
        });
      const stepAssignments = node.config.stepAssignments
        ? Object.fromEntries(
            Object.entries(node.config.stepAssignments).map(([stepId, row]) => [
              stepId,
              {
                ...row,
                assigneeWorkosUserId: text(row.assigneeWorkosUserId ?? ""),
                assignTo: (row.assignTo ?? []).map((entry) => ({
                  ...entry,
                  value: text(entry.value),
                })),
              },
            ]),
          )
        : undefined;
      return runApplyJobTemplateAction({
        organizationId: input.organizationId,
        idempotencyKey: input.idempotencyKey,
        visualWorkflowId: input.visualWorkflowId,
        templateId: node.config.templateId,
        templateRevision: node.config.templateRevision,
        projectId: text(node.config.projectId).trim(),
        sourceFileIds: list(node.config.sourceFileId),
        targetLocales,
        scope,
        trigger: context.trigger,
        nodes: context.nodes,
        afterJobId: list(node.config.afterJobId ?? ""),
        dueAt: text(node.config.dueAt ?? ""),
        stepAssignments,
      });
    }
    case "action.check_progress": {
      const targetLocales = list(node.config.targetLocales);
      const scope =
        node.config.scope ??
        implicitBatchWorkScope({
          trigger: context.trigger,
          sourceFileId: list(node.config.sourceFileId ?? ""),
          targetLocales,
        });
      if (scope) {
        return runScopedCheckProgressAction({
          organizationId: input.organizationId,
          projectId: text(node.config.projectId).trim(),
          scope,
          trigger: context.trigger,
          nodes: context.nodes,
          jobId: text(node.config.jobId).trim(),
        });
      }
      return runCheckProgressAction({
        organizationId: input.organizationId,
        projectId: text(node.config.projectId).trim(),
        sourceFileId: text(node.config.sourceFileId).trim(),
        targetLocales,
        jobId: text(node.config.jobId).trim(),
      });
    }
    case "action.run_qa": {
      const targetLocales = list(node.config.targetLocales ?? "");
      const scope =
        node.config.mode === "inline"
          ? undefined
          : (node.config.scope ??
            implicitBatchWorkScope({
              trigger: context.trigger,
              sourceFileId: list(node.config.sourceFileId ?? ""),
              targetLocales,
            }));
      if (scope) {
        return runScopedQaChecksAction({
          organizationId: input.organizationId,
          visualWorkflowRunId: input.visualWorkflowRunId ?? null,
          projectId: text(node.config.projectId).trim(),
          scope,
          trigger: context.trigger,
          nodes: context.nodes,
          selectedChecks: node.config.selectedChecks,
          signal: input.signal,
        });
      }
      return runQaChecksAction({
        organizationId: input.organizationId,
        visualWorkflowRunId: input.visualWorkflowRunId ?? null,
        mode: node.config.mode,
        projectId: text(node.config.projectId).trim(),
        sourceFileId: text(node.config.sourceFileId ?? "").trim(),
        targetLocales,
        jobId: text(node.config.jobId ?? "").trim(),
        source: text(node.config.source ?? ""),
        translation: text(node.config.translation ?? ""),
        sourceLocale: text(node.config.sourceLocale ?? "").trim(),
        targetLocale: text(node.config.targetLocale ?? "").trim(),
        projectPolicies: node.config.projectPolicies,
        glossaryReferences: node.config.glossaryReferences,
        translationMemoryReferences: node.config.translationMemoryReferences,
        selectedChecks: node.config.selectedChecks,
        signal: input.signal,
      });
    }
    case "action.list_source_files":
      return runListSourceFilesAction({
        organizationId: input.organizationId,
        projectId: text(node.config.projectId).trim(),
        pathPrefix: text(node.config.pathPrefix),
      });
    case "action.promote_to_master_tm":
      return runPromoteToMasterTmAction({
        organizationId: input.organizationId,
        projectId: text(node.config.projectId).trim(),
        targetLocale: text(node.config.targetLocale),
      });
    case "action.list_review_work":
      return runListReviewWorkAction({
        organizationId: input.organizationId,
        projectId: text(node.config.projectId).trim(),
        pathPrefix: text(node.config.pathPrefix),
      });
    case "action.translation_as_source": {
      // Loaded when used: the send pulls in the file builders and the upload service.
      const { runTranslationAsSourceAction } = await import("./translation-as-source-node");
      return runTranslationAsSourceAction({
        organizationId: input.organizationId,
        jobId: text(node.config.jobId).trim(),
        destinationProjectId: node.config.destinationProjectId.trim(),
        idempotencyKey: input.idempotencyKey,
      });
    }
    case "action.find_string_context": {
      // Loaded when used: the lookup pulls in the repository agent and its sandbox.
      const { runFindStringContextAction } = await import("./find-string-context-node");
      return runFindStringContextAction({
        organizationId: input.organizationId,
        projectId: text(node.config.projectId).trim(),
        sourcePath: text(node.config.sourcePath).trim(),
        branchName: text(node.config.branchName).trim(),
        repositoryFullName: text(node.config.repositoryFullName).trim(),
        refresh: node.config.refresh,
        maxKeys: node.config.maxKeys,
        visualWorkflowRunId: input.visualWorkflowRunId,
        idempotencyKey: input.idempotencyKey,
        signal: input.signal,
      });
    }
    case "action.update_job":
      return runUpdateJobAction({
        organizationId: input.organizationId,
        visualWorkflowRunId: input.visualWorkflowRunId,
        nodeId: node.id,
        signal: input.signal,
        jobId: text(node.config.jobId).trim(),
        expectedVersion: node.config.expectedVersion,
        expectedStatus: node.config.expectedStatus,
        transition: node.config.transition,
        assigneeWorkosUserId: text(node.config.assigneeWorkosUserId).trim(),
        title: text(node.config.title),
        dueAt: text(node.config.dueAt ?? ""),
        dueInHours: node.config.dueInHours,
        outputs: node.config.outputs,
        errors: node.config.errors,
        auditNote:
          node.config.auditNote === undefined
            ? undefined
            : (redactWorkflowSnapshot(text(node.config.auditNote), [
                ...(input.secrets ?? []),
                ...collectWorkflowSecrets(context),
              ]) as string),
      });
    case "action.pick_assignee":
      return runPickAssigneeAction({
        organizationId: input.organizationId,
        visualWorkflowId: input.visualWorkflowId,
        nodeId: node.id,
        idempotencyKey: input.idempotencyKey,
        locale: list(node.config.locale),
        jobType: text(node.config.jobType),
        size: list(node.config.size),
        dueAt: text(node.config.dueAt),
        rules: node.config.rules,
        fallbackAssigneeIds: node.config.fallbackAssigneeIds,
        excludeAssigneeIds: list(node.config.excludeAssigneeIds ?? ""),
        strategy: node.config.strategy,
        peopleSource: node.config.peopleSource,
        crowdinProjectId: text(node.config.crowdinProjectId ?? ""),
        workosUserId: node.config.workosUserId?.trim(),
        signal: input.signal,
      });
    case "action.crowdin_pre_translate":
      return runCrowdinPreTranslateAction({
        organizationId: input.organizationId,
        workosUserId: node.config.workosUserId?.trim(),
        signal: input.signal,
        crowdinProjectId: text(node.config.crowdinProjectId),
        fileIds: list(node.config.fileIds),
        languageIds: list(node.config.languageIds),
        method: node.config.method,
        engineId: text(node.config.engineId),
        aiPromptId: text(node.config.aiPromptId),
      });
    case "action.crowdin_create_task":
      return runCrowdinCreateTaskAction({
        organizationId: input.organizationId,
        workosUserId: node.config.workosUserId?.trim(),
        signal: input.signal,
        crowdinProjectId: text(node.config.crowdinProjectId),
        fileIds: list(node.config.fileIds),
        languageIds: list(node.config.languageIds),
        taskType: node.config.taskType,
        assigneeIds: list(node.config.assigneeIds),
        title: text(node.config.title),
        description: text(node.config.description),
        dueAt: text(node.config.dueAt ?? ""),
      });
    case "action.crowdin_check_progress":
      return runCrowdinCheckProgressAction({
        organizationId: input.organizationId,
        workosUserId: node.config.workosUserId?.trim(),
        signal: input.signal,
        crowdinProjectId: text(node.config.crowdinProjectId),
        fileIds: list(node.config.fileIds),
        languageIds: list(node.config.languageIds),
        taskIds: list(node.config.taskIds),
        preTranslationId: text(node.config.preTranslationId),
      });
    case "action.tms_create_job":
    case "action.tms_check_progress":
    case "action.tms_get_translations":
      return executeTmsNode({ ...input, config: node.config, text, list });
    case "action.content_sync": {
      const projectId = text(node.config.projectId).trim();
      const connectionId = text(node.config.connectionId).trim();
      const resourceKey = text(node.config.resourceKey).trim();
      const projectFolder = text(node.config.projectFolder).trim();
      if (!projectId || !connectionId || !resourceKey || !projectFolder) {
        return {
          ok: false,
          error: {
            code: "missing_content_sync_config",
            message: "Choose a project, source, and project folder before syncing.",
          },
        };
      }

      const syncValidation = validateContentSyncConfig({
        provider: node.config.provider,
        connectionId,
        resourceKey,
        providerFolder: text(node.config.providerFolder).trim(),
        projectFolder,
        branch: text(node.config.branch ?? "").trim(),
        // `{{locale}}` is the sync's own placeholder, not a workflow expression: taken as written.
        pathTemplate: (node.config.pathTemplate ?? "").trim(),
        // What an earlier step filled in can hold line breaks, or be long.
        commitMessage: text(node.config.commitMessage ?? "")
          .replace(/[\s\p{Cc}]+/gu, " ")
          .trim()
          .slice(0, SYNC_COMMIT_MESSAGE_MAX_LENGTH),
      });
      if (isErr(syncValidation)) {
        return {
          ok: false,
          error: {
            code: syncValidation.error.code,
            message: syncValidation.error.message,
          },
        };
      }

      const [scopedProject] = await db
        .select({ id: schema.projects.id })
        .from(schema.projects)
        .where(
          and(
            eq(schema.projects.organizationId, input.organizationId),
            eq(schema.projects.id, projectId),
          ),
        )
        .limit(1);
      if (!scopedProject) {
        return {
          ok: false,
          error: {
            code: "project_not_found",
            message: "Choose a project in this organization.",
          },
        };
      }

      const workflowId = input.visualWorkflowId ?? input.organizationId;
      const result = await executeContentSyncConfig({
        organizationId: input.organizationId,
        projectId,
        workflowId,
        runId: input.visualWorkflowRunId ?? input.idempotencyKey ?? crypto.randomUUID(),
        syncConfig: syncValidation.value,
        // Each step keeps one review of its own, updated in place on every run; two steps in a
        // workflow must not rebuild each other's branch.
        pullRequestBranchKey: `workflow-${workflowId}-${node.id.replace(/[^A-Za-z0-9_-]/g, "-")}`,
      });
      if (isErr(result)) {
        return {
          ok: false,
          error: {
            code: result.error.code,
            message: result.error.message,
          },
        };
      }

      return { ok: true, output: result.value };
    }
    case "action.notify_slack":
      return runNotifySlackAction({
        organizationId: input.organizationId,
        visualWorkflowId: input.visualWorkflowId,
        visualWorkflowRunId: input.visualWorkflowRunId,
        nodeId: node.id,
        idempotencyKey: input.idempotencyKey,
        channelId: text(node.config.channelId).trim(),
        message: humanText(node.config.message).trim(),
        send: node.config.send,
        replyInThread: node.config.replyInThread,
      });
    case "action.notify_email":
      return runNotifyEmailAction({
        organizationId: input.organizationId,
        visualWorkflowId: input.visualWorkflowId,
        visualWorkflowRunId: input.visualWorkflowRunId,
        nodeId: node.id,
        idempotencyKey: input.idempotencyKey,
        provider: node.config.provider,
        workosUserId: node.config.workosUserId,
        from: text(node.config.from).trim(),
        recipients: text(node.config.recipients).trim(),
        subject: humanText(node.config.subject).trim(),
        message: humanText(node.config.message).trim(),
        send: node.config.send,
      });
    case "action.create_issue":
      return runCreateIssueAction({
        organizationId: input.organizationId,
        workosUserId: node.config.workosUserId?.trim(),
        signal: input.signal,
        tracker: node.config.tracker,
        destination: text(node.config.destination).trim(),
        title: humanText(node.config.title).trim(),
        description: humanText(node.config.description).trim(),
        priority: node.config.priority,
      });
    case "ai.agent": {
      const prompt = text(node.config.prompt).trim();
      if (!prompt) {
        return { ok: false, error: { code: "missing_prompt", message: "AI prompt is required." } };
      }

      const aiFeatures = await ensureStepMayUseAi(input);
      if (isErr(aiFeatures)) {
        return {
          ok: false,
          error: {
            code: aiFeatures.error.code,
            message: aiFeatures.error.message,
          },
        };
      }

      // Loaded only here: the agent's tools pull in glossary, guideline and sandbox modules.
      const { runVisualAiAgentNode } = await import("./ai-agent-node");
      return runVisualAiAgentNode({
        organizationId: input.organizationId,
        nodeId: node.id,
        visualWorkflowRunId: input.visualWorkflowRunId,
        prompt,
        instructions: text(node.config.instructions ?? ""),
        skillIds: node.config.skillIds ?? [],
        tools: node.config.tools ?? [],
        githubInstallationRepositoryId: node.config.githubInstallationRepositoryId ?? "",
        githubRef: text(node.config.githubRef ?? ""),
        outputFields: node.outputFields ?? [],
        signal: input.signal,
      });
    }
    case "ai.decide": {
      const aiFeatures = await ensureStepMayUseAi(input);
      if (isErr(aiFeatures)) {
        return {
          ok: false,
          error: { code: aiFeatures.error.code, message: aiFeatures.error.message },
        };
      }
      const { runVisualDecideNode } = await import("./decide-node");
      // Durable runs resolve each input's template before the step (see bindings.ts).
      const config = input.inputsResolved
        ? node.config
        : {
            ...node.config,
            inputs: node.config.inputs.map((decideInput) => ({
              ...decideInput,
              value: text(decideInput.value),
            })),
          };
      return runVisualDecideNode({
        organizationId: input.organizationId,
        visualWorkflowId: input.visualWorkflowId,
        config: config as typeof config & Record<string, unknown>,
        signal: input.signal,
      });
    }
    default:
      return {
        ok: false,
        error: {
          code: "unsupported_node",
          message: "Unsupported node type.",
        },
      };
  }
}
