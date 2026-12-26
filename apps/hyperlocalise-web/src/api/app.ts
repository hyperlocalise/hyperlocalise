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
import { Hono } from "hono";
import { evlog, type EvlogVariables } from "evlog/hono";
import { secureHeaders } from "hono/secure-headers";

import type { FileStorageAdapter } from "@/lib/file-storage/types";
import type {
  EmailAgentTaskQueue,
  JobQueue,
  TranslationFileImportQueue,
  TranslationJobEventData,
} from "@/lib/workflow/types";
import { createApiTranslationJobQueue } from "./queues/api-translation-job-queue";
import { handleUnexpectedError, notFoundHandler } from "./errors";
import { requestLog } from "./request-log";
import { createCanvaIntegrationRoutes } from "./routes/canva-integration/canva-integration.route";
import { createCanvaOauthRoutes } from "./routes/canva-oauth/canva-oauth.route";
import { createFigmaOauthRoutes } from "./routes/figma-oauth/figma-oauth.route";
import { createFigmaIntegrationRoutes } from "./routes/figma-integration/figma-integration.route";
import { createSanityIntegrationRoutes } from "./routes/sanity-integration/sanity-integration.route";
import { createContentfulWebhookRoutes } from "./routes/contentful-webhook/contentful-webhook.route";
import { createGitLabWebhookRoutes } from "./routes/gitlab-webhook/gitlab-webhook.route";
import { createBitbucketWebhookRoutes } from "./routes/bitbucket-webhook/bitbucket-webhook.route";
import { createGithubWebhookRoutes } from "./routes/github-webhook/github-webhook.route";
import { healthRoutes } from "./routes/health";
import { createPublicMediaRoutes } from "./routes/public-media/public-media.route";
import { createResendWebhookRoutes } from "./routes/resend-webhook/resend-webhook.route";
import { createSlackWebhookRoutes } from "./routes/slack-webhook/slack-webhook.route";
import { createVisualWorkflowWebhookRoutes } from "./routes/visual-workflow-webhook/visual-workflow-webhook.route";
import { createWebChatRoutes } from "./routes/web-chat/web-chat.route";
import { workosWebhookRoutes } from "./routes/workos-webhook/workos-webhook.route";
import { createAutumnRoutes } from "./routes/autumn/autumn.route";
import { createBlogOgImageRoutes } from "./routes/blog-og-image/blog-og-image.route";
import { createGithubRepositoryAutomationDispatchRoutes } from "./routes/cron/github-repository-automation-dispatch.route";
import { createSandboxCleanupRoutes } from "./routes/cron/sandbox-cleanup.route";
import { createLocalisationAuditScheduleRoutes } from "./routes/cron/localisation-audit-schedule.route";
import { createSnapshotCleanupRoutes } from "./routes/cron/snapshot-cleanup.route";
import { createSyncChangesRetentionRoutes } from "./routes/cron/sync-changes-retention.route";
import { createWorkLedgerPartitionsRoutes } from "./routes/cron/work-ledger-partitions.route";
import { createIssueNotificationDigestRoutes } from "./routes/cron/issue-notification-digest.route";
import { createReportEmailsRoutes } from "./routes/cron/report-emails.route";
import { createUxAuditScheduleRoutes } from "./routes/cron/ux-audit-schedule.route";
import { createReportingCaptureRoutes } from "./routes/cron/reporting-capture.route";
import { createTranslationQaScanRoutes } from "./routes/cron/translation-qa-scan.route";
import { createGuidelineIngestSweepRoutes } from "./routes/cron/guideline-ingest-sweep.route";
import { createSourceIngestSweepRoutes } from "./routes/cron/source-ingest-sweep.route";
import { createProjectContentSyncCronRoutes } from "./routes/cron/project-content-sync.route";
import { createJobChangeEventsCronRoutes } from "./routes/cron/job-change-events.route";
import { createLocalisationAuditRoutes } from "./routes/localisation-audit/localisation-audit.route";
import {
  createLocalisationAuditQueue,
  createProjectContentSyncQueue,
  createTranslationBuildQueue,
  createTranslationFileImportQueue,
  createTranslationQaScanQueue,
  createIssueAgentReplyQueue,
} from "@/workflows/adapters";
import type {
  EngineSetupQueue,
  LocalisationAuditQueue,
  LocalisationDeepAuditQueue,
  UxAuditQueue,
  ProjectContentSyncQueue,
  TranslationQaScanQueue,
} from "@/lib/workflow/types";
import { createAuthRoutes, createOrgScopedAppRoutes, createPublicApiRoutes } from "./route-groups";
import { createPublicOtaRoutes } from "./routes/ota-distribution/public-ota.route";
import { createInternalFigmaRoutes } from "@/api/routes/internal-figma/internal-figma.route";
import { createInternalTmsRoutes } from "./routes/internal-tms/internal-tms.route";
import { createIrisProjectActionRoutes } from "./routes/internal-iris/iris-project-action.route";
import { createInternalDeepAuditRoutes } from "./routes/internal-deep-audits/internal-deep-audits.route";
import { createInternalUxAuditRoutes } from "./routes/internal-ux-audits/internal-ux-audits.route";
import { createInternalWebhookRoutes } from "./routes/internal-webhooks/internal-webhooks.route";

