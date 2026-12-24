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
import { start } from "workflow/api";

import { createLogger, serializeErrorForLog } from "@/lib/log";
import { emailTranslationWorkflow } from "./email-translation";
import { visualWorkflowExecutionWorkflow } from "./visual-workflow-execution";
import { workspaceAutomationExecutionWorkflow } from "./workspace-automation-execution";
import { githubRepositoryAutomationWorkflow } from "./github-repository-automation";
import { issueAgentReplyWorkflow } from "./issue-agent-reply";
import { providerAgentCommentWorkflow } from "./provider-agent-comment";
import { providerAgentQaWorkflow } from "./provider-agent-qa";
import { providerAgentTranslationWorkflow } from "./provider-agent-translation";
import { providerAgentWritebackWorkflow } from "./provider-agent-writeback";
import { repositoryAgentWorkflow } from "./repository-agent";
import type {
  EmailAgentTaskQueue,
  JobQueue,
  IssueNotificationEmailQueue,
  EngineSetupQueue,
  LocalisationAuditQueue,
  LocalisationDeepAuditQueue,
  LocalisationAuditReportEmailQueue,
  TranslationQaScanQueue,
  IssueAgentReplyQueue,
  ProviderAgentCommentQueue,
  ProviderAgentQaQueue,
  ProviderAgentTranslationQueue,
  ProviderAgentWritebackQueue,
  ProjectContentSyncQueue,
  SourceFileIngestQueue,
  TranslationFileImportQueue,
  TranslationBuildQueue,
  WorkspaceAutomationExecutionQueue,
  VisualWorkflowExecutionQueue,
  RepositoryAgentTaskQueue,
  GithubPullRequestReviewQueue,
} from "@/lib/workflow/types";

const providerAgentTranslationQueueLogger = createLogger("provider-agent-translation-queue");
const issueNotificationEmailQueueLogger = createLogger("issue-notification-email-queue");
const projectContentSyncQueueLogger = createLogger("project-content-sync-queue");
const translationQaScanQueueLogger = createLogger("translation-qa-scan-queue");

export { createTranslationJobEventQueue, createReviewJobEventQueue } from "@/lib/workflow/queues";

function shouldRunWorkflowInlineLocally(): boolean {
  // Vercel Workflow World is not available in local next/dev — invoke the consumer directly.
  return process.env.VERCEL !== "1";
}

export function createEmailAgentTaskQueue(): EmailAgentTaskQueue {
  return {
    async enqueue(task) {
      const run = await start(emailTranslationWorkflow, [task]);

      return {
        ids: [run.runId],
      };
    },
  };
}

export function createIssueNotificationEmailQueue(): IssueNotificationEmailQueue {
  return {
    async enqueue(event) {
      if (shouldRunWorkflowInlineLocally()) {
        const { sendIssueNotificationEmailStep } =
          await import("@/workflows/steps/issue-notification-email");
        issueNotificationEmailQueueLogger.info(
          { notificationCount: event.notificationIds.length },
          "running issue notification email consumer inline (local)",
        );
        await sendIssueNotificationEmailStep(event);
        return { ids: ["local_inline_issue_notification_email"] };
      }

      const { issueNotificationEmailWorkflow } =
        await import("@/workflows/issue-notification-email");
      const run = await start(issueNotificationEmailWorkflow, [event]);
      return { ids: [run.runId] };
    },
  };
}

export function createGithubRepositoryAutomationQueue(): JobQueue<{
  jobId: string;
}> {
  return {
    async enqueue(event) {
      const run = await start(githubRepositoryAutomationWorkflow, [event]);
      return { ids: [run.runId] };
    },
  };
}

export function createRepositoryAgentTaskQueue(): RepositoryAgentTaskQueue {
  return {
    async enqueue(task) {
      const run = await start(repositoryAgentWorkflow, [task]);
      return { ids: [run.runId] };
    },
  };
}

export function createGithubPullRequestReviewQueue(): GithubPullRequestReviewQueue {
  return {
    async enqueue(task) {
      const { githubPullRequestReviewWorkflow } = await import("./github-pull-request-review");
      const run = await start(githubPullRequestReviewWorkflow, [task]);
      return { ids: [run.runId] };
    },
  };
}

export function createProviderAgentTranslationQueue(): ProviderAgentTranslationQueue {
  return {
    async enqueue(event) {
      const run = await start(providerAgentTranslationWorkflow, [event]);
      providerAgentTranslationQueueLogger.info(
        {
          agentRunId: event.agentRunId,
          organizationId: event.organizationId,
          workflowRunId: run.runId,
        },
        "provider agent translation workflow enqueued",
      );
      return { ids: [run.runId] };
    },
  };
}

export function createProviderAgentQaQueue(): ProviderAgentQaQueue {
  return {
    async enqueue(event) {
      const run = await start(providerAgentQaWorkflow, [event]);
      return { ids: [run.runId] };
    },
  };
}

export function createProviderAgentCommentQueue(): ProviderAgentCommentQueue {
  return {
    async enqueue(event) {
      const run = await start(providerAgentCommentWorkflow, [event]);
      return { ids: [run.runId] };
    },
  };
}

export function createIssueAgentReplyQueue(): IssueAgentReplyQueue {
  return {
    async enqueue(event) {
      const run = await start(issueAgentReplyWorkflow, [event]);
      return { ids: [run.runId] };
    },
  };
}

