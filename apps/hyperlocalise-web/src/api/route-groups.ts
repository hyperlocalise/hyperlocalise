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

import type { FileStorageAdapter } from "@/lib/file-storage/types";
import type {
  EngineSetupQueue,
  JobQueue,
  ProviderAgentCommentQueue,
  ProviderAgentQaQueue,
  ProviderAgentTranslationQueue,
  ProviderAgentWritebackQueue,
  TranslationFileImportQueue,
  TranslationJobEventData,
  ProjectContentSyncQueue,
  TranslationQaScanQueue,
} from "@/lib/workflow/types";
import { createEngineSetupQueue } from "@/workflows/adapters";

import { createAgentEmailRoutes } from "./routes/agent-email/agent-email.route";
import { createAgentSlackRoutes } from "./routes/agent-slack/agent-slack.route";
import { createSlackConnectRoutes } from "./routes/slack-connect/slack-connect.route";
import { authRoutes } from "./routes/auth/auth.route";
import { createConversationRoutes } from "./routes/conversation/conversation.route";
import { createCanvaConnectionRoutes } from "./routes/canva-connection/canva-connection.route";
import { createFigmaConnectionRoutes } from "./routes/figma-connection/figma-connection.route";
import { createSanityConnectionRoutes } from "./routes/sanity-connection/sanity-connection.route";
import { createGoogleDriveRoutes } from "./routes/google-drive/google-drive.route";
import { createContentfulConnectionRoutes } from "./routes/contentful-connection/contentful-connection.route";
import { createWebflowConnectionRoutes } from "./routes/webflow-connection/webflow-connection.route";
import { createStoryblokConnectionRoutes } from "./routes/storyblok-connection/storyblok-connection.route";
import { createMcpServerConnectionRoutes } from "./routes/mcp-server-connection/mcp-server-connection.route";
import { createAhrefsConnectionRoutes } from "./routes/ahrefs-connection/ahrefs-connection.route";
import { createBrazeRoutes } from "./routes/braze/braze.route";
import { createLoopsRoutes } from "./routes/loops/loops.route";
import { createCustomerIoRoutes } from "./routes/customer-io/customer-io.route";
import { createHubspotRoutes } from "./routes/hubspot/hubspot.route";
import { createLinearRoutes } from "./routes/linear/linear.route";
import { createMailchimpRoutes } from "./routes/mailchimp/mailchimp.route";
import { createIterableRoutes } from "./routes/iterable/iterable.route";
import { createPipesRoutes } from "./routes/pipes/pipes.route";
import { createSemrushConnectionRoutes } from "./routes/semrush-connection/semrush-connection.route";
import { createZernioConnectionRoutes } from "./routes/zernio-connection/zernio-connection.route";
import { createIntercomConnectionRoutes } from "./routes/intercom-connection/intercom-connection.route";
import { createGlossaryRoutes } from "./routes/glossary/glossary.route";
import { createSampleWorkspaceRoutes } from "./routes/sample-workspace/sample-workspace.route";
import { createEngineSetupRoutes } from "./routes/engine-setup/engine-setup.route";
import { createKnowledgeMemoryRoutes } from "./routes/knowledge-memory/knowledge-memory.route";
import { createMemoryRoutes } from "./routes/memory/memory.route";
import { createGithubInstallationRoutes } from "./routes/github-installation/github-installation.route";
import { createBitbucketRoutes } from "./routes/bitbucket/bitbucket.route";
import { createGitlabRoutes } from "./routes/gitlab/gitlab.route";
import { createIntercomRoutes } from "./routes/intercom/intercom.route";
import { createSanityRoutes } from "./routes/sanity/sanity.route";
import { createWorkspaceJobRoutes } from "./routes/project/job.route";
import { createProjectRoutes } from "./routes/project/project.route";
import { createProviderCredentialRoutes } from "./routes/provider-credential/provider-credential.route";
import { createPublicFileRoutes } from "./routes/public-files/public-files.route";
import { createPublicTranslationSourceRoutes } from "./routes/public-files/public-translation-source.route";
import { createPublicImageRoutes } from "./routes/public-images/public-images.route";
import { createPublicJobRoutes } from "./routes/public-jobs/public-jobs.route";
import { createPublicTranslationRoutes } from "./routes/public-translations/public-translations.route";
import { createSlackOAuthRoutes } from "./routes/slack-oauth/slack-oauth.route";
import { createFileRoutes } from "./routes/file/file.route";
import { createAutomationAssistantRoutes } from "./routes/workspace-automation/automation-assistant.route";
import { createWorkspaceAutomationRoutes } from "./routes/workspace-automation/workspace-automation.route";
import { createLanguageGroupRoutes } from "./routes/language-group/language-group.route";
import { createVisualWorkflowRoutes } from "./routes/visual-workflow/visual-workflow.route";
import { createVisualWorkflowSlackChannelsRoutes } from "./routes/visual-workflow-slack-channels/visual-workflow-slack-channels.route";
import { createVisualWorkflowBatchRoutes } from "./routes/visual-workflow-batches/visual-workflow-batches.route";
import { createVisualWorkflowScopeRoutes } from "./routes/visual-workflow-scope/visual-workflow-scope.route";
import { createExternalTmsProviderCredentialRoutes } from "./routes/external-tms-provider-credential/external-tms-provider-credential.route";
import { createTmsProviderRoutes } from "./routes/tms-provider/tms-provider.route";
import { createTmsAgentAutomationRoutes } from "./routes/tms-agent-automation/tms-agent-automation.route";
import { createTmsDashboardSummaryRoutes } from "./routes/tms-dashboard-summary/tms-dashboard-summary.route";
import { createWebhookEndpointRoutes } from "./routes/webhook-endpoint/webhook-endpoint.route";
import { createCdnDestinationRoutes } from "./routes/cdn-destination/cdn-destination.route";
import { createHumanApprovalRoutes } from "./routes/human-approval/human-approval.route";

