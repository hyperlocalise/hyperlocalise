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
import { generateText, Output } from "ai";

import { validateContentSyncConfig } from "@/lib/agents/content-sync/content-sync-config";
import { executeContentSyncConfig } from "@/lib/agents/content-sync/execute-content-sync";
import {
  credentialSourceForLanguageModel,
  extractAiSdkTokenUsage,
  trackAiCallTokenUsage,
} from "@/lib/billing/agent-runtime-usage";
import { ensureAiFeaturesAllowed } from "@/lib/billing/ai-features";
import { db, schema } from "@/lib/database/client";
import { isErr } from "@/lib/primitives/result/results";
import {
  runWorkspaceAutomationEmailNotificationTool,
  runWorkspaceAutomationSlackNotificationTool,
} from "@/lib/agents/workspace-automation/notification-tools";
import { resolveHyperlocaliseAgentLanguageModel } from "@/lib/providers/organization-language-model";
import { readBoundedResponseBody, withPublicHttpFetch } from "@/lib/security/public-http-fetch";

import type { CanonicalVisualWorkflowNode } from "../schema/types";
import type { VisualWorkflowExecutionContext } from "./context";
import { runPickAssigneeAction } from "./assignment-actions";
import { executeLogicVisualWorkflowNode } from "./execute-logic-node";
import { executeFileConvertNode, executeFileReadNode, executeFileWriteNode } from "./file-nodes";
import type { VisualWorkflowNodeExecutionResult } from "./execution-result";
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
import { runListReviewWorkAction } from "./review-work-actions";

export type { VisualWorkflowNodeExecutionResult } from "./execution-result";

import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { WORKFLOW_LIMITS } from "./limits";
import { workflowStructuredOutputSchema } from "./structured-output";
const MAX_HTTP_BODY_CHARS = 8_000;

