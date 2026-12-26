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
import "server-only";

import { and, asc, desc, eq, inArray, isNotNull, isNull, lte, or, sql } from "drizzle-orm";

import { isWorkspaceOperatorRole } from "@/api/auth/policy";
import { db, schema, type DatabaseClient } from "@/lib/database/client";
import { err, isErr, ok, type Result } from "@/lib/primitives/result/results";
import {
  excludeReplacingWorkosMembershipSql,
  isInvitedPlaceholderWorkosUserId,
} from "@/lib/workos/constants";
import { isValidAutomationTimeZone } from "@/lib/agents/automation-time-zones";
import { getAhrefsPipesConnectionStatus, resolveAhrefsPipesWorkosUserId } from "@/lib/ahrefs/pipes";
import { getBrazePipesConnectionStatus, resolveBrazePipesWorkosUserId } from "@/lib/braze/pipes";
import {
  getHubspotPipesConnectionStatus,
  resolveHubspotPipesWorkosUserId,
} from "@/lib/hubspot/pipes";
import {
  getIterablePipesConnectionStatus,
  resolveIterablePipesWorkosUserId,
} from "@/lib/iterable/pipes";
import { getLoopsPipesConnectionStatus, resolveLoopsPipesWorkosUserId } from "@/lib/loops/pipes";
import {
  getMailchimpPipesConnectionStatus,
  resolveMailchimpPipesWorkosUserId,
} from "@/lib/mailchimp/pipes";
import { loadBrazeRestEndpoint } from "@/lib/braze/settings";
import { areBrazeSourceLocalesCompatible } from "@/lib/braze/locale";
import {
  getCustomerIoPipesConnectionStatus,
  resolveCustomerIoPipesWorkosUserId,
} from "@/lib/customer-io/pipes";
import {
  getIntercomPipesConnectionStatus,
  resolveIntercomPipesWorkosUserId,
} from "@/lib/intercom/pipes";
import {
  intercomLocalesShareLanguage,
  mapProjectLocalesToIntercom,
} from "@/lib/intercom/intercom-locale";
import { getSanityPipesConnectionStatus, resolveSanityPipesWorkosUserId } from "@/lib/sanity/pipes";
import {
  areSanitySourceLocalesCompatible,
  mapProjectLocalesToSanity,
} from "@/lib/sanity/sanity-locale";
import { WebflowDataClient } from "@/lib/webflow/client";
import { loadWebflowConnectionWithToken } from "@/lib/webflow/webflow-connection-access";
import { loadStoryblokConnectionWithToken } from "@/lib/storyblok/storyblok-connection-access";
import { getNotionPipesConnectionStatus, resolveNotionPipesWorkosUserId } from "@/lib/notion/pipes";
import { getZendeskConnection } from "@/lib/zendesk/connections";
import {
  areWebflowSourceLocalesCompatible,
  mapProjectLocalesToWebflow,
  normalizeWebflowLocaleTag,
} from "@/lib/webflow/webflow-locale";
import { getEmailPipesConnectionStatus, resolveEmailPipesWorkosUserId } from "@/lib/email/pipes";
import { resolveBitbucketCredentialOwner } from "@/lib/bitbucket/pipes";
import { getGitLabConnection } from "@/lib/gitlab/connections";
import { getGitLabPipesConnectionStatus, resolveGitLabPipesWorkosUserId } from "@/lib/gitlab/pipes";
import {
  getGoogleDrivePipesConnectionStatus,
  resolveGoogleDrivePipesWorkosUserId,
} from "@/lib/google-drive/pipes";
import { lockSemrushConnectionForUpdate } from "@/lib/semrush/connections";
import { lockZernioConnectionForUpdate } from "@/lib/zernio/connections";
import { crowdinAuth } from "@/lib/providers/adapters/crowdin/crowdin-auth";
import { parseProviderProjectId } from "@/lib/providers/jobs/tms-provider-resource-id";
import { enqueueAutomationRunStartedActivity } from "@/lib/activity-log/job-automation-events";
import type { ActivityActorKind } from "@/lib/activity-log/activity-log-contract";

import { hasWorkspaceAutomationGithubWorkflow } from "./workspace-automation-github-mapping";
import { resolveNextRunAtForWorkspaceAutomation } from "./workspace-automation-schedule";
import { hasWorkspaceAutomationScheduledWorkflow } from "./workspace-automation-scheduled-workflow";
import {
  validateWorkspaceAutomationSkills,
  type WorkspaceAutomationSkillValidationCode,
} from "./workspace-automation-skills";
import {
  contentSyncFingerprintFromConfig,
  resolveContentSyncRepositoryTarget,
  resolveContentSyncTriggerConfig,
  validateContentSyncConfig,
} from "./content-sync/content-sync-config";
import {
  normalizeContentSyncConfig,
  resolveWorkspaceAutomationKind,
  type ContentSyncConfig,
  type WorkspaceAutomationKind,
} from "./content-sync/content-sync-types";
import {
  formatWorkspaceAutomationAuthorName,
  hasWorkspaceAutomationAssignTranslateWithAgentTool,
  hasWorkspaceAutomationContentfulWorkflow,
  hasWorkspaceAutomationCreateIssueTool,
  hasWorkspaceAutomationCreateNativeTmsJobTool,
  hasWorkspaceAutomationBrazeTool,
  hasWorkspaceAutomationBrazeCampaignsTool,
  hasWorkspaceAutomationLoopsTool,
  hasWorkspaceAutomationHubspotTool,
  hasWorkspaceAutomationMailchimpTool,
  hasWorkspaceAutomationIterableTool,
  hasWorkspaceAutomationCustomerIoTool,
  hasWorkspaceAutomationIntercomTool,
  hasWorkspaceAutomationSanityTool,
  hasWorkspaceAutomationWebflowTool,
  hasWorkspaceAutomationStoryblokTool,
  hasWorkspaceAutomationZendeskTool,
  hasWorkspaceAutomationNotionTool,
  hasWorkspaceAutomationListIssuesTool,
  hoistLegacyWorkspaceAutomationProjectId,
  normalizeRepositoryTarget,
  normalizeSkillIds,
  normalizeToolConfig,
  normalizeTriggerConfig,
  readOptionalProjectId,
  resolveWorkspaceAutomationModel,
  workspaceAutomationConfigSchema,
  type UpdateWorkspaceAutomationError,
  type WorkspaceAutomationConfigValidationError,
  type WorkspaceAutomationModel,
  type WorkspaceAutomationRecord,
  type WorkspaceAutomationRepositoryTarget,
  type WorkspaceAutomationRunRecord,
  type WorkspaceAutomationRunStatus,
  type WorkspaceAutomationRunTriggerSource,
  type WorkspaceAutomationStatus,
  type WorkspaceAutomationToolConfig,
  type WorkspaceAutomationVersionConflictError,
  type WorkspaceAutomationTriggerConfig,
} from "./workspace-automation-types";

type AutomationRow = typeof schema.workspaceAutomations.$inferSelect;
type AutomationRunRow = typeof schema.workspaceAutomationRuns.$inferSelect;

type AutomationAuthor = {
  firstName: string | null;
  lastName: string | null;
  email: string | null;
};

export function workspaceAutomationNeedsProject(input: {
  triggerConfig: WorkspaceAutomationTriggerConfig;
  toolConfig: WorkspaceAutomationToolConfig;
  kind?: WorkspaceAutomationKind;
}): boolean {
  if (resolveWorkspaceAutomationKind(input.kind) === "content_sync") {
    return true;
  }
  if (input.triggerConfig.mode === "source_upload") {
    return true;
  }
  if (hasWorkspaceAutomationContentfulWorkflow(input.toolConfig)) {
    return true;
  }
  if (hasWorkspaceAutomationIntercomTool(input.toolConfig)) {
    return true;
  }
  if (hasWorkspaceAutomationSanityTool(input.toolConfig)) {
    return true;
  }
  if (
    hasWorkspaceAutomationBrazeTool(input.toolConfig) ||
    hasWorkspaceAutomationBrazeCampaignsTool(input.toolConfig) ||
    hasWorkspaceAutomationLoopsTool(input.toolConfig) ||
    hasWorkspaceAutomationHubspotTool(input.toolConfig) ||
    hasWorkspaceAutomationMailchimpTool(input.toolConfig) ||
    hasWorkspaceAutomationIterableTool(input.toolConfig)
  ) {
    return true;
  }
  if (
    hasWorkspaceAutomationCreateNativeTmsJobTool(input.toolConfig) ||
    hasWorkspaceAutomationAssignTranslateWithAgentTool(input.toolConfig)
  ) {
    return true;
  }
  if (
    hasWorkspaceAutomationListIssuesTool(input.toolConfig) ||
    hasWorkspaceAutomationCreateIssueTool(input.toolConfig)
  ) {
    return true;
  }
  return hasWorkspaceAutomationGithubWorkflow(input.toolConfig);
}

const SKILL_VALIDATION_ERRORS = {
  skill_not_found: {
    code: "skill_not_found",
    message: "A selected skill is no longer available. Remove it and try again.",
  },
  skill_trigger_incompatible: {
    code: "skill_trigger_incompatible",
    message: "A selected skill does not work with this trigger.",
  },
  skill_tools_required: {
    code: "skill_tools_required",
    message: "A selected skill needs a tool that is not enabled.",
  },
  cms_translation_skills_exclusive: {
    code: "cms_translation_skills_exclusive",
    message: "Choose one CMS translation skill per automation.",
  },
} as const satisfies Record<
  WorkspaceAutomationSkillValidationCode,
  WorkspaceAutomationConfigValidationError
>;