export type OrgScopedRouteOptions = {
  jobQueue: JobQueue<TranslationJobEventData>;
  providerAgentTranslationQueue: ProviderAgentTranslationQueue;
  providerAgentQaQueue: ProviderAgentQaQueue;
  providerAgentCommentQueue: ProviderAgentCommentQueue;
  providerAgentWritebackQueue: ProviderAgentWritebackQueue;
  fileStorageAdapter?: FileStorageAdapter;
  translationFileImportQueue?: TranslationFileImportQueue;
  translationQaScanQueue?: TranslationQaScanQueue;
  projectContentSyncQueue?: ProjectContentSyncQueue;
  engineSetupQueue?: EngineSetupQueue;
  deferAfterResponse?: (task: () => Promise<unknown>) => void;
};

export type PublicApiRouteOptions = {
  deferAfterResponse?: (task: () => Promise<unknown>) => void;
  jobQueue: JobQueue<TranslationJobEventData>;
  fileStorageAdapter?: FileStorageAdapter;
};

export function createAuthRoutes() {
  return new Hono().route("/", authRoutes).route("/slack", createSlackOAuthRoutes());
}

export function createPublicApiRoutes(options: PublicApiRouteOptions) {
  return new Hono()
    .route(
      "/files",
      createPublicFileRoutes({
        deferAfterResponse: options.deferAfterResponse,
        fileStorageAdapter: options.fileStorageAdapter,
      }),
    )
    .route("/jobs", createPublicJobRoutes(options))
    .route("/projects", createPublicTranslationRoutes())
    .route(
      "/projects",
      createPublicTranslationSourceRoutes({
        deferAfterResponse: options.deferAfterResponse,
        fileStorageAdapter: options.fileStorageAdapter,
      }),
    )
    .route(
      "/projects",
      createPublicImageRoutes({ fileStorageAdapter: options.fileStorageAdapter }),
    );
}

export function createOrgInboxRoutes(options: OrgScopedRouteOptions) {
  return new Hono()
    .route(
      "/conversations",
      createConversationRoutes({
        fileStorageAdapter: options.fileStorageAdapter,
        deferAfterResponse: options.deferAfterResponse,
      }),
    )
    .route("/workflow-approvals", createHumanApprovalRoutes());
}

export function createOrgKnowledgeRoutes(
  options: Pick<OrgScopedRouteOptions, "fileStorageAdapter" | "engineSetupQueue"> = {},
) {
  return new Hono()
    .route(
      "/engine-setup",
      createEngineSetupRoutes({
        engineSetupQueue: options.engineSetupQueue ?? createEngineSetupQueue(),
      }),
    )
    .route("/glossaries", createGlossaryRoutes())
    .route("/knowledge-memory", createKnowledgeMemoryRoutes())
    .route("/translation-memories", createMemoryRoutes());
}