export async function executeVisualWorkflowNode(input: {
  node: CanonicalVisualWorkflowNode;
  context: VisualWorkflowExecutionContext;
  organizationId: string;
  visualWorkflowId?: string;
  visualWorkflowRunId?: string;
  signal?: AbortSignal;
  inputsResolved?: boolean;
  idempotencyKey?: string;
}): Promise<VisualWorkflowNodeExecutionResult> {
  const { node, context } = input;
  const text = (value: string) =>
    input.inputsResolved ? value : resolveVisualWorkflowTemplate(value, context);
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
    case "action.machine_translate":
      return runMachineTranslateAction({
        organizationId: input.organizationId,
        idempotencyKey: input.idempotencyKey,
        projectId: text(node.config.projectId).trim(),
        sourceFileId: text(node.config.sourceFileId).trim(),
        targetLocales: list(node.config.targetLocales),
        useTranslationMemory: node.config.useTranslationMemory !== false,
        model: node.config.model,
      });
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
    case "action.create_task":
      return runCreateTaskAction({
        organizationId: input.organizationId,
        idempotencyKey: input.idempotencyKey,
        projectId: text(node.config.projectId).trim(),
        sourceFileId: text(node.config.sourceFileId).trim(),
        targetLocales: list(node.config.targetLocales),
        step: node.config.step,
        assigneeWorkosUserId: text(node.config.assigneeWorkosUserId).trim(),
        title: text(node.config.title),
        dueAt: text(node.config.dueAt ?? ""),
        dueInHours: node.config.dueInHours,
        afterJobId: text(node.config.afterJobId ?? "").trim(),
      });
    case "action.check_progress":
      return runCheckProgressAction({
        organizationId: input.organizationId,
        projectId: text(node.config.projectId).trim(),
        sourceFileId: text(node.config.sourceFileId).trim(),
        targetLocales: list(node.config.targetLocales),
        jobId: text(node.config.jobId).trim(),
      });
    case "action.run_qa":
      return runQaChecksAction({
        organizationId: input.organizationId,
        mode: node.config.mode,
        projectId: text(node.config.projectId).trim(),
        sourceFileId: text(node.config.sourceFileId ?? "").trim(),
        targetLocales: list(node.config.targetLocales ?? ""),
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
    case "action.list_source_files":
      return runListSourceFilesAction({
        organizationId: input.organizationId,
        projectId: text(node.config.projectId).trim(),
        pathPrefix: text(node.config.pathPrefix),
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
        jobId: text(node.config.jobId).trim(),
        assigneeWorkosUserId: text(node.config.assigneeWorkosUserId).trim(),
        title: text(node.config.title),
        dueAt: text(node.config.dueAt ?? ""),
        dueInHours: node.config.dueInHours,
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
        pathTemplate: text(node.config.pathTemplate ?? "").trim(),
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
        // A GitLab or Bitbucket step keeps one review of its own; two steps in a workflow must
        // not rebuild each other's branch. GitHub steps keep their branch per run.
        ...(syncValidation.value.provider === "gitlab" ||
        syncValidation.value.provider === "bitbucket"
          ? {
              pullRequestBranchKey: `workflow-${workflowId}-${node.id.replace(/[^A-Za-z0-9_-]/g, "-")}`,
            }
          : {}),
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
    case "action.notify_slack": {
      const channelId = text(node.config.channelId).trim();
      const message = text(node.config.message).trim();
      if (!channelId) {
        return {
          ok: false,
          error: { code: "missing_channel", message: "Slack channel ID is required." },
        };
      }
      if (!message) {
        return {
          ok: false,
          error: { code: "missing_message", message: "Slack message is required." },
        };
      }

      const result = await runWorkspaceAutomationSlackNotificationTool({
        organizationId: input.organizationId,
        channelId,
        message,
      });

      if (!result.ok) {
        return {
          ok: false,
          error: {
            code: result.error.code,
            message: result.error.message,
          },
        };
      }

      return {
        ok: true,
        output: {
          sent: true,
          channelId,
        },
      };
    }
    case "action.notify_email": {
      const from = text(node.config.from).trim();
      const recipientsRaw = text(node.config.recipients).trim();
      const subject = text(node.config.subject).trim();
      const message = text(node.config.message).trim();
      const workosUserId = node.config.workosUserId?.trim();

      if (!workosUserId) {
        return {
          ok: false,
          error: {
            code: "email_provider_not_connected",
            message:
              "Reconnect the email provider in Integrations and save the workflow before sending email.",
          },
        };
      }
      if (!z.email().safeParse(from).success) {
        return {
          ok: false,
          error: { code: "missing_from", message: "Sender email address is required." },
        };
      }
      const recipients = recipientsRaw
        .split(/[\n,;]+/)
        .map((entry) => entry.trim())
        .filter(Boolean);
      if (
        recipients.length === 0 ||
        recipients.some((recipient) => !z.email().safeParse(recipient).success)
      ) {
        return {
          ok: false,
          error: { code: "missing_recipients", message: "At least one recipient is required." },
        };
      }
      if (!subject) {
        return {
          ok: false,
          error: { code: "missing_subject", message: "Email subject is required." },
        };
      }
      if (!message) {
        return {
          ok: false,
          error: { code: "missing_message", message: "Email message is required." },
        };
      }

      const result = await runWorkspaceAutomationEmailNotificationTool({
        organizationId: input.organizationId,
        provider: node.config.provider,
        workosUserId,
        from,
        recipients,
        subject,
        message,
      });

      if (!result.ok) {
        return {
          ok: false,
          error: {
            code: result.error.code,
            message: result.error.message,
          },
        };
      }

      return {
        ok: true,
        output: {
          sent: true,
          provider: node.config.provider,
          recipientCount: recipients.length,
        },
      };
    }
    case "ai.agent": {
      const prompt = text(node.config.prompt).trim();
      if (!prompt) {
        return { ok: false, error: { code: "missing_prompt", message: "AI prompt is required." } };
      }

      const aiFeatures = await ensureAiFeaturesAllowed({
        organizationId: input.organizationId,
      });
      if (isErr(aiFeatures)) {
        return {
          ok: false,
          error: {
            code: aiFeatures.error.code,
            message: aiFeatures.error.message,
          },
        };
      }

      try {
        const languageModel = await resolveHyperlocaliseAgentLanguageModel({
          organizationId: input.organizationId,
        });
        const structured =
          node.outputFields?.some((field) => field.path.startsWith("json.")) ?? false;
        const result = await generateText({
          model: languageModel.model,
          prompt,
          maxRetries: 0,
          ...(structured
            ? {
                output: Output.object({
                  schema: workflowStructuredOutputSchema(node.outputFields ?? []),
                }),
              }
            : {}),
          abortSignal: input.signal
            ? AbortSignal.any([input.signal, AbortSignal.timeout(WORKFLOW_LIMITS.aiTimeoutMs)])
            : AbortSignal.timeout(WORKFLOW_LIMITS.aiTimeoutMs),
        });
        await trackAiCallTokenUsage({
          organizationId: input.organizationId,
          source: "visual_workflow_ai_step",
          tokenUsage: extractAiSdkTokenUsage(result.usage),
          modelId: languageModel.modelId,
          credentialSource: credentialSourceForLanguageModel(languageModel),
        });
        const json = structured ? result.output : undefined;
        return {
          ok: true,
          output: {
            text: result.text,
            ...(json !== undefined ? { json } : {}),
          },
        };
      } catch {
        return {
          ok: false,
          error: {
            code: "ai_agent_failed",
            message: "AI generation failed or returned an invalid structured result.",
          },
        };
      }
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