function validateWorkspaceAutomationConfig(input: {
  projectId?: string | null;
  triggerConfig: WorkspaceAutomationTriggerConfig;
  repositoryTarget: WorkspaceAutomationRepositoryTarget;
  toolConfig: WorkspaceAutomationToolConfig;
  skillIds?: readonly string[];
  kind?: WorkspaceAutomationKind;
  syncConfig?: ContentSyncConfig | null;
}): Result<void, WorkspaceAutomationConfigValidationError> {
  const projectId = readOptionalProjectId(input.projectId);
  const kind = resolveWorkspaceAutomationKind(input.kind);
  if (kind === "content_sync") {
    const syncValidation = validateContentSyncConfig(input.syncConfig ?? null);
    if (isErr(syncValidation)) {
      return syncValidation;
    }
  }
  if (
    workspaceAutomationNeedsProject({
      triggerConfig: input.triggerConfig,
      toolConfig: input.toolConfig,
      kind,
    }) &&
    !projectId
  ) {
    return err({
      code: "project_required",
      message: "Choose a Hyperlocalise project for this automation.",
    });
  }

  if (kind === "content_sync") {
    return ok(undefined);
  }

  const skillIds = input.skillIds ?? [];
  if (
    skillIds.includes("translate-braze-email-templates") &&
    skillIds.includes("translate-braze-campaigns")
  ) {
    return err({
      code: "braze_skills_exclusive",
      message: "Choose either Braze Email Templates or Braze Campaigns & Canvas, not both.",
    });
  }

  const skillProblem = validateWorkspaceAutomationSkills({
    skillIds,
    triggerMode: input.triggerConfig.mode,
    toolConfig: input.toolConfig,
  });
  if (skillProblem) {
    return err(SKILL_VALIDATION_ERRORS[skillProblem]);
  }

  const githubTools = input.toolConfig.github;
  const githubCommentEnabled = Boolean(input.toolConfig.githubComment?.enabled);
  const gitlabTools = input.toolConfig.gitlab;
  const githubTargetSelected =
    input.repositoryTarget.kind === "github" &&
    Boolean(input.repositoryTarget.githubInstallationRepositoryId);
  const gitlabTargetSelected =
    input.repositoryTarget.kind === "gitlab" &&
    Boolean(input.repositoryTarget.gitlabPathWithNamespace);

  const bitbucketTools = input.toolConfig.bitbucket;
  const bitbucketTargetSelected =
    input.repositoryTarget.kind === "bitbucket" &&
    Boolean(input.repositoryTarget.bitbucketRepositoryFullName);

  if (
    bitbucketTools?.enabled &&
    (githubTools?.enabled || githubCommentEnabled || gitlabTools?.enabled)
  ) {
    return err({
      code: "bitbucket_repository_exclusive",
      message: "Bitbucket can't be enabled with GitHub or GitLab on the same automation.",
    });
  }

  if (bitbucketTools?.enabled) {
    if (!bitbucketTargetSelected) {
      return err({
        code: "bitbucket_repository_target_required",
        message: "Enabled Bitbucket tools require a Bitbucket repository target.",
      });
    }

    if (input.triggerConfig.mode !== "manual" && input.triggerConfig.mode !== "scheduled") {
      return err({
        code: "bitbucket_agent_trigger_required",
        message: "Bitbucket repo agent automations support scheduled or manual triggers only.",
      });
    }
  }

  if ((githubTools?.enabled || githubCommentEnabled) && gitlabTools?.enabled) {
    return err({
      code: "gitlab_github_exclusive",
      message: "GitHub and GitLab cannot be enabled on the same automation.",
    });
  }

  if (githubTools?.enabled || githubCommentEnabled) {
    if (!githubTargetSelected) {
      return err({
        code: "github_repository_target_required",
        message: "Enabled GitHub tools require a GitHub repository target.",
      });
    }
  }

  if (gitlabTools?.enabled) {
    if (!gitlabTargetSelected) {
      return err({
        code: "gitlab_repository_target_required",
        message: "Enabled GitLab tools require a GitLab project target.",
      });
    }

    if (input.triggerConfig.mode !== "manual" && input.triggerConfig.mode !== "scheduled") {
      return err({
        code: "gitlab_agent_trigger_required",
        message: "GitLab repo agent automations support scheduled or manual triggers only.",
      });
    }
  }

  if (
    input.triggerConfig.mode === "github" &&
    (!input.triggerConfig.branches || input.triggerConfig.branches.length === 0)
  ) {
    return err({
      code: "github_push_branches_required",
      message: "GitHub triggers require at least one branch pattern.",
    });
  }

  if (
    input.triggerConfig.mode === "github" &&
    input.triggerConfig.events &&
    input.triggerConfig.events.length === 0
  ) {
    return err({
      code: "github_events_required",
      message: "GitHub triggers require at least one event.",
    });
  }

  if (
    input.triggerConfig.mode === "scheduled" &&
    !hasWorkspaceAutomationScheduledWorkflow(input.toolConfig)
  ) {
    return err({
      code: "scheduled_workflow_required",
      message:
        "Scheduled automations require at least one GitHub, GitLab, Contentful, Intercom, Sanity, Webflow, Google Drive, Braze, Customer.io, Queries, Web Search, or Crowdin workflow tool.",
    });
  }

  if (
    input.triggerConfig.mode === "scheduled" &&
    input.triggerConfig.schedule &&
    !isValidAutomationTimeZone(input.triggerConfig.schedule.timezone)
  ) {
    return err({
      code: "invalid_automation_timezone",
      message: "Choose a valid timezone for the schedule.",
    });
  }

  const contentfulTools = input.toolConfig.contentful;
  if (contentfulTools?.enabled) {
    if (!contentfulTools.connectionId) {
      return err({
        code: "contentful_connection_required",
        message: "Enabled Contentful tools require a Contentful connection.",
      });
    }
    if (contentfulTools.targetLocales.length === 0) {
      return err({
        code: "contentful_target_locales_required",
        message: "Enabled Contentful tools require at least one target locale.",
      });
    }
    if (input.triggerConfig.mode === "scheduled" && !contentfulTools.entryId?.trim()) {
      return err({
        code: "contentful_entry_id_required",
        message: "Scheduled Contentful automations require an entry ID.",
      });
    }
  }

  const intercomTools = input.toolConfig.intercom;
  if (intercomTools?.enabled) {
    if (!intercomTools.helpCenterId?.trim()) {
      return err({
        code: "intercom_help_center_required",
        message: "Choose an Intercom Help Center for this automation.",
      });
    }
    const helpCenterLocales =
      intercomTools.helpCenterLocales.length > 0
        ? intercomTools.helpCenterLocales
        : intercomTools.targetLocales;
    if (helpCenterLocales.length === 0) {
      return err({
        code: "intercom_help_center_required",
        message: "Choose an Intercom Help Center for this automation.",
      });
    }
  }

  const sanityTools = input.toolConfig.sanity;
  if (sanityTools?.enabled) {
    if (!sanityTools.projectId?.trim() || !sanityTools.dataset?.trim()) {
      return err({
        code: "sanity_project_required",
        message: "Choose a Sanity project and dataset for this automation.",
      });
    }
    if (sanityTools.documentTypes.length === 0) {
      return err({
        code: "sanity_document_types_required",
        message: "Choose at least one Sanity document type to import.",
      });
    }
    const sanityLanguages =
      sanityTools.languages.length > 0 ? sanityTools.languages : sanityTools.targetLocales;
    if (sanityLanguages.length === 0) {
      return err({
        code: "sanity_project_required",
        message: "Choose a Sanity project and dataset for this automation.",
      });
    }
  }

  const slackTools = input.toolConfig.slack;
  if (slackTools?.enabled && !slackTools.channelId) {
    return err({
      code: "slack_channel_required",
      message: "Choose a Slack channel for automation notifications.",
    });
  }

  const emailTools = input.toolConfig.email;
  if (emailTools?.enabled) {
    if (!emailTools.recipients || emailTools.recipients.length === 0) {
      return err({
        code: "email_recipients_required",
        message: "Add at least one email recipient for automation notifications.",
      });
    }
    if (!emailTools.from?.trim()) {
      return err({
        code: "email_from_required",
        message: "Add a verified sender address for email notifications.",
      });
    }
  }

  const createNativeTmsJob = input.toolConfig.createNativeTmsJob;
  if (createNativeTmsJob?.enabled) {
    if (
      !createNativeTmsJob.useProjectTargetLocales &&
      createNativeTmsJob.targetLocales.length === 0
    ) {
      return err({
        code: "create_native_tms_job_target_locales_required",
        message: "Create job requires at least one target locale.",
      });
    }
  }

  if (
    hasWorkspaceAutomationAssignTranslateWithAgentTool(input.toolConfig) &&
    !hasWorkspaceAutomationCreateNativeTmsJobTool(input.toolConfig)
  ) {
    return err({
      code: "assign_translate_with_agent_requires_create_job",
      message: "Translate with agent requires Create job to be enabled.",
    });
  }

  if (
    input.triggerConfig.mode === "source_upload" &&
    !hasWorkspaceAutomationCreateNativeTmsJobTool(input.toolConfig)
  ) {
    return err({
      code: "source_upload_workflow_required",
      message: "Source upload triggers require Create job to be enabled.",
    });
  }

  if (input.triggerConfig.mode === "google_drive") {
    const googleDrive = input.toolConfig.googleDrive;
    if (!googleDrive?.enabled || (!googleDrive.folderIds.length && !googleDrive.fileIds.length)) {
      return err({
        code: "google_drive_trigger_requires_files",
        message: "The Google Drive trigger needs Google Drive folders or files to watch.",
      });
    }
  }

  const mcpTools = input.toolConfig.mcp;
  if (mcpTools?.enabled && !mcpTools.connectionId) {
    return err({
      code: "mcp_connection_required",
      message: "Enabled MCP Server tools require an MCP server connection.",
    });
  }

  const semrushTools = input.toolConfig.semrush;
  if (semrushTools?.enabled && !semrushTools.connectionId) {
    return err({
      code: "semrush_connection_required",
      message: "Enabled Semrush tools require a Semrush connection.",
    });
  }

  const zernioTools = input.toolConfig.zernio;
  if (zernioTools?.enabled && !zernioTools.connectionId) {
    return err({
      code: "zernio_connection_required",
      message: "Enabled Zernio tools require a Zernio connection.",
    });
  }

  const crowdinTools = input.toolConfig.crowdin;
  if (crowdinTools?.enabled && !readOptionalProjectId(crowdinTools.projectId)) {
    return err({
      code: "crowdin_project_required",
      message: "Enabled Crowdin tools require a Crowdin-linked project.",
    });
  }

  return ok(undefined);
}