export type CreateAppOptions = {
  deferAfterResponse?: (task: () => Promise<unknown>) => void;
  emailAgentTaskQueue?: EmailAgentTaskQueue;
  githubWebhookHandler?: (request: Request) => Promise<Response>;
  jobQueue?: JobQueue<TranslationJobEventData>;
  fileStorageAdapter?: FileStorageAdapter;
  translationFileImportQueue?: TranslationFileImportQueue;
  localisationAuditQueue?: LocalisationAuditQueue;
  translationQaScanQueue?: TranslationQaScanQueue;
  projectContentSyncQueue?: ProjectContentSyncQueue;
  engineSetupQueue?: EngineSetupQueue;
  localisationDeepAuditQueue?: LocalisationDeepAuditQueue;
  uxAuditQueue?: UxAuditQueue;
};

export function createApp(options: CreateAppOptions = {}): Hono<EvlogVariables> {
  const jobQueue = options.jobQueue ?? createApiTranslationJobQueue();

  return new Hono<EvlogVariables>()
    .use("*", secureHeaders())
    .use("*", evlog())
    .use("*", requestLog())
    .basePath("/api")
    .onError(handleUnexpectedError)
    .notFound(notFoundHandler)
    .route("/", createInternalRoutes(options))
    .route("/auth", createAuthRoutes())
    .route("/autumn", createAutumnRoutes())
    .route("/blog", createBlogOgImageRoutes())
    .route(
      "/localisation-audit",
      createLocalisationAuditRoutes({
        localisationAuditQueue: options.localisationAuditQueue ?? createLocalisationAuditQueue(),
      }),
    )
    .route(
      "/orgs/:organizationSlug",
      createOrgScopedAppRoutes({
        ...options,
        jobQueue,
      }),
    )
    .route("/v1", createPublicApiRoutes({ ...options, jobQueue }))
    .route("/ota", createPublicOtaRoutes())
    .route("/public/media", createPublicMediaRoutes())
    .route(
      "/public/web-chat",
      createWebChatRoutes({ fileStorageAdapter: options.fileStorageAdapter }),
    )
    .route("/integrations/canva", createCanvaIntegrationRoutes({ ...options, jobQueue }))
    .route("/integrations/figma", createFigmaIntegrationRoutes({ ...options, jobQueue }))
    .route("/integrations/sanity", createSanityIntegrationRoutes({ ...options, jobQueue }))
    .route("/webhooks", createWebhookRoutes(options))
    .route("/oauth/canva", createCanvaOauthRoutes())
    .route("/oauth/figma", createFigmaOauthRoutes());
}