export function createProviderAgentWritebackQueue(): ProviderAgentWritebackQueue {
  return {
    async enqueue(event) {
      const run = await start(providerAgentWritebackWorkflow, [event]);
      return { ids: [run.runId] };
    },
  };
}

export function createWorkspaceAutomationExecutionQueue(): WorkspaceAutomationExecutionQueue {
  return {
    async enqueue(event) {
      const run = await start(workspaceAutomationExecutionWorkflow, [event]);
      return { ids: [run.runId] };
    },
  };
}

export function createVisualWorkflowExecutionQueue(): VisualWorkflowExecutionQueue {
  return {
    async enqueue(event) {
      if (shouldRunWorkflowInlineLocally()) {
        const { executeVisualWorkflowStep } =
          await import("@/workflows/steps/visual-workflow-execution");
        let result = await executeVisualWorkflowStep(event);
        for (let slice = 0; result.ok && result.value.continueExecution && slice < 1000; slice++)
          result = await executeVisualWorkflowStep(event);
        return { ids: ["local_inline_visual_workflow"] };
      }

      const run = await start(visualWorkflowExecutionWorkflow, [event]);
      return { ids: [run.runId] };
    },
  };
}

export function createSourceFileIngestQueue(): SourceFileIngestQueue {
  return {
    async enqueue(event) {
      const { sourceFileIngestWorkflow } = await import("@/workflows/source-file-ingest");
      const run = await start(sourceFileIngestWorkflow, [event]);
      return { ids: [run.runId] };
    },
  };
}

export function createTranslationFileImportQueue(): TranslationFileImportQueue {
  return {
    async enqueue(event) {
      const { translationFileImportWorkflow } = await import("@/workflows/translation-file-import");
      const run = await start(translationFileImportWorkflow, [event]);
      return { ids: [run.runId] };
    },
  };
}

export function createTranslationBuildQueue(): TranslationBuildQueue {
  return {
    async enqueue(event) {
      const { translationBuildWorkflow } = await import("@/workflows/translation-build");
      const run = await start(translationBuildWorkflow, [event]);
      return { ids: [run.runId] };
    },
  };
}

export function createLocalisationAuditQueue(): LocalisationAuditQueue {
  return {
    async enqueue(event) {
      const { localisationAuditWorkflow } = await import("@/workflows/localisation-audit");
      const run = await start(localisationAuditWorkflow, [event]);
      return { ids: [run.runId] };
    },
  };
}

export function createLocalisationDeepAuditQueue(): LocalisationDeepAuditQueue {
  return {
    async enqueue(event) {
      const { localisationDeepAuditWorkflow } = await import("@/workflows/localisation-deep-audit");
      const run = await start(localisationDeepAuditWorkflow, [event]);
      return { ids: [run.runId] };
    },
  };
}

export function createEngineSetupQueue(): EngineSetupQueue {
  return {
    async enqueue(event) {
      const { engineSetupWorkflow } = await import("@/workflows/engine-setup");
      const run = await start(engineSetupWorkflow, [event]);
      return { ids: [run.runId] };
    },
  };
}

export function createLocalisationAuditReportEmailQueue(): LocalisationAuditReportEmailQueue {
  return {
    async enqueue(event) {
      const { localisationAuditReportEmailWorkflow } =
        await import("@/workflows/localisation-audit-report-email");
      const run = await start(localisationAuditReportEmailWorkflow, [event]);
      return { ids: [run.runId] };
    },
  };
}

export function createProjectContentSyncQueue(): ProjectContentSyncQueue {
  return {
    async enqueue(event) {
      if (shouldRunWorkflowInlineLocally()) {
        // Not awaited: a sync clones the repository and can take minutes, and Sync now must answer at once.
        const { runProjectContentSyncStep, startWaitingProjectContentSyncStep } =
          await import("@/workflows/steps/project-content-sync");
        void runProjectContentSyncStep(event)
          .then(() => startWaitingProjectContentSyncStep(event))
          .catch((error: unknown) => {
            projectContentSyncQueueLogger.error(
              { runId: event.runId, err: serializeErrorForLog(error) },
              "project content sync for a waiting push could not start",
            );
          });
        return { ids: ["local_inline_project_content_sync"] };
      }

      const { projectContentSyncWorkflow } = await import("@/workflows/project-content-sync");
      const run = await start(projectContentSyncWorkflow, [event]);
      return { ids: [run.runId] };
    },
  };
}

export function createTranslationQaScanQueue(): TranslationQaScanQueue {
  return {
    async enqueue(event) {
      if (shouldRunWorkflowInlineLocally()) {
        translationQaScanQueueLogger.info(
          { runId: event.runId, projectId: event.projectId },
          "translation qa scan running inline",
        );
        const { executeTranslationQaScan } = await import("@/lib/qa/run-project-qa-scan");
        await executeTranslationQaScan(event);
        return { ids: ["local_inline_translation_qa_scan"] };
      }

      const { translationQaScanWorkflow } = await import("@/workflows/translation-qa-scan");
      const run = await start(translationQaScanWorkflow, [event]);
      translationQaScanQueueLogger.info(
        {
          runId: event.runId,
          projectId: event.projectId,
          workflowRunId: run.runId,
        },
        "translation qa scan workflow enqueued",
      );
      return { ids: [run.runId] };
    },
  };
}