export function createOrgProjectsRoutes(options: OrgScopedRouteOptions) {
  return new Hono()
    .route("/projects", createProjectRoutes(options))
    .route(
      "/jobs",
      createWorkspaceJobRoutes({
        jobQueue: options.jobQueue,
        providerAgentTranslationQueue: options.providerAgentTranslationQueue,
        providerAgentQaQueue: options.providerAgentQaQueue,
        providerAgentCommentQueue: options.providerAgentCommentQueue,
        providerAgentWritebackQueue: options.providerAgentWritebackQueue,
      }),
    )
    .route("/files", createFileRoutes({ fileStorageAdapter: options.fileStorageAdapter }))
    .route("/automations/assistant", createAutomationAssistantRoutes())
    .route(
      "/automations",
      createWorkspaceAutomationRoutes({ fileStorageAdapter: options.fileStorageAdapter }),
    )
    .route("/visual-workflows", createVisualWorkflowRoutes())
    .route("/visual-workflow-slack-channels", createVisualWorkflowSlackChannelsRoutes())
    .route("/visual-workflow-batches", createVisualWorkflowBatchRoutes())
    .route("/visual-workflow-scope", createVisualWorkflowScopeRoutes())
    .route("/language-groups", createLanguageGroupRoutes());
}

export function createOrgTmsRoutes(options: OrgScopedRouteOptions) {
  return new Hono()
    .route("/external-tms-provider-credential", createExternalTmsProviderCredentialRoutes())
    .route(
      "/tms-provider",
      createTmsProviderRoutes({
        providerAgentTranslationQueue: options.providerAgentTranslationQueue,
      }),
    )
    .route("/tms-agent-automation", createTmsAgentAutomationRoutes())
    .route("/tms-dashboard-summary", createTmsDashboardSummaryRoutes())
    .route("/provider-credential", createProviderCredentialRoutes());
}

export function createOrgIntegrationsRoutes() {
  return new Hono()
    .route("/contentful-connections", createContentfulConnectionRoutes())
    .route("/webflow-connections", createWebflowConnectionRoutes())
    .route("/mcp-server-connections", createMcpServerConnectionRoutes())
    .route("/storyblok-connections", createStoryblokConnectionRoutes())
    .route("/semrush-connections", createSemrushConnectionRoutes())
    .route("/zernio-connections", createZernioConnectionRoutes())
    .route("/ahrefs-connections", createAhrefsConnectionRoutes())
    .route("/pipes", createPipesRoutes())
    .route("/braze", createBrazeRoutes())
    .route("/loops", createLoopsRoutes())
    .route("/customer-io", createCustomerIoRoutes())
    .route("/hubspot", createHubspotRoutes())
    .route("/mailchimp", createMailchimpRoutes())
    .route("/linear", createLinearRoutes())
    .route("/iterable", createIterableRoutes())
    .route("/intercom-connections", createIntercomConnectionRoutes())
    .route("/canva-connections", createCanvaConnectionRoutes())
    .route("/figma-connections", createFigmaConnectionRoutes())
    .route("/sanity-connections", createSanityConnectionRoutes())
    .route("/google-drive", createGoogleDriveRoutes());
}

export function createOrgAgentsRoutes() {
  return new Hono()
    .route("/agent-email", createAgentEmailRoutes())
    .route("/agent-slack", createAgentSlackRoutes())
    .route("/slack-connect", createSlackConnectRoutes())
    .route("/github-installation", createGithubInstallationRoutes())
    .route("/gitlab", createGitlabRoutes())
    .route("/bitbucket", createBitbucketRoutes())
    .route("/intercom", createIntercomRoutes())
    .route("/sanity", createSanityRoutes());
}

export function createOrgWorkspaceRoutes(
  options: Pick<OrgScopedRouteOptions, "fileStorageAdapter"> = {},
) {
  return new Hono()
    .route("/webhook-endpoints", createWebhookEndpointRoutes())
    .route("/cdn-destinations", createCdnDestinationRoutes())
    .route(
      "/sample-workspace",
      createSampleWorkspaceRoutes({ fileStorageAdapter: options.fileStorageAdapter }),
    );
}

export function createOrgScopedAppRoutes(options: OrgScopedRouteOptions) {
  return new Hono()
    .route("/", createOrgInboxRoutes(options))
    .route("/", createOrgKnowledgeRoutes(options))
    .route("/", createOrgProjectsRoutes(options))
    .route("/", createOrgTmsRoutes(options))
    .route("/", createOrgIntegrationsRoutes())
    .route("/", createOrgAgentsRoutes())
    .route("/", createOrgWorkspaceRoutes(options));
}
