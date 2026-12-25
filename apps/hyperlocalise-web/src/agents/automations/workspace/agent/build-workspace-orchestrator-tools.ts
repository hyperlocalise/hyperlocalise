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
import type { ToolSet } from "ai";

import type { WorkspaceOrchestratorSession } from "./context";
import type { WorkspaceOrchestratorToolName } from "./plan";
import { createAssignTranslateWithAgentTool } from "./tools/assign_translate_with_agent";
import { createCreateIssueTool } from "./tools/create_issue";
import { createNativeTmsJobTool } from "./tools/create_native_tms_job";
import { createListIssuesTool } from "./tools/list_issues";
import { createNotifyEmailTool } from "./tools/notify_email";
import { createNotifyGithubCommentTool } from "./tools/notify_github_comment";
import { createNotifySlackTool } from "./tools/notify_slack";
import { createRecallMemoryTool } from "./tools/recall_memory";
import { createImportBrazeCampaignsTool } from "./tools/import_braze_campaigns";
import { createImportHubspotContentTool } from "./tools/import_hubspot_content";
import { createImportLoopsEmailsTool } from "./tools/import_loops_emails";
import { createImportCustomerIoCampaignsTool } from "./tools/import_customer_io_campaigns";
import { createImportBrazeTemplatesTool } from "./tools/import_braze_templates";
import { createImportIterableTemplatesTool } from "./tools/import_iterable_templates";
import { createPushIterableTemplatesTool } from "./tools/push_iterable_templates";
import { createImportIntercomArticlesTool } from "./tools/import_intercom_articles";
import { createImportSanityDocumentsTool } from "./tools/import_sanity_documents";
import { createImportWebflowItemsTool } from "./tools/import_webflow_items";
import { createImportStoryblokStoriesTool } from "./tools/import_storyblok_stories";
import { createImportZendeskArticlesTool } from "./tools/import_zendesk_articles";
import { createImportNotionPagesTool } from "./tools/import_notion_pages";
import { createImportGoogleDriveFilesTool } from "./tools/import_google_drive_files";
import { createPushBrazeCampaignsTool } from "./tools/push_braze_campaigns";
import { createPushHubspotContentTool } from "./tools/push_hubspot_content";
import { createImportMailchimpContentTool } from "./tools/import_mailchimp_content";
import { createPushMailchimpContentTool } from "./tools/push_mailchimp_content";
import { createPushLoopsEmailsTool } from "./tools/push_loops_emails";
import { createPushCustomerIoCampaignsTool } from "./tools/push_customer_io_campaigns";
import { createPushBrazeTemplatesTool } from "./tools/push_braze_templates";
import { createPushIntercomTranslationsTool } from "./tools/push_intercom_translations";
import { createPushSanityTranslationsTool } from "./tools/push_sanity_translations";
import { createPushWebflowTranslationsTool } from "./tools/push_webflow_translations";
import { createPushStoryblokTranslationsTool } from "./tools/push_storyblok_translations";
import { createPushZendeskTranslationsTool } from "./tools/push_zendesk_translations";
import { createPushNotionTranslationsTool } from "./tools/push_notion_translations";
import { createPushGoogleDriveTranslationsTool } from "./tools/push_google_drive_translations";
import { createRunContentfulTranslationTool } from "./tools/run_contentful_translation";
import { createRunGithubWorkflowsTool } from "./tools/run_github_workflows";
import { createUseAhrefsTool } from "./tools/use_ahrefs";
import { createUseCrowdinTool } from "./tools/use_crowdin";
import { createUseGithubRepositoryTool } from "./tools/use_github_repository";
import { createUseBitbucketRepositoryTool } from "./tools/use_bitbucket_repository";
import { createUseGitlabRepositoryTool } from "./tools/use_gitlab_repository";
import { createUseMcpServerTool } from "./tools/use_mcp_server";
import { createUseSemrushTool } from "./tools/use_semrush";
import { createUseZernioTool } from "./tools/use_zernio";
import { createUseWebSearchTool } from "./tools/use_web_search";

const TOOL_BUILDERS: Record<
  WorkspaceOrchestratorToolName,
  (session: WorkspaceOrchestratorSession) => ToolSet[string]
> = {
  use_github_repository: createUseGithubRepositoryTool,
  use_gitlab_repository: createUseGitlabRepositoryTool,
  use_bitbucket_repository: createUseBitbucketRepositoryTool,
  run_github_workflows: createRunGithubWorkflowsTool,
  run_contentful_translation: createRunContentfulTranslationTool,
  import_intercom_articles: createImportIntercomArticlesTool,
  push_intercom_translations: createPushIntercomTranslationsTool,
  import_sanity_documents: createImportSanityDocumentsTool,
  push_sanity_translations: createPushSanityTranslationsTool,
  import_webflow_items: createImportWebflowItemsTool,
  push_webflow_translations: createPushWebflowTranslationsTool,
  import_storyblok_stories: createImportStoryblokStoriesTool,
  push_storyblok_translations: createPushStoryblokTranslationsTool,
  import_zendesk_articles: createImportZendeskArticlesTool,
  import_notion_pages: createImportNotionPagesTool,
  push_zendesk_translations: createPushZendeskTranslationsTool,
  push_notion_translations: createPushNotionTranslationsTool,
  import_google_drive_files: createImportGoogleDriveFilesTool,
  push_google_drive_translations: createPushGoogleDriveTranslationsTool,
  import_braze_templates: createImportBrazeTemplatesTool,
  push_braze_templates: createPushBrazeTemplatesTool,
  import_iterable_templates: createImportIterableTemplatesTool,
  push_iterable_templates: createPushIterableTemplatesTool,
  import_braze_campaigns: createImportBrazeCampaignsTool,
  push_braze_campaigns: createPushBrazeCampaignsTool,
  import_customer_io_campaigns: createImportCustomerIoCampaignsTool,
  push_customer_io_campaigns: createPushCustomerIoCampaignsTool,
  import_loops_emails: createImportLoopsEmailsTool,
  push_loops_emails: createPushLoopsEmailsTool,
  import_hubspot_content: createImportHubspotContentTool,
  push_hubspot_content: createPushHubspotContentTool,
  import_mailchimp_content: createImportMailchimpContentTool,
  push_mailchimp_content: createPushMailchimpContentTool,
  create_native_tms_job: createNativeTmsJobTool,
  assign_translate_with_agent: createAssignTranslateWithAgentTool,
  list_issues: createListIssuesTool,
  create_issue: createCreateIssueTool,
  use_crowdin: createUseCrowdinTool,
  use_semrush: createUseSemrushTool,
  use_zernio: createUseZernioTool,
  use_mcp_server: createUseMcpServerTool,
  use_ahrefs: createUseAhrefsTool,
  use_web_search: createUseWebSearchTool,
  notify_slack: createNotifySlackTool,
  notify_email: createNotifyEmailTool,
  notify_github_comment: createNotifyGithubCommentTool,
  recall_memory: createRecallMemoryTool,
};

export function buildWorkspaceOrchestratorTools(session: WorkspaceOrchestratorSession): ToolSet {
  const tools: ToolSet = {};

  for (const toolName of session.plan.tools) {
    tools[toolName] = TOOL_BUILDERS[toolName](session);
  }

  return tools;
}