export async function validateWorkspaceAutomationIntegrations(input: {
  organizationId: string;
  projectId?: string | null;
  toolConfig: WorkspaceAutomationToolConfig;
  db?: DatabaseClient;
  /**
   * When true, locks the selected Semrush connection row for update so a
   * concurrent delete cannot remove it before the automation write commits.
   * Requires `db` to be a transaction client.
   */
  lockSemrushConnection?: boolean;
  /**
   * When true, locks the selected Zernio connection row for update so a
   * concurrent delete cannot remove it before the automation write commits.
   * Requires `db` to be a transaction client.
   */
  lockZernioConnection?: boolean;
}): Promise<Result<void, WorkspaceAutomationConfigValidationError>> {
  const database = input.db ?? db;

  if (input.toolConfig.slack?.enabled) {
    const [connector] = await database
      .select({ enabled: schema.connectors.enabled })
      .from(schema.connectors)
      .where(
        and(
          eq(schema.connectors.organizationId, input.organizationId),
          eq(schema.connectors.kind, "slack"),
        ),
      )
      .limit(1);

    if (!connector?.enabled) {
      return err({
        code: "slack_not_connected",
        message: "Enable the Slack integration before using Slack notifications.",
      });
    }
  }

  if (input.toolConfig.email?.enabled) {
    const workosUserId = input.toolConfig.email.workosUserId;
    if (!workosUserId) {
      return err({
        code: "email_provider_not_connected",
        message: "Connect an email provider in Integrations before using email notifications.",
      });
    }

    const provider = input.toolConfig.email.provider ?? "resend";
    const status = await getEmailPipesConnectionStatus({
      provider,
      localOrganizationId: input.organizationId,
      workosUserId,
    });
    if (isErr(status)) {
      if (status.error.code === "email_pipes_needs_reauthorization") {
        return err({
          code: "email_pipes_needs_reauthorization",
          message: "Reconnect your email provider in Integrations, then try again.",
        });
      }
      if (status.error.code === "email_provider_not_connected") {
        return err({
          code: "email_provider_not_connected",
          message: "Connect an email provider in Integrations before using email notifications.",
        });
      }
      return err({
        code: "email_pipes_unavailable",
        message: "email providers isn't available right now. Contact support if this continues.",
      });
    }

    if (status.value.needsReauthorization) {
      return err({
        code: "email_pipes_needs_reauthorization",
        message: "Reconnect your email provider in Integrations, then try again.",
      });
    }

    if (!status.value.connected) {
      return err({
        code: "email_provider_not_connected",
        message: "Connect an email provider in Integrations before using email notifications.",
      });
    }
  }

  if (input.toolConfig.mcp?.enabled) {
    const connectionId = input.toolConfig.mcp.connectionId;
    if (!connectionId) {
      return err({
        code: "mcp_connection_required",
        message: "Enabled MCP Server tools require an MCP server connection.",
      });
    }

    const [connection] = await database
      .select({
        id: schema.mcpServerConnections.id,
        enabled: schema.mcpServerConnections.enabled,
      })
      .from(schema.mcpServerConnections)
      .where(
        and(
          eq(schema.mcpServerConnections.organizationId, input.organizationId),
          eq(schema.mcpServerConnections.id, connectionId),
        ),
      )
      .limit(1);

    if (!connection) {
      return err({
        code: "mcp_connection_not_found",
        message: "The selected MCP server connection was not found. Choose another connection.",
      });
    }

    if (!connection.enabled) {
      return err({
        code: "mcp_not_connected",
        message: "Enable the selected MCP server connection in Integrations before using it.",
      });
    }
  }

  if (input.toolConfig.semrush?.enabled) {
    const connectionId = input.toolConfig.semrush.connectionId;
    if (!connectionId) {
      return err({
        code: "semrush_connection_required",
        message: "Enabled Semrush tools require a Semrush connection.",
      });
    }

    const connection = input.lockSemrushConnection
      ? await lockSemrushConnectionForUpdate({
          organizationId: input.organizationId,
          connectionId,
          db: database,
        })
      : ((
          await database
            .select({
              id: schema.semrushConnections.id,
              enabled: schema.semrushConnections.enabled,
              validationStatus: schema.semrushConnections.validationStatus,
            })
            .from(schema.semrushConnections)
            .where(
              and(
                eq(schema.semrushConnections.organizationId, input.organizationId),
                eq(schema.semrushConnections.id, connectionId),
              ),
            )
            .limit(1)
        )[0] ?? null);

    if (!connection) {
      return err({
        code: "semrush_connection_not_found",
        message: "The selected Semrush connection was not found. Choose another connection.",
      });
    }

    if (!connection.enabled || connection.validationStatus !== "valid") {
      return err({
        code: "semrush_not_connected",
        message: "Enable the selected Semrush connection in Integrations before using it.",
      });
    }
  }

  if (input.toolConfig.zernio?.enabled) {
    const connectionId = input.toolConfig.zernio.connectionId;
    if (!connectionId) {
      return err({
        code: "zernio_connection_required",
        message: "Enabled Zernio tools require a Zernio connection.",
      });
    }

    const connection = input.lockZernioConnection
      ? await lockZernioConnectionForUpdate({
          organizationId: input.organizationId,
          connectionId,
          db: database,
        })
      : ((
          await database
            .select({
              id: schema.zernioConnections.id,
              enabled: schema.zernioConnections.enabled,
              validationStatus: schema.zernioConnections.validationStatus,
            })
            .from(schema.zernioConnections)
            .where(
              and(
                eq(schema.zernioConnections.organizationId, input.organizationId),
                eq(schema.zernioConnections.id, connectionId),
              ),
            )
            .limit(1)
        )[0] ?? null);

    if (!connection) {
      return err({
        code: "zernio_connection_not_found",
        message: "The selected Zernio connection was not found. Choose another connection.",
      });
    }

    if (!connection.enabled || connection.validationStatus !== "valid") {
      return err({
        code: "zernio_not_connected",
        message: "Enable the selected Zernio connection in Integrations before using it.",
      });
    }
  }

  if (input.toolConfig.ahrefs?.enabled) {
    const workosUserId = input.toolConfig.ahrefs.workosUserId;
    if (!workosUserId) {
      return err({
        code: "ahrefs_not_connected",
        message: "Connect Ahrefs in Integrations before using it.",
      });
    }

    const status = await getAhrefsPipesConnectionStatus({
      localOrganizationId: input.organizationId,
      workosUserId,
    });
    if (isErr(status)) {
      return err({
        code: "ahrefs_pipes_unavailable",
        message: "Ahrefs isn't available right now. Contact support if this continues.",
      });
    }

    if (status.value.needsReauthorization) {
      return err({
        code: "ahrefs_pipes_needs_reauthorization",
        message: "Reconnect Ahrefs in Integrations, then try again.",
      });
    }

    if (!status.value.connected) {
      return err({
        code: "ahrefs_not_connected",
        message: "Connect Ahrefs in Integrations before using it.",
      });
    }
  }

  if (
    input.toolConfig.gitlab?.enabled &&
    !(await getGitLabConnection({ organizationId: input.organizationId }))
  ) {
    const workosUserId = input.toolConfig.gitlab.workosUserId;
    if (!workosUserId) {
      return err({
        code: "gitlab_not_connected",
        message: "Connect GitLab in Integrations before using it.",
      });
    }

    const status = await getGitLabPipesConnectionStatus({
      localOrganizationId: input.organizationId,
      workosUserId,
    });
    if (isErr(status)) {
      return err({
        code: "gitlab_pipes_unavailable",
        message: "GitLab isn't available right now. Contact support if this continues.",
      });
    }

    if (status.value.needsReauthorization) {
      return err({
        code: "gitlab_pipes_needs_reauthorization",
        message: "Reconnect GitLab in Integrations, then try again.",
      });
    }

    if (!status.value.connected) {
      return err({
        code: "gitlab_not_connected",
        message: "Connect GitLab in Integrations before using it.",
      });
    }
  }

  if (
    input.toolConfig.bitbucket?.enabled &&
    !(await resolveBitbucketCredentialOwner({ localOrganizationId: input.organizationId }))
  ) {
    return err({
      code: "bitbucket_not_connected",
      message: "Connect Bitbucket in Integrations before using it.",
    });
  }

  if (input.toolConfig.intercom?.enabled) {
    const intercom = input.toolConfig.intercom;
    const workosUserId = intercom.workosUserId;
    if (!workosUserId) {
      return err({
        code: "intercom_not_connected",
        message: "Connect Intercom in Integrations before using it.",
      });
    }

    const status = await getIntercomPipesConnectionStatus({
      localOrganizationId: input.organizationId,
      workosUserId,
    });
    if (isErr(status)) {
      return err({
        code: "intercom_pipes_unavailable",
        message: "Intercom isn't available right now. Contact support if this continues.",
      });
    }

    if (status.value.needsReauthorization) {
      return err({
        code: "intercom_pipes_needs_reauthorization",
        message: "Reconnect Intercom in Integrations, then try again.",
      });
    }

    if (!status.value.connected) {
      return err({
        code: "intercom_not_connected",
        message: "Connect Intercom in Integrations before using it.",
      });
    }

    const projectId = readOptionalProjectId(input.projectId);
    if (projectId) {
      const [project] = await database
        .select({
          sourceLocale: schema.projects.sourceLocale,
          targetLocales: schema.projects.targetLocales,
        })
        .from(schema.projects)
        .where(
          and(
            eq(schema.projects.organizationId, input.organizationId),
            eq(schema.projects.id, projectId),
          ),
        )
        .limit(1);

      if (project) {
        const projectSourceLocale = project.sourceLocale ?? "en";
        const configuredSourceLocale = intercom.sourceLocale?.trim();
        if (
          configuredSourceLocale &&
          !intercomLocalesShareLanguage(configuredSourceLocale, projectSourceLocale)
        ) {
          return err({
            code: "intercom_source_locale_mismatch",
            message:
              "The Intercom source locale must be the same language as the project source locale.",
          });
        }

        const helpCenterLocales =
          intercom.helpCenterLocales.length > 0
            ? intercom.helpCenterLocales
            : intercom.targetLocales;
        const localeMapping = mapProjectLocalesToIntercom({
          projectSourceLocale,
          projectTargetLocales: Array.isArray(project.targetLocales)
            ? project.targetLocales.filter((locale): locale is string => typeof locale === "string")
            : [],
          intercomLocales: helpCenterLocales,
          configuredSourceLocale: intercom.sourceLocale,
          configuredTargetLocales:
            intercom.targetLocales.length > 0 ? intercom.targetLocales : undefined,
        });

        if (!localeMapping.sourceIntercomLocale) {
          return err({
            code: "intercom_source_locale_unmapped",
            message: "The source locale does not match an Intercom Help Center locale.",
          });
        }

        const configuredTargets = intercom.targetLocales.filter(
          (locale) => locale.trim().length > 0,
        );
        if (configuredTargets.length > 0 && localeMapping.unmappedProjectTargets.length > 0) {
          return err({
            code: "intercom_target_locales_unmapped",
            message:
              "One or more selected Intercom target locales do not exist on this Help Center.",
          });
        }
      }
    }
  }

  if (input.toolConfig.googleDrive?.enabled) {
    const googleDrive = input.toolConfig.googleDrive;
    const workosUserId = googleDrive.workosUserId;
    if (!workosUserId) {
      return err({
        code: "google_drive_not_connected",
        message: "Connect Google Drive in Integrations before using it.",
      });
    }

    const status = await getGoogleDrivePipesConnectionStatus({
      localOrganizationId: input.organizationId,
      workosUserId,
    });
    if (isErr(status)) {
      return err({
        code: "google_drive_pipes_unavailable",
        message: "Google Drive isn't available right now. Contact support if this continues.",
      });
    }

    if (status.value.needsReauthorization) {
      return err({
        code: "google_drive_pipes_needs_reauthorization",
        message: "Reconnect Google Drive in Integrations, then try again.",
      });
    }

    if (!status.value.connected) {
      return err({
        code: "google_drive_not_connected",
        message: "Connect Google Drive in Integrations before using it.",
      });
    }

    if (!googleDrive.folderIds.length && !googleDrive.fileIds.length) {
      return err({
        code: "google_drive_folders_required",
        message: "Choose at least one connected Google Drive folder or file for this automation.",
      });
    }

    if (googleDrive.folderIds.length > 0) {
      const credentialOwner = googleDrive.workosUserId?.trim();
      if (!credentialOwner) {
        return err({
          code: "google_drive_not_connected",
          message: "Connect Google Drive in Integrations before using it.",
        });
      }
      const connectedFolders = await database
        .select({ id: schema.googleDriveFolders.id })
        .from(schema.googleDriveFolders)
        .where(
          and(
            eq(schema.googleDriveFolders.organizationId, input.organizationId),
            eq(schema.googleDriveFolders.connectedByWorkosUserId, credentialOwner),
            inArray(schema.googleDriveFolders.id, googleDrive.folderIds),
          ),
        );
      if (connectedFolders.length !== googleDrive.folderIds.length) {
        return err({
          code: "google_drive_folders_invalid",
          message: "One or more Google Drive folders are not connected for this workspace.",
        });
      }
    }

    const projectId = readOptionalProjectId(input.projectId);
    if (projectId) {
      const [project] = await database
        .select({ targetLocales: schema.projects.targetLocales })
        .from(schema.projects)
        .where(
          and(
            eq(schema.projects.organizationId, input.organizationId),
            eq(schema.projects.id, projectId),
          ),
        )
        .limit(1);

      if (project && googleDrive.targetLocales.length > 0) {
        const projectTargets = Array.isArray(project.targetLocales)
          ? project.targetLocales.filter((locale): locale is string => typeof locale === "string")
          : [];
        const allowed = new Set(projectTargets.map((locale) => locale.toLowerCase()));
        const invalid = googleDrive.targetLocales.some(
          (locale) => !allowed.has(locale.toLowerCase()),
        );
        if (invalid) {
          return err({
            code: "google_drive_target_locales_invalid",
            message: "Target locales must be a subset of the project target locales.",
          });
        }
      }
    }
  }

  if (input.toolConfig.sanity?.enabled) {
    const sanity = input.toolConfig.sanity;
    const workosUserId = sanity.workosUserId;
    if (!workosUserId) {
      return err({
        code: "sanity_not_connected",
        message: "Connect Sanity in Integrations before using it.",
      });
    }

    const status = await getSanityPipesConnectionStatus({
      localOrganizationId: input.organizationId,
      workosUserId,
    });
    if (isErr(status)) {
      return err({
        code: "sanity_pipes_unavailable",
        message: "Sanity isn't available right now. Contact support if this continues.",
      });
    }

    if (status.value.needsReauthorization) {
      return err({
        code: "sanity_pipes_needs_reauthorization",
        message: "Reconnect Sanity in Integrations, then try again.",
      });
    }

    if (!status.value.connected) {
      return err({
        code: "sanity_not_connected",
        message: "Connect Sanity in Integrations before using it.",
      });
    }

    const projectId = readOptionalProjectId(input.projectId);
    if (projectId) {
      const [project] = await database
        .select({
          sourceLocale: schema.projects.sourceLocale,
          targetLocales: schema.projects.targetLocales,
        })
        .from(schema.projects)
        .where(
          and(
            eq(schema.projects.organizationId, input.organizationId),
            eq(schema.projects.id, projectId),
          ),
        )
        .limit(1);

      if (project) {
        const projectSourceLocale = project.sourceLocale ?? "en";
        const configuredSourceLocale = sanity.sourceLocale?.trim();
        if (
          configuredSourceLocale &&
          !areSanitySourceLocalesCompatible(configuredSourceLocale, projectSourceLocale)
        ) {
          return err({
            code: "sanity_source_locale_mismatch",
            message:
              "The Sanity source locale must be the same language as the project source locale.",
          });
        }

        const sanityLanguages =
          sanity.languages.length > 0 ? sanity.languages : sanity.targetLocales;
        const localeMapping = mapProjectLocalesToSanity({
          projectSourceLocale,
          projectTargetLocales: Array.isArray(project.targetLocales)
            ? project.targetLocales.filter((locale): locale is string => typeof locale === "string")
            : [],
          intercomLocales: sanityLanguages,
          configuredSourceLocale: sanity.sourceLocale,
          configuredTargetLocales:
            sanity.targetLocales.length > 0 ? sanity.targetLocales : undefined,
        });

        if (!localeMapping.sourceIntercomLocale) {
          return err({
            code: "sanity_source_locale_unmapped",
            message: "The source locale does not match a Sanity language tag.",
          });
        }

        const configuredTargets = sanity.targetLocales.filter((locale) => locale.trim().length > 0);
        if (configuredTargets.length > 0 && localeMapping.unmappedProjectTargets.length > 0) {
          return err({
            code: "sanity_target_locales_unmapped",
            message: "One or more selected Sanity target locales do not exist on this dataset.",
          });
        }
      }
    }
  }

  if (input.toolConfig.webflow?.enabled) {
    const webflow = input.toolConfig.webflow;
    if (!webflow.connectionId) {
      return err({
        code: "webflow_connection_required",
        message: "Choose a Webflow connection.",
      });
    }
    if (webflow.collectionIds.length === 0) {
      return err({
        code: "webflow_collection_ids_required",
        message: "Choose at least one Webflow collection.",
      });
    }

    const loaded = await loadWebflowConnectionWithToken({
      organizationId: input.organizationId,
      connectionId: webflow.connectionId,
    });
    if (!loaded) {
      return err({
        code: "webflow_not_connected",
        message:
          "The selected Webflow connection was not found. Choose it again in the automation editor.",
      });
    }
    if (!loaded.token) {
      return err({
        code: "webflow_not_connected",
        message: "Reconnect Webflow in Integrations before using it.",
      });
    }

    const projectId = readOptionalProjectId(input.projectId);
    if (projectId) {
      const [project] = await database
        .select({
          sourceLocale: schema.projects.sourceLocale,
          targetLocales: schema.projects.targetLocales,
        })
        .from(schema.projects)
        .where(
          and(
            eq(schema.projects.organizationId, input.organizationId),
            eq(schema.projects.id, projectId),
          ),
        )
        .limit(1);

      if (project) {
        const client = new WebflowDataClient({ accessToken: loaded.token });
        const site = await client.getSite(webflow.siteId || loaded.connection.siteId);
        if (isErr(site)) {
          return err({
            code: "webflow_not_connected",
            message: site.error.message,
          });
        }

        const localeMapping = mapProjectLocalesToWebflow({
          projectSourceLocale: project.sourceLocale ?? "en",
          projectTargetLocales: Array.isArray(project.targetLocales)
            ? project.targetLocales.filter((locale): locale is string => typeof locale === "string")
            : [],
          webflowLocales: site.value.locales,
          configuredSourceLocale: webflow.sourceLocale,
          configuredTargetLocales:
            webflow.targetLocales.length > 0 ? webflow.targetLocales : undefined,
        });

        const primaryTag = normalizeWebflowLocaleTag(site.value.locales.primary.tag);
        const projectSource = normalizeWebflowLocaleTag(project.sourceLocale ?? "en");
        if (!areWebflowSourceLocalesCompatible(primaryTag, projectSource)) {
          return err({
            code: "webflow_source_locale_mismatch",
            message:
              "The Webflow primary locale must match the project source locale when saving this automation.",
          });
        }

        if (!localeMapping.sourceCmsLocaleId) {
          return err({
            code: "webflow_source_locale_mismatch",
            message: "The Webflow primary locale does not map to the configured source locale.",
          });
        }
      }
    }
  }

  if (input.toolConfig.storyblok?.enabled) {
    const storyblok = input.toolConfig.storyblok;
    if (!storyblok.connectionId) {
      return err({
        code: "storyblok_connection_required",
        message: "Choose a Storyblok connection.",
      });
    }
    const loaded = await loadStoryblokConnectionWithToken({
      organizationId: input.organizationId,
      connectionId: storyblok.connectionId,
    });
    if (!loaded) {
      return err({
        code: "storyblok_not_connected",
        message:
          "The selected Storyblok connection was not found. Choose it again in the automation editor.",
      });
    }
    if (!loaded.token) {
      return err({
        code: "storyblok_not_connected",
        message: "Reconnect Storyblok in Integrations before using it.",
      });
    }
  }

  if (input.toolConfig.zendesk?.enabled) {
    const { connectionId } = input.toolConfig.zendesk;
    if (!connectionId) {
      return err({
        code: "zendesk_connection_required",
        message: "Choose a Zendesk connection.",
      });
    }
    const connection = await getZendeskConnection({
      organizationId: input.organizationId,
      connectionId,
    });
    if (!connection) {
      return err({
        code: "zendesk_not_connected",
        message:
          "The selected Zendesk connection was not found. Choose it again in the automation editor.",
      });
    }
  }

  if (input.toolConfig.notion?.enabled) {
    const { sources, workosUserId } = input.toolConfig.notion;
    if (!workosUserId) {
      return err({
        code: "notion_not_connected",
        message: "Connect Notion in Integrations before using it.",
      });
    }
    const status = await getNotionPipesConnectionStatus({
      localOrganizationId: input.organizationId,
      workosUserId,
    });
    if (isErr(status)) {
      return err({
        code: "notion_unavailable",
        message: "Notion isn't available right now. Contact support if this continues.",
      });
    }
    if (status.value.needsReauthorization) {
      return err({
        code: "notion_needs_reauthorization",
        message: "Reconnect Notion in Integrations, then try again.",
      });
    }
    if (!status.value.connected) {
      return err({
        code: "notion_not_connected",
        message: "Connect Notion in Integrations before using it.",
      });
    }
    if (sources.length === 0) {
      return err({
        code: "notion_sources_required",
        message: "Choose at least one Notion page or database.",
      });
    }
  }

  const cmsToolCount = [
    hasWorkspaceAutomationIntercomTool(input.toolConfig),
    hasWorkspaceAutomationSanityTool(input.toolConfig),
    hasWorkspaceAutomationWebflowTool(input.toolConfig),
    hasWorkspaceAutomationStoryblokTool(input.toolConfig),
    hasWorkspaceAutomationZendeskTool(input.toolConfig),
    hasWorkspaceAutomationNotionTool(input.toolConfig),
    hasWorkspaceAutomationBrazeTool(input.toolConfig),
    hasWorkspaceAutomationBrazeCampaignsTool(input.toolConfig),
    hasWorkspaceAutomationLoopsTool(input.toolConfig),
    hasWorkspaceAutomationHubspotTool(input.toolConfig),
    hasWorkspaceAutomationMailchimpTool(input.toolConfig),
    hasWorkspaceAutomationIterableTool(input.toolConfig),
    hasWorkspaceAutomationContentfulWorkflow(input.toolConfig),
  ].filter(Boolean).length;
  if (cmsToolCount > 1) {
    const brazePairOnly =
      hasWorkspaceAutomationBrazeTool(input.toolConfig) &&
      hasWorkspaceAutomationBrazeCampaignsTool(input.toolConfig) &&
      !hasWorkspaceAutomationIntercomTool(input.toolConfig) &&
      !hasWorkspaceAutomationSanityTool(input.toolConfig) &&
      !hasWorkspaceAutomationWebflowTool(input.toolConfig) &&
      !hasWorkspaceAutomationStoryblokTool(input.toolConfig) &&
      !hasWorkspaceAutomationZendeskTool(input.toolConfig) &&
      !hasWorkspaceAutomationNotionTool(input.toolConfig) &&
      !hasWorkspaceAutomationLoopsTool(input.toolConfig) &&
      !hasWorkspaceAutomationHubspotTool(input.toolConfig) &&
      !hasWorkspaceAutomationMailchimpTool(input.toolConfig) &&
      !hasWorkspaceAutomationIterableTool(input.toolConfig) &&
      !hasWorkspaceAutomationContentfulWorkflow(input.toolConfig);
    if (!brazePairOnly) {
      return err({
        code: "cms_translation_skills_exclusive",
        message: "Choose one CMS translation skill per automation.",
      });
    }
  }

  if (input.toolConfig.braze?.enabled && input.toolConfig.brazeCampaigns?.enabled) {
    return err({
      code: "braze_skills_exclusive",
      message: "Choose either Braze Email Templates or Braze Campaigns & Canvas, not both.",
    });
  }

  if (input.toolConfig.braze?.enabled) {
    const braze = input.toolConfig.braze;
    const workosUserId = braze.workosUserId;
    if (!workosUserId) {
      return err({
        code: "braze_not_connected",
        message: "Connect Braze in Integrations before using it.",
      });
    }

    const status = await getBrazePipesConnectionStatus({
      localOrganizationId: input.organizationId,
      workosUserId,
    });
    if (isErr(status)) {
      return err({
        code: "braze_pipes_unavailable",
        message: "Braze isn't available right now. Contact support if this continues.",
      });
    }

    if (status.value.needsReauthorization) {
      return err({
        code: "braze_pipes_needs_reauthorization",
        message: "Reconnect Braze in Integrations, then try again.",
      });
    }

    if (!status.value.connected) {
      return err({
        code: "braze_not_connected",
        message: "Connect Braze in Integrations before using it.",
      });
    }

    const endpoint = await loadBrazeRestEndpoint({
      localOrganizationId: input.organizationId,
      workosUserId,
    });
    if (isErr(endpoint)) {
      return err({
        code: "braze_endpoint_missing",
        message: "Save a Braze REST cluster in Integrations before using it.",
      });
    }

    const projectId = readOptionalProjectId(input.projectId);
    if (projectId) {
      const [project] = await database
        .select({
          sourceLocale: schema.projects.sourceLocale,
        })
        .from(schema.projects)
        .where(
          and(
            eq(schema.projects.organizationId, input.organizationId),
            eq(schema.projects.id, projectId),
          ),
        )
        .limit(1);

      if (project) {
        const projectSourceLocale = project.sourceLocale ?? "en";
        const configuredSourceLocale = braze.sourceLocale?.trim();
        if (
          configuredSourceLocale &&
          !areBrazeSourceLocalesCompatible(configuredSourceLocale, projectSourceLocale)
        ) {
          return err({
            code: "braze_source_locale_mismatch",
            message:
              "The Braze source locale must be the same language as the project source locale.",
          });
        }
      }
    }
  }

  if (input.toolConfig.brazeCampaigns?.enabled) {
    const braze = input.toolConfig.brazeCampaigns;
    const workosUserId = braze.workosUserId;
    if (!workosUserId) {
      return err({
        code: "braze_not_connected",
        message: "Connect Braze in Integrations before using it.",
      });
    }

    const status = await getBrazePipesConnectionStatus({
      localOrganizationId: input.organizationId,
      workosUserId,
    });
    if (isErr(status)) {
      return err({
        code: "braze_pipes_unavailable",
        message: "Braze isn't available right now. Contact support if this continues.",
      });
    }

    if (status.value.needsReauthorization) {
      return err({
        code: "braze_pipes_needs_reauthorization",
        message: "Reconnect Braze in Integrations, then try again.",
      });
    }

    if (!status.value.connected) {
      return err({
        code: "braze_not_connected",
        message: "Connect Braze in Integrations before using it.",
      });
    }

    const endpoint = await loadBrazeRestEndpoint({
      localOrganizationId: input.organizationId,
      workosUserId,
    });
    if (isErr(endpoint)) {
      return err({
        code: "braze_endpoint_missing",
        message: "Save a Braze REST cluster in Integrations before using it.",
      });
    }

    const projectId = readOptionalProjectId(input.projectId);
    if (projectId) {
      const [project] = await database
        .select({
          sourceLocale: schema.projects.sourceLocale,
        })
        .from(schema.projects)
        .where(
          and(
            eq(schema.projects.organizationId, input.organizationId),
            eq(schema.projects.id, projectId),
          ),
        )
        .limit(1);

      if (project) {
        const projectSourceLocale = project.sourceLocale ?? "en";
        const configuredSourceLocale = braze.sourceLocale?.trim();
        if (
          configuredSourceLocale &&
          !areBrazeSourceLocalesCompatible(configuredSourceLocale, projectSourceLocale)
        ) {
          return err({
            code: "braze_source_locale_mismatch",
            message:
              "The Braze source locale must be the same language as the project source locale.",
          });
        }
      }
    }
  }

  if (input.toolConfig.customerIo?.enabled) {
    const customerIo = input.toolConfig.customerIo;
    const workosUserId = customerIo.workosUserId;
    if (!workosUserId) {
      return err({
        code: "customer_io_not_connected",
        message: "Connect Customer.io in Integrations before using it.",
      });
    }

    const status = await getCustomerIoPipesConnectionStatus({
      localOrganizationId: input.organizationId,
      workosUserId,
    });
    if (isErr(status)) {
      return err({
        code: "customer_io_pipes_unavailable",
        message: "Customer.io isn't available right now. Contact support if this continues.",
      });
    }

    if (status.value.needsReauthorization) {
      return err({
        code: "customer_io_pipes_needs_reauthorization",
        message: "Reconnect Customer.io in Integrations, then try again.",
      });
    }

    if (!status.value.connected) {
      return err({
        code: "customer_io_not_connected",
        message: "Connect Customer.io in Integrations before using it.",
      });
    }
  }

  if (input.toolConfig.loops?.enabled) {
    const loops = input.toolConfig.loops;
    const workosUserId = loops.workosUserId;
    if (!workosUserId) {
      return err({
        code: "loops_not_connected",
        message: "Connect Loops in Integrations before using it.",
      });
    }

    const status = await getLoopsPipesConnectionStatus({
      localOrganizationId: input.organizationId,
      workosUserId,
    });
    if (isErr(status)) {
      return err({
        code: "loops_pipes_unavailable",
        message: "Loops isn't available right now. Contact support if this continues.",
      });
    }

    if (status.value.needsReauthorization) {
      return err({
        code: "loops_pipes_needs_reauthorization",
        message: "Reconnect Loops in Integrations, then try again.",
      });
    }

    if (!status.value.connected) {
      return err({
        code: "loops_not_connected",
        message: "Connect Loops in Integrations before using it.",
      });
    }
  }

  if (
    hasWorkspaceAutomationHubspotTool(input.toolConfig) &&
    hasWorkspaceAutomationCustomerIoTool(input.toolConfig)
  ) {
    return err({
      code: "cms_translation_skills_exclusive",
      message: "Choose one CMS translation skill per automation.",
    });
  }

  if (input.toolConfig.hubspot?.enabled) {
    const hubspot = input.toolConfig.hubspot;
    const workosUserId = hubspot.workosUserId;
    if (!workosUserId) {
      return err({
        code: "hubspot_not_connected",
        message: "Connect HubSpot in Integrations before using it.",
      });
    }

    const status = await getHubspotPipesConnectionStatus({
      localOrganizationId: input.organizationId,
      workosUserId,
    });
    if (isErr(status)) {
      return err({
        code: "hubspot_pipes_unavailable",
        message: "HubSpot isn't available right now. Contact support if this continues.",
      });
    }

    if (status.value.needsReauthorization) {
      return err({
        code: "hubspot_pipes_needs_reauthorization",
        message: "Reconnect HubSpot in Integrations, then try again.",
      });
    }

    if (!status.value.connected) {
      return err({
        code: "hubspot_not_connected",
        message: "Connect HubSpot in Integrations before using it.",
      });
    }
  }

  if (input.toolConfig.mailchimp?.enabled) {
    const mailchimp = input.toolConfig.mailchimp;
    const workosUserId = mailchimp.workosUserId;
    if (!workosUserId) {
      return err({
        code: "mailchimp_not_connected",
        message: "Connect Mailchimp in Integrations before using it.",
      });
    }

    const status = await getMailchimpPipesConnectionStatus({
      localOrganizationId: input.organizationId,
      workosUserId,
    });
    if (isErr(status)) {
      return err({
        code: "mailchimp_pipes_unavailable",
        message: "Mailchimp isn't available right now. Contact support if this continues.",
      });
    }

    if (status.value.needsReauthorization) {
      return err({
        code: "mailchimp_pipes_needs_reauthorization",
        message: "Reconnect Mailchimp in Integrations, then try again.",
      });
    }

    if (!status.value.connected) {
      return err({
        code: "mailchimp_not_connected",
        message: "Connect Mailchimp in Integrations before using it.",
      });
    }
  }

  if (input.toolConfig.iterable?.enabled) {
    const iterable = input.toolConfig.iterable;
    const workosUserId = iterable.workosUserId;
    if (!workosUserId) {
      return err({
        code: "iterable_not_connected",
        message: "Connect Iterable in Integrations before using it.",
      });
    }

    const status = await getIterablePipesConnectionStatus({
      localOrganizationId: input.organizationId,
      workosUserId,
    });
    if (isErr(status)) {
      if (status.error.code === "iterable_pipes_needs_reauthorization") {
        return err({
          code: "iterable_pipes_needs_reauthorization",
          message: "Reconnect Iterable in Integrations, then try again.",
        });
      }
      if (status.error.code === "iterable_not_connected") {
        return err({
          code: "iterable_not_connected",
          message: "Connect Iterable in Integrations before using it.",
        });
      }
      return err({
        code: "iterable_pipes_unavailable",
        message: "Iterable isn't available right now. Contact support if this continues.",
      });
    }

    if (status.value.needsReauthorization) {
      return err({
        code: "iterable_pipes_needs_reauthorization",
        message: "Reconnect Iterable in Integrations, then try again.",
      });
    }

    if (!status.value.connected) {
      return err({
        code: "iterable_not_connected",
        message: "Connect Iterable in Integrations before using it.",
      });
    }
  }

  if (input.toolConfig.crowdin?.enabled) {
    const projectId = readOptionalProjectId(input.toolConfig.crowdin.projectId);
    if (!projectId) {
      return err({
        code: "crowdin_project_required",
        message: "Enabled Crowdin tools require a Crowdin-linked project.",
      });
    }

    const encodedProject = parseProviderProjectId(projectId);
    if (encodedProject) {
      if (encodedProject.providerKind !== "crowdin") {
        return err({
          code: "crowdin_project_not_linked",
          message: "The selected project is not linked to Crowdin. Choose a Crowdin project.",
        });
      }
    } else {
      const [project] = await database
        .select({
          id: schema.projects.id,
          source: schema.projects.source,
          externalProviderKind: schema.projects.externalProviderKind,
        })
        .from(schema.projects)
        .where(
          and(
            eq(schema.projects.organizationId, input.organizationId),
            eq(schema.projects.id, projectId),
          ),
        )
        .limit(1);

      if (!project) {
        return err({
          code: "crowdin_project_not_found",
          message: "The selected Crowdin project was not found. Choose another project.",
        });
      }

      if (project.source !== "external_tms" || project.externalProviderKind !== "crowdin") {
        return err({
          code: "crowdin_project_not_linked",
          message: "The selected project is not linked to Crowdin. Choose a Crowdin project.",
        });
      }
    }

    const credential = await crowdinAuth.loadOrganizationCredential(input.organizationId);
    if (!credential) {
      return err({
        code: "crowdin_not_connected",
        message: "Connect Crowdin in Integrations before using Crowdin review tools.",
      });
    }
  }

  return ok(undefined);
}