export const app = createApp();

function createInternalRoutes(options: CreateAppOptions = {}) {
  return new Hono()
    .route("/health", healthRoutes)
    .route("/internal/tms", createInternalTmsRoutes())
    .route("/internal/figma", createInternalFigmaRoutes())
    .route(
      "/internal/iris",
      createIrisProjectActionRoutes({
        jobQueue: options.jobQueue ?? createApiTranslationJobQueue(),
        qaQueue: options.translationQaScanQueue ?? createTranslationQaScanQueue(),
        importQueue: options.translationFileImportQueue ?? createTranslationFileImportQueue(),
        issueAgentReplyQueue: createIssueAgentReplyQueue(),
        translationBuildQueue: createTranslationBuildQueue(),
        projectContentSyncQueue: options.projectContentSyncQueue ?? createProjectContentSyncQueue(),
      }),
    )
    .route("/internal/webhooks", createInternalWebhookRoutes())
    .route(
      "/internal/deep-audits",
      createInternalDeepAuditRoutes({ queue: options.localisationDeepAuditQueue }),
    )
    .route("/internal/ux-audits", createInternalUxAuditRoutes({ queue: options.uxAuditQueue }))
    .route(
      "/cron/github-repository-automation-dispatch",
      createGithubRepositoryAutomationDispatchRoutes(),
    )
    .route("/cron/sandbox-cleanup", createSandboxCleanupRoutes())
    .route("/cron/snapshot-cleanup", createSnapshotCleanupRoutes())
    .route("/cron/sync-changes-retention", createSyncChangesRetentionRoutes())
    .route("/cron/work-ledger-partitions", createWorkLedgerPartitionsRoutes())
    .route(
      "/cron/localisation-audit-schedule",
      createLocalisationAuditScheduleRoutes({
        localisationAuditQueue: options.localisationAuditQueue ?? createLocalisationAuditQueue(),
      }),
    )
    .route("/cron/issue-notification-digest", createIssueNotificationDigestRoutes())
    .route("/cron/reporting-capture", createReportingCaptureRoutes())
    .route("/cron/report-emails", createReportEmailsRoutes())
    .route("/cron/ux-audit-schedule", createUxAuditScheduleRoutes())
    .route("/cron/guideline-ingest-sweep", createGuidelineIngestSweepRoutes())
    .route("/cron/source-ingest-sweep", createSourceIngestSweepRoutes())
    .route("/cron/job-change-events", createJobChangeEventsCronRoutes())
    .route(
      "/cron/translation-qa-scan",
      createTranslationQaScanRoutes({
        translationQaScanQueue: options.translationQaScanQueue ?? createTranslationQaScanQueue(),
      }),
    )
    .route(
      "/cron/project-content-sync",
      createProjectContentSyncCronRoutes({
        projectContentSyncQueue: options.projectContentSyncQueue,
      }),
    );
}

function createWebhookRoutes(options: CreateAppOptions) {
  return new Hono()
    .route(
      "/bitbucket",
      createBitbucketWebhookRoutes({ projectContentSyncQueue: options.projectContentSyncQueue }),
    )
    .route(
      "/github",
      createGithubWebhookRoutes({
        githubWebhookHandler: options.githubWebhookHandler,
      }),
    )
    .route(
      "/gitlab",
      createGitLabWebhookRoutes({ projectContentSyncQueue: options.projectContentSyncQueue }),
    )
    .route("/workos", workosWebhookRoutes)
    .route(
      "/resend",
      createResendWebhookRoutes({
        emailAgentTaskQueue: options.emailAgentTaskQueue,
      }),
    )
    .route(
      "/contentful",
      createContentfulWebhookRoutes({ projectContentSyncQueue: options.projectContentSyncQueue }),
    )
    .route("/slack", createSlackWebhookRoutes())
    .route("/visual-workflows", createVisualWorkflowWebhookRoutes());
}