function serializeAutomation(
  row: AutomationRow,
  author?: AutomationAuthor | null,
): WorkspaceAutomationRecord {
  const rawToolConfig = (row.toolConfig ?? {}) as Record<string, unknown>;
  return {
    id: row.id,
    organizationId: row.organizationId,
    authorUserId: row.authorUserId,
    authorName: formatWorkspaceAutomationAuthorName(author),
    status: row.status,
    kind: resolveWorkspaceAutomationKind(row.kind),
    name: row.name,
    instructions: row.instructions,
    model: resolveWorkspaceAutomationModel(row.model),
    projectId:
      readOptionalProjectId(row.projectId) ??
      hoistLegacyWorkspaceAutomationProjectId(rawToolConfig),
    triggerConfig: normalizeTriggerConfig(row.triggerConfig),
    repositoryTarget: normalizeRepositoryTarget(row.repositoryTarget),
    toolConfig: normalizeToolConfig(rawToolConfig),
    skillIds: normalizeSkillIds(row.skillIds),
    syncConfig: normalizeContentSyncConfig((row.syncConfig ?? {}) as Record<string, unknown>),
    configVersion: row.configVersion,
    nextRunAt: row.nextRunAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function serializeAutomationWithAuthor(row: {
  automation: AutomationRow;
  authorFirstName: string | null;
  authorLastName: string | null;
  authorEmail: string | null;
}): WorkspaceAutomationRecord {
  return serializeAutomation(row.automation, {
    firstName: row.authorFirstName,
    lastName: row.authorLastName,
    email: row.authorEmail,
  });
}

const automationAuthorSelect = {
  automation: schema.workspaceAutomations,
  authorFirstName: schema.users.firstName,
  authorLastName: schema.users.lastName,
  authorEmail: schema.users.email,
};

async function loadAutomationAuthor(
  userId: string | null,
  database: DatabaseClient = db,
): Promise<AutomationAuthor | null> {
  if (!userId) {
    return null;
  }

  const [user] = await database
    .select({
      firstName: schema.users.firstName,
      lastName: schema.users.lastName,
      email: schema.users.email,
    })
    .from(schema.users)
    .where(eq(schema.users.id, userId))
    .limit(1);

  return user ?? null;
}

const AUTHOR_NOT_FOUND_ERROR: WorkspaceAutomationConfigValidationError = {
  code: "author_not_found",
  message: "Choose an active admin or localisation manager in this workspace.",
};

async function resolveAssignableAutomationAuthor(input: {
  organizationId: string;
  authorUserId: string;
  database: DatabaseClient;
}): Promise<Result<string, WorkspaceAutomationConfigValidationError>> {
  const [member] = await input.database
    .select({
      userId: schema.users.id,
      workosUserId: schema.users.workosUserId,
      role: schema.organizationMemberships.role,
      workosMembershipId: schema.organizationMemberships.workosMembershipId,
    })
    .from(schema.users)
    .innerJoin(
      schema.organizationMemberships,
      eq(schema.organizationMemberships.userId, schema.users.id),
    )
    .where(
      and(
        eq(schema.users.id, input.authorUserId),
        eq(schema.organizationMemberships.organizationId, input.organizationId),
        isNotNull(schema.organizationMemberships.workosMembershipId),
        excludeReplacingWorkosMembershipSql(schema.organizationMemberships.workosMembershipId),
      ),
    )
    .limit(1);

  if (
    !member ||
    isInvitedPlaceholderWorkosUserId(member.workosUserId) ||
    !isWorkspaceOperatorRole(member.role)
  ) {
    return err(AUTHOR_NOT_FOUND_ERROR);
  }

  return ok(member.userId);
}

function serializeAutomationRun(row: AutomationRunRow): WorkspaceAutomationRunRecord {
  return {
    id: row.id,
    automationId: row.automationId,
    organizationId: row.organizationId,
    triggerSource: row.triggerSource,
    status: row.status,
    idempotencyKey: row.idempotencyKey,
    inputSnapshot: row.inputSnapshot,
    outputSummary: row.outputSummary,
    error: row.error ?? null,
    githubRepositoryAutomationJobId: row.githubRepositoryAutomationJobId,
    startedAt: row.startedAt?.toISOString() ?? null,
    completedAt: row.completedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function shouldLockSemrushConnectionForToolConfig(
  toolConfig: WorkspaceAutomationToolConfig,
): boolean {
  return Boolean(toolConfig.semrush?.enabled && toolConfig.semrush.connectionId);
}

function shouldLockZernioConnectionForToolConfig(
  toolConfig: WorkspaceAutomationToolConfig,
): boolean {
  return Boolean(toolConfig.zernio?.enabled && toolConfig.zernio.connectionId);
}

async function stampPipesUsersOnToolConfig(input: {
  toolConfig: WorkspaceAutomationToolConfig;
  actorWorkosUserId?: string | null;
  authorUserId?: string | null;
}): Promise<WorkspaceAutomationToolConfig> {
  let toolConfig = input.toolConfig;

  if (toolConfig.ahrefs?.enabled) {
    // Never fall back to client-supplied workosUserId — that would let an
    // operator mint another member's Pipes credential owner on create/update.
    const workosUserId = await resolveAhrefsPipesWorkosUserId({
      workosUserId: input.actorWorkosUserId,
      localUserId: input.authorUserId,
    });

    toolConfig = {
      ...toolConfig,
      ahrefs: {
        enabled: true,
        ...(workosUserId ? { workosUserId } : {}),
      },
    };
  }

  if (toolConfig.gitlab?.enabled) {
    const workosUserId = await resolveGitLabPipesWorkosUserId({
      workosUserId: input.actorWorkosUserId,
      localUserId: input.authorUserId,
    });

    toolConfig = {
      ...toolConfig,
      gitlab: {
        enabled: true,
        ...(workosUserId ? { workosUserId } : {}),
      },
    };
  }

  if (toolConfig.intercom?.enabled) {
    const workosUserId = await resolveIntercomPipesWorkosUserId({
      workosUserId: input.actorWorkosUserId,
      localUserId: input.authorUserId,
    });

    toolConfig = {
      ...toolConfig,
      intercom: {
        ...toolConfig.intercom,
        enabled: true,
        ...(workosUserId ? { workosUserId } : {}),
      },
    };
  }

  if (toolConfig.sanity?.enabled) {
    const workosUserId = await resolveSanityPipesWorkosUserId({
      workosUserId: input.actorWorkosUserId,
      localUserId: input.authorUserId,
    });

    toolConfig = {
      ...toolConfig,
      sanity: {
        ...toolConfig.sanity,
        enabled: true,
        ...(workosUserId ? { workosUserId } : {}),
      },
    };
  }

  if (toolConfig.googleDrive?.enabled) {
    const workosUserId = await resolveGoogleDrivePipesWorkosUserId({
      workosUserId: input.actorWorkosUserId,
      localUserId: input.authorUserId,
    });

    toolConfig = {
      ...toolConfig,
      googleDrive: {
        ...toolConfig.googleDrive,
        enabled: true,
        ...(workosUserId ? { workosUserId } : {}),
      },
    };
  }

  if (toolConfig.notion?.enabled) {
    const workosUserId = await resolveNotionPipesWorkosUserId({
      workosUserId: input.actorWorkosUserId,
      localUserId: input.authorUserId,
    });

    toolConfig = {
      ...toolConfig,
      notion: {
        ...toolConfig.notion,
        enabled: true,
        ...(workosUserId ? { workosUserId } : {}),
      },
    };
  }

  if (toolConfig.brazeCampaigns?.enabled) {
    const workosUserId = await resolveBrazePipesWorkosUserId({
      workosUserId: input.actorWorkosUserId,
      localUserId: input.authorUserId,
    });
    toolConfig = {
      ...toolConfig,
      brazeCampaigns: {
        ...toolConfig.brazeCampaigns,
        enabled: true,
        ...(workosUserId ? { workosUserId } : {}),
      },
    };
  }

  if (toolConfig.braze?.enabled) {
    const workosUserId = await resolveBrazePipesWorkosUserId({
      workosUserId: input.actorWorkosUserId,
      localUserId: input.authorUserId,
    });

    toolConfig = {
      ...toolConfig,
      braze: {
        ...toolConfig.braze,
        enabled: true,
        ...(workosUserId ? { workosUserId } : {}),
      },
    };
  }

  if (toolConfig.customerIo?.enabled) {
    const workosUserId = await resolveCustomerIoPipesWorkosUserId({
      workosUserId: input.actorWorkosUserId,
      localUserId: input.authorUserId,
    });

    toolConfig = {
      ...toolConfig,
      customerIo: {
        ...toolConfig.customerIo,
        enabled: true,
        ...(workosUserId ? { workosUserId } : {}),
      },
    };
  }

  if (toolConfig.loops?.enabled) {
    const workosUserId = await resolveLoopsPipesWorkosUserId({
      workosUserId: input.actorWorkosUserId,
      localUserId: input.authorUserId,
    });

    toolConfig = {
      ...toolConfig,
      loops: {
        ...toolConfig.loops,
        enabled: true,
        ...(workosUserId ? { workosUserId } : {}),
      },
    };
  }

  if (toolConfig.hubspot?.enabled) {
    const workosUserId = await resolveHubspotPipesWorkosUserId({
      workosUserId: input.actorWorkosUserId,
      localUserId: input.authorUserId,
    });

    toolConfig = {
      ...toolConfig,
      hubspot: {
        ...toolConfig.hubspot,
        enabled: true,
        ...(workosUserId ? { workosUserId } : {}),
      },
    };
  }

  if (toolConfig.mailchimp?.enabled) {
    const workosUserId = await resolveMailchimpPipesWorkosUserId({
      workosUserId: input.actorWorkosUserId,
      localUserId: input.authorUserId,
    });

    toolConfig = {
      ...toolConfig,
      mailchimp: {
        ...toolConfig.mailchimp,
        enabled: true,
        ...(workosUserId ? { workosUserId } : {}),
      },
    };
  }

  if (toolConfig.iterable?.enabled) {
    const workosUserId = await resolveIterablePipesWorkosUserId({
      workosUserId: input.actorWorkosUserId,
      localUserId: input.authorUserId,
    });

    toolConfig = {
      ...toolConfig,
      iterable: {
        ...toolConfig.iterable,
        enabled: true,
        ...(workosUserId ? { workosUserId } : {}),
      },
    };
  }

  if (toolConfig.email?.enabled) {
    // Same rule as visual-workflow email stamping: only actor/author may own
    // the Pipes credential binding, never a client-chosen workosUserId.
    const workosUserId = await resolveEmailPipesWorkosUserId({
      workosUserId: input.actorWorkosUserId,
      localUserId: input.authorUserId,
    });

    toolConfig = {
      ...toolConfig,
      email: {
        ...toolConfig.email,
        enabled: true,
        ...(workosUserId ? { workosUserId } : {}),
      },
    };
  }

  return toolConfig;
}

async function assertContentSyncFingerprintAvailable(input: {
  organizationId: string;
  projectId: string;
  fingerprint: string;
  excludeAutomationId?: string;
  db: DatabaseClient;
}): Promise<Result<void, WorkspaceAutomationConfigValidationError>> {
  const [existing] = await input.db
    .select({ id: schema.workspaceAutomations.id })
    .from(schema.workspaceAutomations)
    .where(
      and(
        eq(schema.workspaceAutomations.organizationId, input.organizationId),
        eq(schema.workspaceAutomations.projectId, input.projectId),
        eq(schema.workspaceAutomations.kind, "content_sync"),
        eq(schema.workspaceAutomations.syncFingerprint, input.fingerprint),
        ...(input.excludeAutomationId
          ? [sql`${schema.workspaceAutomations.id} <> ${input.excludeAutomationId}`]
          : []),
      ),
    )
    .limit(1);

  if (existing) {
    return err({
      code: "content_sync_duplicate",
      message: "This project already syncs that source folder.",
    });
  }
  return ok(undefined);
}

export async function createWorkspaceAutomation(input: {
  organizationId: string;
  authorUserId?: string | null;
  actorWorkosUserId?: string | null;
  status?: WorkspaceAutomationStatus;
  kind?: WorkspaceAutomationKind;
  name: string;
  instructions: string;
  model?: WorkspaceAutomationModel;
  projectId?: string | null;
  triggerConfig?: WorkspaceAutomationTriggerConfig;
  repositoryTarget?: WorkspaceAutomationRepositoryTarget;
  toolConfig?: WorkspaceAutomationToolConfig;
  skillIds?: readonly string[];
  syncConfig?: ContentSyncConfig | null;
  nextRunAt?: Date | null;
  db?: DatabaseClient;
}): Promise<Result<WorkspaceAutomationRecord, WorkspaceAutomationConfigValidationError>> {
  const kind = resolveWorkspaceAutomationKind(input.kind);
  const skillIds = kind === "content_sync" ? [] : [...new Set(input.skillIds ?? [])];
  let syncConfig: ContentSyncConfig | null = null;
  if (kind === "content_sync") {
    const syncValidation = validateContentSyncConfig(input.syncConfig ?? null);
    if (isErr(syncValidation)) {
      return err(syncValidation.error);
    }
    syncConfig = syncValidation.value;
  }
  const resolvedTriggerConfig =
    kind === "content_sync" && syncConfig
      ? resolveContentSyncTriggerConfig(syncConfig)
      : (input.triggerConfig ?? {});
  const resolvedRepositoryTarget =
    kind === "content_sync" && syncConfig
      ? resolveContentSyncRepositoryTarget(syncConfig)
      : (input.repositoryTarget ?? {});
  const config = workspaceAutomationConfigSchema.parse({
    projectId: input.projectId ?? undefined,
    triggerConfig: resolvedTriggerConfig,
    repositoryTarget: resolvedRepositoryTarget,
    toolConfig: input.toolConfig ?? {},
    kind,
    syncConfig: syncConfig ?? undefined,
  });
  const toolConfig = await stampPipesUsersOnToolConfig({
    toolConfig: config.toolConfig,
    actorWorkosUserId: input.actorWorkosUserId,
    authorUserId: input.authorUserId,
  });
  const projectId = readOptionalProjectId(config.projectId);
  const validation = validateWorkspaceAutomationConfig({
    projectId,
    triggerConfig: config.triggerConfig,
    repositoryTarget: config.repositoryTarget,
    toolConfig,
    skillIds,
    kind,
    syncConfig,
  });
  if (isErr(validation)) {
    return err(validation.error);
  }

  const draftAutomation: WorkspaceAutomationRecord = {
    id: crypto.randomUUID(),
    organizationId: input.organizationId,
    authorUserId: input.authorUserId ?? null,
    authorName: null,
    status: input.status ?? "active",
    kind,
    name: input.name,
    instructions: kind === "content_sync" ? "" : input.instructions,
    model: resolveWorkspaceAutomationModel(input.model),
    projectId,
    triggerConfig: config.triggerConfig,
    repositoryTarget: config.repositoryTarget,
    toolConfig,
    skillIds,
    syncConfig,
    configVersion: 1,
    nextRunAt: null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  const resolvedNextRunAt =
    input.nextRunAt !== undefined
      ? input.nextRunAt
      : resolveNextRunAtForWorkspaceAutomation(draftAutomation);

  const lockSemrushConnection = shouldLockSemrushConnectionForToolConfig(toolConfig);
  const lockZernioConnection = shouldLockZernioConnectionForToolConfig(toolConfig);
  const needsConnectionLock = lockSemrushConnection || lockZernioConnection;

  const write = async (
    database: DatabaseClient,
  ): Promise<Result<WorkspaceAutomationRecord, WorkspaceAutomationConfigValidationError>> => {
    const integrationValidation = await validateWorkspaceAutomationIntegrations({
      organizationId: input.organizationId,
      projectId,
      toolConfig,
      db: database,
      lockSemrushConnection,
      lockZernioConnection,
    });
    if (isErr(integrationValidation)) {
      return err(integrationValidation.error);
    }

    if (kind === "content_sync" && syncConfig && projectId) {
      const duplicate = await assertContentSyncFingerprintAvailable({
        organizationId: input.organizationId,
        projectId,
        fingerprint: contentSyncFingerprintFromConfig(syncConfig),
        db: database,
      });
      if (isErr(duplicate)) {
        return err(duplicate.error);
      }
    }

    const [row] = await database
      .insert(schema.workspaceAutomations)
      .values({
        organizationId: input.organizationId,
        authorUserId: input.authorUserId ?? null,
        status: input.status ?? "active",
        kind,
        name: input.name,
        instructions: kind === "content_sync" ? "" : input.instructions,
        model: resolveWorkspaceAutomationModel(input.model),
        projectId,
        triggerConfig: config.triggerConfig,
        githubInstallationRepositoryId:
          config.repositoryTarget.kind === "github"
            ? (config.repositoryTarget.githubInstallationRepositoryId ?? null)
            : null,
        repositoryTarget: config.repositoryTarget,
        toolConfig,
        skillIds,
        syncConfig: syncConfig ?? {},
        syncFingerprint:
          kind === "content_sync" && syncConfig
            ? contentSyncFingerprintFromConfig(syncConfig)
            : null,
        nextRunAt: kind === "content_sync" ? null : resolvedNextRunAt,
      })
      .returning();

    if (!row) {
      throw new Error("failed_to_create_workspace_automation");
    }

    return ok(serializeAutomation(row, await loadAutomationAuthor(row.authorUserId, database)));
  };

  if (input.db) {
    return write(input.db);
  }
  if (needsConnectionLock) {
    return db.transaction(write);
  }
  return write(db);
}

const VERSION_CONFLICT_ERROR: WorkspaceAutomationVersionConflictError = {
  code: "version_conflict",
  message: "Automation changed. Reload before saving.",
};

export async function updateWorkspaceAutomation(input: {
  automationId: string;
  organizationId: string;
  actorWorkosUserId?: string | null;
  status?: WorkspaceAutomationStatus;
  name?: string;
  instructions?: string;
  model?: WorkspaceAutomationModel;
  projectId?: string | null;
  triggerConfig?: WorkspaceAutomationTriggerConfig;
  repositoryTarget?: WorkspaceAutomationRepositoryTarget;
  toolConfig?: WorkspaceAutomationToolConfig;
  skillIds?: readonly string[];
  syncConfig?: ContentSyncConfig | null;
  nextRunAt?: Date | null;
  authorUserId?: string;
  /** The version the edits were made on. The update is refused when the automation has moved on. */
  expectedConfigVersion?: number;
  db?: DatabaseClient;
}): Promise<Result<WorkspaceAutomationRecord | null, UpdateWorkspaceAutomationError>> {
  const existing = await getWorkspaceAutomationById({
    automationId: input.automationId,
    organizationId: input.organizationId,
  });
  if (!existing) {
    return ok(null);
  }
  if (
    input.expectedConfigVersion !== undefined &&
    input.expectedConfigVersion !== existing.configVersion
  ) {
    return err(VERSION_CONFLICT_ERROR);
  }

  let nextAuthorUserId: string | undefined;
  if (input.authorUserId !== undefined && input.authorUserId !== existing.authorUserId) {
    const author = await resolveAssignableAutomationAuthor({
      organizationId: input.organizationId,
      authorUserId: input.authorUserId,
      database: input.db ?? db,
    });
    if (isErr(author)) {
      return err(author.error);
    }
    nextAuthorUserId = author.value;
  }

  const configChanged =
    input.instructions !== undefined ||
    input.projectId !== undefined ||
    input.triggerConfig !== undefined ||
    input.repositoryTarget !== undefined ||
    input.toolConfig !== undefined ||
    input.skillIds !== undefined ||
    input.syncConfig !== undefined;
  const skillIds =
    existing.kind === "content_sync"
      ? []
      : input.skillIds !== undefined
        ? [...new Set(input.skillIds)]
        : (existing.skillIds ?? []);

  const parsedConfig = configChanged
    ? workspaceAutomationConfigSchema.parse({
        projectId:
          input.projectId !== undefined
            ? (input.projectId ?? undefined)
            : (existing.projectId ?? undefined),
        triggerConfig: input.triggerConfig ?? existing.triggerConfig,
        repositoryTarget: input.repositoryTarget ?? existing.repositoryTarget,
        toolConfig: input.toolConfig ?? existing.toolConfig,
      })
    : {
        projectId: existing.projectId ?? undefined,
        triggerConfig: existing.triggerConfig,
        repositoryTarget: existing.repositoryTarget,
        toolConfig: existing.toolConfig,
      };
  const stampedToolConfig = configChanged
    ? await stampPipesUsersOnToolConfig({
        toolConfig: parsedConfig.toolConfig,
        actorWorkosUserId: input.actorWorkosUserId,
        authorUserId: existing.authorUserId,
      })
    : existing.toolConfig;
  const config = {
    ...parsedConfig,
    toolConfig: stampedToolConfig,
  };
  const projectId = readOptionalProjectId(config.projectId);

  // Creation requires instructions or a skill; an update must not take away the last of them.
  if (
    existing.kind !== "content_sync" &&
    (input.instructions !== undefined || input.skillIds !== undefined) &&
    (input.instructions ?? existing.instructions).trim().length === 0 &&
    skillIds.length === 0
  ) {
    return err({
      code: "instructions_or_skill_required",
      message: "Add a skill or write instructions.",
    });
  }

  const nextSyncConfig = input.syncConfig !== undefined ? input.syncConfig : existing.syncConfig;
  if (configChanged) {
    const validation = validateWorkspaceAutomationConfig({
      projectId,
      triggerConfig: config.triggerConfig,
      repositoryTarget: config.repositoryTarget,
      toolConfig: config.toolConfig,
      skillIds,
      kind: existing.kind,
      syncConfig: nextSyncConfig,
    });
    if (isErr(validation)) {
      return err(validation.error);
    }
  }

  const mergedAutomation: WorkspaceAutomationRecord = {
    ...existing,
    status: input.status ?? existing.status,
    name: input.name ?? existing.name,
    instructions: input.instructions ?? existing.instructions,
    model:
      input.model !== undefined ? resolveWorkspaceAutomationModel(input.model) : existing.model,
    projectId,
    triggerConfig: config.triggerConfig,
    repositoryTarget: config.repositoryTarget,
    toolConfig: config.toolConfig,
    skillIds,
    syncConfig: nextSyncConfig,
    configVersion: configChanged ? existing.configVersion + 1 : existing.configVersion,
  };
  const resolvedNextRunAt =
    input.nextRunAt !== undefined
      ? input.nextRunAt
      : configChanged || input.status !== undefined
        ? resolveNextRunAtForWorkspaceAutomation({
            ...mergedAutomation,
            status: input.status ?? existing.status,
          })
        : existing.nextRunAt
          ? new Date(existing.nextRunAt)
          : null;

  const updateConditions = [
    eq(schema.workspaceAutomations.id, input.automationId),
    eq(schema.workspaceAutomations.organizationId, input.organizationId),
  ];
  if (input.status !== undefined && input.status !== existing.status) {
    updateConditions.push(eq(schema.workspaceAutomations.status, existing.status));
  }
  if (configChanged || input.expectedConfigVersion !== undefined) {
    updateConditions.push(eq(schema.workspaceAutomations.configVersion, existing.configVersion));
  }

  const lockSemrushConnection =
    configChanged && shouldLockSemrushConnectionForToolConfig(config.toolConfig);
  const lockZernioConnection =
    configChanged && shouldLockZernioConnectionForToolConfig(config.toolConfig);
  const needsConnectionLock = lockSemrushConnection || lockZernioConnection;

  const write = async (
    database: DatabaseClient,
  ): Promise<Result<WorkspaceAutomationRecord | null, UpdateWorkspaceAutomationError>> => {
    if (configChanged) {
      const integrationValidation = await validateWorkspaceAutomationIntegrations({
        organizationId: input.organizationId,
        projectId,
        toolConfig: config.toolConfig,
        db: database,
        lockSemrushConnection,
        lockZernioConnection,
      });
      if (isErr(integrationValidation)) {
        return err(integrationValidation.error);
      }
      if (existing.kind === "content_sync" && nextSyncConfig && projectId) {
        const duplicate = await assertContentSyncFingerprintAvailable({
          organizationId: input.organizationId,
          projectId,
          fingerprint: contentSyncFingerprintFromConfig(nextSyncConfig),
          excludeAutomationId: input.automationId,
          db: database,
        });
        if (isErr(duplicate)) {
          return err(duplicate.error);
        }
      }
    }

    const [row] = await database
      .update(schema.workspaceAutomations)
      .set({
        ...(input.status !== undefined ? { status: input.status } : {}),
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.instructions !== undefined ? { instructions: input.instructions } : {}),
        ...(input.model !== undefined
          ? { model: resolveWorkspaceAutomationModel(input.model) }
          : {}),
        ...(configChanged
          ? {
              projectId,
              // Re-persist normalized tool config so legacy per-tool projectIds are stripped.
              toolConfig: config.toolConfig,
              skillIds,
              syncConfig: nextSyncConfig ?? {},
              syncFingerprint:
                existing.kind === "content_sync" && nextSyncConfig
                  ? contentSyncFingerprintFromConfig(nextSyncConfig)
                  : null,
            }
          : {}),
        ...(input.triggerConfig !== undefined ? { triggerConfig: config.triggerConfig } : {}),
        ...(input.repositoryTarget !== undefined
          ? {
              githubInstallationRepositoryId:
                config.repositoryTarget.kind === "github"
                  ? (config.repositoryTarget.githubInstallationRepositoryId ?? null)
                  : null,
              repositoryTarget: config.repositoryTarget,
            }
          : {}),
        ...(input.nextRunAt !== undefined || configChanged || input.status !== undefined
          ? { nextRunAt: resolvedNextRunAt }
          : {}),
        ...(nextAuthorUserId !== undefined ? { authorUserId: nextAuthorUserId } : {}),
        ...(configChanged
          ? { configVersion: sql`${schema.workspaceAutomations.configVersion} + 1` }
          : {}),
        updatedAt: new Date(),
      })
      .where(and(...updateConditions))
      .returning();

    if (!row) {
      // Another write came between the read above and this one. A lost change of status alone is
      // left to the caller, but edits must not be dropped as if they had been saved.
      return configChanged || input.expectedConfigVersion !== undefined
        ? err(VERSION_CONFLICT_ERROR)
        : ok(null);
    }
    return ok(serializeAutomation(row, await loadAutomationAuthor(row.authorUserId, database)));
  };

  if (input.db) {
    return write(input.db);
  }
  if (needsConnectionLock) {
    return db.transaction(write);
  }
  return write(db);
}

export async function pauseWorkspaceAutomation(input: {
  automationId: string;
  organizationId: string;
}): Promise<Result<WorkspaceAutomationRecord | null, UpdateWorkspaceAutomationError>> {
  const existing = await getWorkspaceAutomationById({
    automationId: input.automationId,
    organizationId: input.organizationId,
  });
  if (!existing) {
    return ok(null);
  }
  if (existing.status === "archived") {
    return ok(existing);
  }

  return updateWorkspaceAutomation({
    automationId: input.automationId,
    organizationId: input.organizationId,
    status: "paused",
    nextRunAt: null,
  });
}

/** Leaves out the automations that belong to a sync of a project, which only that sync runs. */
const isOwnAutomation = isNull(schema.workspaceAutomations.projectContentSyncId);

/** The automation that holds the settings and the import state of a project's sync. */
export async function getProjectContentSyncAutomation(input: {
  organizationId: string;
  syncId: string;
}): Promise<WorkspaceAutomationRecord | null> {
  const [row] = await db
    .select()
    .from(schema.workspaceAutomations)
    .where(
      and(
        eq(schema.workspaceAutomations.projectContentSyncId, input.syncId),
        eq(schema.workspaceAutomations.organizationId, input.organizationId),
      ),
    )
    .limit(1);
  return row ? serializeAutomation(row) : null;
}

export async function getWorkspaceAutomationById(input: {
  automationId: string;
  organizationId: string;
}): Promise<WorkspaceAutomationRecord | null> {
  const [row] = await db
    .select(automationAuthorSelect)
    .from(schema.workspaceAutomations)
    .leftJoin(schema.users, eq(schema.workspaceAutomations.authorUserId, schema.users.id))
    .where(
      and(
        eq(schema.workspaceAutomations.id, input.automationId),
        eq(schema.workspaceAutomations.organizationId, input.organizationId),
        isOwnAutomation,
      ),
    )
    .limit(1);

  return row ? serializeAutomationWithAuthor(row) : null;
}

function workspaceAutomationMatchesProjectId(projectId: string) {
  return or(
    eq(schema.workspaceAutomations.projectId, projectId),
    and(
      isNull(schema.workspaceAutomations.projectId),
      sql`(
        ${schema.workspaceAutomations.toolConfig}->'contentful'->>'projectId' = ${projectId}
        OR ${schema.workspaceAutomations.toolConfig}->'translation'->>'projectId' = ${projectId}
        OR ${schema.workspaceAutomations.toolConfig}->'github'->>'projectId' = ${projectId}
        OR ${schema.workspaceAutomations.toolConfig}->'createNativeTmsJob'->>'projectId' = ${projectId}
      )`,
    ),
  );
}

export async function listWorkspaceAutomations(input: {
  organizationId: string;
  projectId?: string;
  status?: WorkspaceAutomationStatus;
  contentfulWebhookConnectionId?: string;
  contentfulWebhookContentTypeId?: string | null;
  limit?: number;
  offset?: number;
}): Promise<WorkspaceAutomationRecord[]> {
  const contentfulContentTypeIdsJson =
    input.contentfulWebhookContentTypeId != null && input.contentfulWebhookContentTypeId !== ""
      ? JSON.stringify([input.contentfulWebhookContentTypeId])
      : null;

  const conditions = [
    eq(schema.workspaceAutomations.organizationId, input.organizationId),
    isOwnAutomation,
    ...(input.projectId ? [workspaceAutomationMatchesProjectId(input.projectId)] : []),
    ...(input.status ? [eq(schema.workspaceAutomations.status, input.status)] : []),
    ...(input.contentfulWebhookConnectionId
      ? [
          sql`${schema.workspaceAutomations.triggerConfig}->>'mode' = 'contentful'`,
          sql`${schema.workspaceAutomations.toolConfig}->'contentful'->>'enabled' = 'true'`,
          sql`${schema.workspaceAutomations.toolConfig}->'contentful'->>'connectionId' = ${input.contentfulWebhookConnectionId}`,
          ...(contentfulContentTypeIdsJson
            ? [
                sql`(
                  jsonb_array_length(
                    COALESCE(
                      ${schema.workspaceAutomations.toolConfig}->'contentful'->'contentTypeIds',
                      '[]'::jsonb
                    )
                  ) = 0
                  OR ${schema.workspaceAutomations.toolConfig}->'contentful'->'contentTypeIds' @> ${contentfulContentTypeIdsJson}::jsonb
                )`,
              ]
            : [
                sql`jsonb_array_length(
                  COALESCE(
                    ${schema.workspaceAutomations.toolConfig}->'contentful'->'contentTypeIds',
                    '[]'::jsonb
                  )
                ) = 0`,
              ]),
        ]
      : []),
  ];

  const rows = await db
    .select(automationAuthorSelect)
    .from(schema.workspaceAutomations)
    .leftJoin(schema.users, eq(schema.workspaceAutomations.authorUserId, schema.users.id))
    .where(and(...conditions))
    .orderBy(desc(schema.workspaceAutomations.createdAt))
    .limit(input.limit ?? 50)
    .offset(input.offset ?? 0);

  const automations = rows.map(serializeAutomationWithAuthor);
  return attachLatestAutomationRuns(input.organizationId, automations);
}

export async function listContentSyncAutomations(input: {
  organizationId: string;
  githubInstallationRepositoryId?: string;
  contentfulConnectionId?: string;
  projectId?: string;
  status?: WorkspaceAutomationStatus;
  limit?: number;
}): Promise<WorkspaceAutomationRecord[]> {
  const conditions = [
    eq(schema.workspaceAutomations.organizationId, input.organizationId),
    eq(schema.workspaceAutomations.kind, "content_sync"),
    ...(input.status ? [eq(schema.workspaceAutomations.status, input.status)] : []),
    ...(input.projectId ? [eq(schema.workspaceAutomations.projectId, input.projectId)] : []),
    ...(input.githubInstallationRepositoryId
      ? [
          sql`${schema.workspaceAutomations.syncConfig}->>'provider' = 'github'`,
          sql`${schema.workspaceAutomations.syncConfig}->>'connectionId' = ${input.githubInstallationRepositoryId}`,
        ]
      : []),
    ...(input.contentfulConnectionId
      ? [
          sql`${schema.workspaceAutomations.syncConfig}->>'provider' = 'contentful'`,
          sql`${schema.workspaceAutomations.syncConfig}->>'connectionId' = ${input.contentfulConnectionId}`,
        ]
      : []),
  ];

  const rows = await db
    .select()
    .from(schema.workspaceAutomations)
    .where(and(...conditions))
    .orderBy(desc(schema.workspaceAutomations.createdAt))
    .limit(input.limit ?? 100);

  return rows.map((row) => serializeAutomation(row));
}

async function attachLatestAutomationRuns(
  organizationId: string,
  automations: WorkspaceAutomationRecord[],
): Promise<WorkspaceAutomationRecord[]> {
  const automationIds = automations.map((automation) => automation.id);
  if (automationIds.length === 0) {
    return automations;
  }

  const runs = await db
    .selectDistinctOn([schema.workspaceAutomationRuns.automationId], {
      automationId: schema.workspaceAutomationRuns.automationId,
      status: schema.workspaceAutomationRuns.status,
      error: schema.workspaceAutomationRuns.error,
      completedAt: schema.workspaceAutomationRuns.completedAt,
      createdAt: schema.workspaceAutomationRuns.createdAt,
    })
    .from(schema.workspaceAutomationRuns)
    .where(
      and(
        eq(schema.workspaceAutomationRuns.organizationId, organizationId),
        inArray(schema.workspaceAutomationRuns.automationId, automationIds),
      ),
    )
    .orderBy(
      schema.workspaceAutomationRuns.automationId,
      desc(schema.workspaceAutomationRuns.createdAt),
    );

  const latestByAutomation = new Map(runs.map((run) => [run.automationId, run]));

  return automations.map((automation) => {
    const latest = latestByAutomation.get(automation.id);
    if (!latest) {
      return automation;
    }
    const errorMessage =
      latest.error && typeof latest.error.message === "string" ? latest.error.message : null;
    return {
      ...automation,
      lastRunStatus: latest.status,
      lastRunError: errorMessage,
      lastRunAt: latest.completedAt?.toISOString() ?? latest.createdAt.toISOString(),
    };
  });
}

export async function listSourceUploadWorkspaceAutomations(input: {
  organizationId: string;
  projectId: string;
  limit?: number;
}): Promise<WorkspaceAutomationRecord[]> {
  const rows = await db
    .select()
    .from(schema.workspaceAutomations)
    .where(
      and(
        eq(schema.workspaceAutomations.organizationId, input.organizationId),
        eq(schema.workspaceAutomations.status, "active"),
        sql`${schema.workspaceAutomations.triggerConfig}->>'mode' = 'source_upload'`,
        sql`(
          ${schema.workspaceAutomations.toolConfig}->'createNativeTmsJob'->>'enabled' = 'true'
          OR ${schema.workspaceAutomations.toolConfig}->'translation'->>'enabled' = 'true'
        )`,
        workspaceAutomationMatchesProjectId(input.projectId),
      ),
    )
    .orderBy(desc(schema.workspaceAutomations.createdAt))
    .limit(input.limit ?? 20);

  return rows.map((row) => serializeAutomation(row));
}

/**
 * Active automations that start when their Google Drive files change. Picked in random order, so
 * when there are more than one tick can check, every automation is still reached over time.
 */
export async function listGoogleDriveTriggerWorkspaceAutomations(input: {
  limit?: number;
}): Promise<WorkspaceAutomationRecord[]> {
  const rows = await db
    .select()
    .from(schema.workspaceAutomations)
    .where(
      and(
        eq(schema.workspaceAutomations.status, "active"),
        sql`${schema.workspaceAutomations.triggerConfig}->>'mode' = 'google_drive'`,
        sql`${schema.workspaceAutomations.toolConfig}->'googleDrive'->>'enabled' = 'true'`,
      ),
    )
    .orderBy(sql`random()`)
    .limit(input.limit ?? 100);

  return rows.map((row) => serializeAutomation(row));
}

export async function listDueWorkspaceAutomations(input: {
  now?: Date;
  limit?: number;
  organizationId?: string;
}): Promise<WorkspaceAutomationRecord[]> {
  const now = input.now ?? new Date();
  const limit = input.limit ?? 100;

  const rows = await db
    .select({
      automation: schema.workspaceAutomations,
    })
    .from(schema.workspaceAutomations)
    .leftJoin(
      schema.githubInstallationRepositories,
      eq(
        schema.workspaceAutomations.githubInstallationRepositoryId,
        schema.githubInstallationRepositories.id,
      ),
    )
    .where(
      and(
        eq(schema.workspaceAutomations.status, "active"),
        isNotNull(schema.workspaceAutomations.nextRunAt),
        lte(schema.workspaceAutomations.nextRunAt, now),
        sql`${schema.workspaceAutomations.triggerConfig}->>'mode' = 'scheduled'`,
        or(
          isNull(schema.workspaceAutomations.githubInstallationRepositoryId),
          and(
            eq(schema.githubInstallationRepositories.enabled, true),
            eq(schema.githubInstallationRepositories.archived, false),
          ),
        ),
        ...(input.organizationId
          ? [eq(schema.workspaceAutomations.organizationId, input.organizationId)]
          : []),
      ),
    )
    .orderBy(asc(schema.workspaceAutomations.nextRunAt), asc(schema.workspaceAutomations.id))
    .limit(limit);

  return rows.map(({ automation }) => serializeAutomation(automation));
}

export async function repairMissingScheduledWorkspaceAutomationNextRuns(input?: {
  now?: Date;
  limit?: number;
}): Promise<number> {
  const now = input?.now ?? new Date();
  const limit = input?.limit ?? 100;

  const rows = await db
    .select()
    .from(schema.workspaceAutomations)
    .where(
      and(
        eq(schema.workspaceAutomations.status, "active"),
        isNull(schema.workspaceAutomations.nextRunAt),
        sql`${schema.workspaceAutomations.triggerConfig}->>'mode' = 'scheduled'`,
      ),
    )
    .orderBy(asc(schema.workspaceAutomations.id))
    .limit(limit);

  let updated = 0;
  for (const row of rows) {
    const nextRunAt = resolveNextRunAtForWorkspaceAutomation(serializeAutomation(row), now);
    if (!nextRunAt) {
      continue;
    }

    await db
      .update(schema.workspaceAutomations)
      .set({
        nextRunAt,
        updatedAt: new Date(),
      })
      .where(eq(schema.workspaceAutomations.id, row.id));
    updated += 1;
  }

  return updated;
}

export async function listDueContentfulWorkspaceAutomations(input: {
  now?: Date;
  limit?: number;
  organizationId?: string;
}): Promise<WorkspaceAutomationRecord[]> {
  const now = input.now ?? new Date();
  const limit = input.limit ?? 100;

  const rows = await db
    .select()
    .from(schema.workspaceAutomations)
    .where(
      and(
        eq(schema.workspaceAutomations.status, "active"),
        isNotNull(schema.workspaceAutomations.nextRunAt),
        lte(schema.workspaceAutomations.nextRunAt, now),
        sql`${schema.workspaceAutomations.triggerConfig}->>'mode' = 'scheduled'`,
        sql`${schema.workspaceAutomations.toolConfig}->'contentful'->>'enabled' = 'true'`,
        ...(input.organizationId
          ? [eq(schema.workspaceAutomations.organizationId, input.organizationId)]
          : []),
      ),
    )
    .orderBy(asc(schema.workspaceAutomations.nextRunAt), asc(schema.workspaceAutomations.id))
    .limit(limit);

  return rows
    .map((row) => serializeAutomation(row))
    .filter(
      (automation) =>
        automation.triggerConfig.mode === "scheduled" &&
        hasWorkspaceAutomationContentfulWorkflow(automation.toolConfig),
    );
}

export async function advanceWorkspaceAutomationNextRun(input: {
  automationId: string;
  organizationId: string;
  completedAt?: Date;
}) {
  const automation = await getWorkspaceAutomationById({
    automationId: input.automationId,
    organizationId: input.organizationId,
  });
  if (!automation) {
    return;
  }

  const nextRunAt = resolveNextRunAtForWorkspaceAutomation(
    automation,
    input.completedAt ?? new Date(),
  );

  await db
    .update(schema.workspaceAutomations)
    .set({
      nextRunAt,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(schema.workspaceAutomations.id, input.automationId),
        eq(schema.workspaceAutomations.organizationId, input.organizationId),
      ),
    );
}

export async function createWorkspaceAutomationRun(input: {
  automationId: string;
  organizationId: string;
  triggerSource: WorkspaceAutomationRunTriggerSource;
  status?: WorkspaceAutomationRunStatus;
  idempotencyKey?: string | null;
  inputSnapshot?: Record<string, unknown>;
  outputSummary?: Record<string, unknown>;
  error?: Record<string, unknown> | null;
  githubRepositoryAutomationJobId?: string | null;
  startedAt?: Date | null;
  completedAt?: Date | null;
  actorKind?: ActivityActorKind;
  actorUserId?: string | null;
  actorCredentialId?: string | null;
}): Promise<WorkspaceAutomationRunRecord> {
  const automation = await getWorkspaceAutomationById({
    automationId: input.automationId,
    organizationId: input.organizationId,
  });
  if (!automation) {
    throw new Error("workspace_automation_not_found");
  }

  if (input.idempotencyKey) {
    const existing = await getWorkspaceAutomationRunByIdempotencyKey({
      organizationId: input.organizationId,
      automationId: input.automationId,
      idempotencyKey: input.idempotencyKey,
    });
    if (existing) {
      return existing;
    }
  }

  const [row] = await db
    .insert(schema.workspaceAutomationRuns)
    .values({
      automationId: input.automationId,
      organizationId: input.organizationId,
      triggerSource: input.triggerSource,
      status: input.status ?? "queued",
      actorKind: input.actorKind ?? "system",
      actorUserId: input.actorUserId ?? null,
      actorCredentialId: input.actorCredentialId ?? null,
      idempotencyKey: input.idempotencyKey ?? null,
      inputSnapshot: input.inputSnapshot ?? {},
      outputSummary: input.outputSummary ?? {},
      error: input.error ?? null,
      githubRepositoryAutomationJobId: input.githubRepositoryAutomationJobId ?? null,
      startedAt: input.startedAt ?? null,
      completedAt: input.completedAt ?? null,
    })
    .onConflictDoNothing({
      target: [
        schema.workspaceAutomationRuns.organizationId,
        schema.workspaceAutomationRuns.idempotencyKey,
      ],
      where: sql`${schema.workspaceAutomationRuns.idempotencyKey} IS NOT NULL`,
    })
    .returning();

  if (!row && input.idempotencyKey) {
    const existing = await getWorkspaceAutomationRunByIdempotencyKey({
      organizationId: input.organizationId,
      automationId: input.automationId,
      idempotencyKey: input.idempotencyKey,
    });
    if (existing) {
      return existing;
    }
  }

  if (!row) {
    throw new Error("failed_to_create_workspace_automation_run");
  }

  if (row.status === "running") {
    await enqueueAutomationRunStartedActivity({
      actorCredentialId: row.actorCredentialId,
      actorKind: row.actorKind,
      actorUserId: row.actorUserId,
      automationId: row.automationId,
      name: automation.name,
      organizationId: row.organizationId,
      runId: row.id,
      triggerSource: row.triggerSource,
    });
  }

  return serializeAutomationRun(row);
}

export async function enqueueWorkspaceAutomationRunOnce(input: {
  runId: string;
  organizationId: string;
  enqueue: () => Promise<void>;
}): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [run] = await tx
      .select({
        outputSummary: schema.workspaceAutomationRuns.outputSummary,
      })
      .from(schema.workspaceAutomationRuns)
      .where(
        and(
          eq(schema.workspaceAutomationRuns.id, input.runId),
          eq(schema.workspaceAutomationRuns.organizationId, input.organizationId),
        ),
      )
      .limit(1)
      .for("update");

    if (!run) {
      throw new Error("workspace_automation_run_not_found");
    }

    if (
      typeof run.outputSummary.orchestratorEnqueuedAt === "string" &&
      run.outputSummary.orchestratorEnqueuedAt.length > 0
    ) {
      return false;
    }

    await input.enqueue();

    await tx
      .update(schema.workspaceAutomationRuns)
      .set({
        outputSummary: {
          ...run.outputSummary,
          orchestratorEnqueuedAt: new Date().toISOString(),
        },
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(schema.workspaceAutomationRuns.id, input.runId),
          eq(schema.workspaceAutomationRuns.organizationId, input.organizationId),
        ),
      );

    return true;
  });
}

export async function updateWorkspaceAutomationRun(input: {
  runId: string;
  organizationId: string;
  status?: WorkspaceAutomationRunStatus;
  outputSummary?: Record<string, unknown>;
  error?: Record<string, unknown> | null;
  githubRepositoryAutomationJobId?: string | null;
  startedAt?: Date | null;
  completedAt?: Date | null;
}): Promise<WorkspaceAutomationRunRecord | null> {
  const transition = await db.transaction(async (tx) => {
    const [existing] = await tx
      .select({
        automationId: schema.workspaceAutomationRuns.automationId,
        automationName: schema.workspaceAutomations.name,
        status: schema.workspaceAutomationRuns.status,
        triggerSource: schema.workspaceAutomationRuns.triggerSource,
        actorKind: schema.workspaceAutomationRuns.actorKind,
        actorUserId: schema.workspaceAutomationRuns.actorUserId,
        actorCredentialId: schema.workspaceAutomationRuns.actorCredentialId,
      })
      .from(schema.workspaceAutomationRuns)
      .innerJoin(
        schema.workspaceAutomations,
        eq(schema.workspaceAutomations.id, schema.workspaceAutomationRuns.automationId),
      )
      .where(
        and(
          eq(schema.workspaceAutomationRuns.id, input.runId),
          eq(schema.workspaceAutomationRuns.organizationId, input.organizationId),
        ),
      )
      .limit(1)
      .for("update");

    if (!existing) return null;

    const [row] = await tx
      .update(schema.workspaceAutomationRuns)
      .set({
        ...(input.status !== undefined ? { status: input.status } : {}),
        ...(input.outputSummary !== undefined ? { outputSummary: input.outputSummary } : {}),
        ...(input.error !== undefined ? { error: input.error } : {}),
        ...(input.githubRepositoryAutomationJobId !== undefined
          ? { githubRepositoryAutomationJobId: input.githubRepositoryAutomationJobId }
          : {}),
        ...(input.startedAt !== undefined ? { startedAt: input.startedAt } : {}),
        ...(input.completedAt !== undefined ? { completedAt: input.completedAt } : {}),
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(schema.workspaceAutomationRuns.id, input.runId),
          eq(schema.workspaceAutomationRuns.organizationId, input.organizationId),
        ),
      )
      .returning();

    return row
      ? {
          row,
          existing,
          shouldEmitStarted: input.status === "running" && existing.status !== "running",
        }
      : null;
  });

  if (transition?.shouldEmitStarted) {
    const { row, existing } = transition;
    await enqueueAutomationRunStartedActivity({
      actorCredentialId: existing.actorCredentialId,
      actorKind: existing.actorKind,
      actorUserId: existing.actorUserId,
      automationId: row.automationId,
      name: existing.automationName,
      organizationId: row.organizationId,
      runId: row.id,
      triggerSource: row.triggerSource,
    });
  }

  return transition?.row ? serializeAutomationRun(transition.row) : null;
}

export async function getWorkspaceAutomationRunByIdempotencyKey(input: {
  organizationId: string;
  automationId: string;
  idempotencyKey: string;
}): Promise<WorkspaceAutomationRunRecord | null> {
  const [row] = await db
    .select()
    .from(schema.workspaceAutomationRuns)
    .where(
      and(
        eq(schema.workspaceAutomationRuns.organizationId, input.organizationId),
        eq(schema.workspaceAutomationRuns.automationId, input.automationId),
        eq(schema.workspaceAutomationRuns.idempotencyKey, input.idempotencyKey),
      ),
    )
    .limit(1);

  return row ? serializeAutomationRun(row) : null;
}

export async function getWorkspaceAutomationRunById(input: {
  runId: string;
  organizationId: string;
}): Promise<WorkspaceAutomationRunRecord | null> {
  const [row] = await db
    .select()
    .from(schema.workspaceAutomationRuns)
    .where(
      and(
        eq(schema.workspaceAutomationRuns.id, input.runId),
        eq(schema.workspaceAutomationRuns.organizationId, input.organizationId),
      ),
    )
    .limit(1);

  return row ? serializeAutomationRun(row) : null;
}

export async function listWorkspaceAutomationRuns(input: {
  automationId: string;
  organizationId: string;
  limit?: number;
  offset?: number;
}): Promise<WorkspaceAutomationRunRecord[]> {
  const rows = await db
    .select()
    .from(schema.workspaceAutomationRuns)
    .where(
      and(
        eq(schema.workspaceAutomationRuns.automationId, input.automationId),
        eq(schema.workspaceAutomationRuns.organizationId, input.organizationId),
      ),
    )
    .orderBy(desc(schema.workspaceAutomationRuns.createdAt))
    .limit(input.limit ?? 50)
    .offset(input.offset ?? 0);

  return rows.map(serializeAutomationRun);
}
