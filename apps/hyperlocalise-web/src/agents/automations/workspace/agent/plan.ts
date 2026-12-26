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
import {
  hasWorkspaceAutomationGithubAgentTool,
  hasWorkspaceAutomationGithubWorkflow,
} from "@/lib/agents/workspace-automation-github-mapping";
import { hasWorkspaceAutomationBitbucketAgentTool } from "@/lib/agents/workspace-automation-bitbucket-mapping";
import { hasWorkspaceAutomationGitlabAgentTool } from "@/lib/agents/workspace-automation-gitlab-mapping";
import {
  hasWorkspaceAutomationAssignTranslateWithAgentTool,
  hasWorkspaceAutomationContentfulWorkflow,
  hasWorkspaceAutomationCreateIssueTool,
  hasWorkspaceAutomationCreateNativeTmsJobTool,
  hasWorkspaceAutomationBrazeTool,
  hasWorkspaceAutomationBrazeCampaignsTool,
  hasWorkspaceAutomationCustomerIoTool,
  hasWorkspaceAutomationIterableTool,
  hasWorkspaceAutomationLoopsTool,
  hasWorkspaceAutomationHubspotTool,
  hasWorkspaceAutomationMailchimpTool,
  hasWorkspaceAutomationIntercomTool,
  hasWorkspaceAutomationGoogleDriveTool,
  hasWorkspaceAutomationSanityTool,
  hasWorkspaceAutomationWebflowTool,
  hasWorkspaceAutomationStoryblokTool,
  hasWorkspaceAutomationZendeskTool,
  hasWorkspaceAutomationNotionTool,
  hasWorkspaceAutomationListIssuesTool,
  hasWorkspaceAutomationWebSearchTool,
  type WorkspaceAutomationRecord,
  type WorkspaceAutomationToolConfig,
} from "@/lib/agents/workspace-automation-types";

import { getTemplateExecutorAgent } from "./workspace-template-manifest";

export const WORKSPACE_ORCHESTRATOR_TOOL_NAMES = [
  "use_github_repository",
  "use_gitlab_repository",
  "use_bitbucket_repository",
  "run_github_workflows",
  "run_contentful_translation",
  "import_intercom_articles",
  "push_intercom_translations",
  "import_sanity_documents",
  "push_sanity_translations",
  "import_webflow_items",
  "push_webflow_translations",
  "import_storyblok_stories",
  "push_storyblok_translations",
  "import_zendesk_articles",
  "push_zendesk_translations",
  "import_notion_pages",
  "push_notion_translations",
  "import_google_drive_files",
  "push_google_drive_translations",
  "import_braze_templates",
  "push_braze_templates",
  "import_braze_campaigns",
  "push_braze_campaigns",
  "import_customer_io_campaigns",
  "push_customer_io_campaigns",
  "import_iterable_templates",
  "push_iterable_templates",
  "import_loops_emails",
  "push_loops_emails",
  "import_hubspot_content",
  "push_hubspot_content",
  "import_mailchimp_content",
  "push_mailchimp_content",
  "create_native_tms_job",
  "assign_translate_with_agent",
  "list_issues",
  "create_issue",
  "use_crowdin",
  "use_semrush",
  "use_zernio",
  "use_mcp_server",
  "use_ahrefs",
  "use_web_search",
  "notify_slack",
  "notify_email",
  "notify_github_comment",
  "recall_memory",
] as const;

export type WorkspaceOrchestratorToolName = (typeof WORKSPACE_ORCHESTRATOR_TOOL_NAMES)[number];

export type WorkspaceOrchestratorPlan = {
  tools: WorkspaceOrchestratorToolName[];
};

export type WorkspaceOrchestratorTriggerContext = {
  templateSkillId?: string | null;
  operation?: string | null;
};

const WORKFLOW_TOOLS: WorkspaceOrchestratorToolName[] = [
  "use_github_repository",
  "use_gitlab_repository",
  "use_bitbucket_repository",
  "run_github_workflows",
  "run_contentful_translation",
  "import_intercom_articles",
  "push_intercom_translations",
  "import_sanity_documents",
  "push_sanity_translations",
  "import_webflow_items",
  "push_webflow_translations",
  "import_storyblok_stories",
  "push_storyblok_translations",
  "import_zendesk_articles",
  "push_zendesk_translations",
  "import_notion_pages",
  "push_notion_translations",
  "import_google_drive_files",
  "push_google_drive_translations",
  "create_native_tms_job",
  "assign_translate_with_agent",
  "list_issues",
  "create_issue",
  "use_crowdin",
  "use_semrush",
  "use_zernio",
  "use_mcp_server",
  "use_ahrefs",
  "use_web_search",
];

const NOTIFICATION_TOOLS: WorkspaceOrchestratorToolName[] = [
  "notify_slack",
  "notify_email",
  "notify_github_comment",
];

// recall_memory remains in the tool-name union but must not be added to execution plans: the
// orchestrator forces every planned tool, and planning recall_memory would make the lookup call
// mandatory on every run. Keeping it out of plans disables automation memory execution without
// affecting read-only guideline lookups elsewhere.
const MEMORY_ONLY_TOOLS: WorkspaceOrchestratorToolName[] = ["recall_memory"];

function workflowToolEnabled(
  tool: WorkspaceOrchestratorToolName,
  toolConfig: WorkspaceAutomationToolConfig,
): boolean {
  switch (tool) {
    case "use_github_repository":
      return hasWorkspaceAutomationGithubAgentTool(toolConfig);
    case "use_gitlab_repository":
      return hasWorkspaceAutomationGitlabAgentTool(toolConfig);
    case "use_bitbucket_repository":
      return hasWorkspaceAutomationBitbucketAgentTool(toolConfig);
    case "run_github_workflows":
      return hasWorkspaceAutomationGithubWorkflow(toolConfig);
    case "run_contentful_translation":
      return hasWorkspaceAutomationContentfulWorkflow(toolConfig);
    case "import_intercom_articles":
    case "push_intercom_translations":
      return hasWorkspaceAutomationIntercomTool(toolConfig);
    case "import_sanity_documents":
    case "push_sanity_translations":
      return hasWorkspaceAutomationSanityTool(toolConfig);
    case "import_webflow_items":
    case "push_webflow_translations":
      return hasWorkspaceAutomationWebflowTool(toolConfig);
    case "import_storyblok_stories":
    case "push_storyblok_translations":
      return hasWorkspaceAutomationStoryblokTool(toolConfig);
    case "import_zendesk_articles":
    case "push_zendesk_translations":
      return hasWorkspaceAutomationZendeskTool(toolConfig);
    case "import_notion_pages":
    case "push_notion_translations":
      return hasWorkspaceAutomationNotionTool(toolConfig);
    case "import_google_drive_files":
    case "push_google_drive_translations":
      return hasWorkspaceAutomationGoogleDriveTool(toolConfig);
    case "import_braze_templates":
    case "push_braze_templates":
      return hasWorkspaceAutomationBrazeTool(toolConfig);
    case "import_braze_campaigns":
    case "push_braze_campaigns":
      return hasWorkspaceAutomationBrazeCampaignsTool(toolConfig);
    case "import_customer_io_campaigns":
    case "push_customer_io_campaigns":
      return hasWorkspaceAutomationCustomerIoTool(toolConfig);
    case "import_iterable_templates":
    case "push_iterable_templates":
      return hasWorkspaceAutomationIterableTool(toolConfig);
    case "import_loops_emails":
    case "push_loops_emails":
      return hasWorkspaceAutomationLoopsTool(toolConfig);
    case "import_hubspot_content":
    case "push_hubspot_content":
      return hasWorkspaceAutomationHubspotTool(toolConfig);
    case "import_mailchimp_content":
    case "push_mailchimp_content":
      return hasWorkspaceAutomationMailchimpTool(toolConfig);
    case "create_native_tms_job":
      return hasWorkspaceAutomationCreateNativeTmsJobTool(toolConfig);
    case "assign_translate_with_agent":
      return hasWorkspaceAutomationAssignTranslateWithAgentTool(toolConfig);
    case "list_issues":
      return hasWorkspaceAutomationListIssuesTool(toolConfig);
    case "create_issue":
      return hasWorkspaceAutomationCreateIssueTool(toolConfig);
    case "use_crowdin":
      return Boolean(toolConfig.crowdin?.enabled && toolConfig.crowdin.projectId?.trim());
    case "use_semrush":
      return Boolean(toolConfig.semrush?.enabled && toolConfig.semrush.connectionId);
    case "use_zernio":
      return Boolean(toolConfig.zernio?.enabled && toolConfig.zernio.connectionId);
    case "use_mcp_server":
      return Boolean(toolConfig.mcp?.enabled && toolConfig.mcp.connectionId);
    case "use_ahrefs":
      return Boolean(toolConfig.ahrefs?.enabled);
    case "use_web_search":
      return hasWorkspaceAutomationWebSearchTool(toolConfig);
    default:
      return false;
  }
}

function notificationToolEnabled(
  tool: WorkspaceOrchestratorToolName,
  toolConfig: WorkspaceAutomationToolConfig,
): boolean {
  switch (tool) {
    case "notify_slack":
      return Boolean(toolConfig.slack?.enabled && toolConfig.slack.channelId);
    case "notify_email":
      return Boolean(
        toolConfig.email?.enabled &&
        toolConfig.email.recipients &&
        toolConfig.email.recipients.length > 0 &&
        toolConfig.email.from?.trim() &&
        toolConfig.email.workosUserId,
      );
    case "notify_github_comment":
      return Boolean(toolConfig.githubComment?.enabled);
    default:
      return false;
  }
}

function orderWorkflowTools(input: {
  toolConfig: WorkspaceAutomationToolConfig;
  templateSkillId?: string | null;
}): WorkspaceOrchestratorToolName[] {
  const enabled = WORKFLOW_TOOLS.filter((tool) => workflowToolEnabled(tool, input.toolConfig));
  if (enabled.length <= 1) {
    return enabled;
  }

  const executorAgent = input.templateSkillId
    ? getTemplateExecutorAgent(input.templateSkillId)
    : null;

  if (executorAgent === "contentful") {
    return [
      ...enabled.filter((tool) => tool === "run_contentful_translation"),
      ...enabled.filter((tool) => tool === "run_github_workflows"),
      ...enabled.filter((tool) => tool === "use_github_repository"),
      ...enabled.filter((tool) => tool === "use_gitlab_repository"),
      ...enabled.filter((tool) => tool === "use_bitbucket_repository"),
      ...enabled.filter((tool) => tool === "create_native_tms_job"),
      ...enabled.filter((tool) => tool === "assign_translate_with_agent"),
      ...enabled.filter((tool) => tool === "list_issues"),
      ...enabled.filter((tool) => tool === "create_issue"),
      ...enabled.filter((tool) => tool === "use_crowdin"),
      ...enabled.filter((tool) => tool === "use_semrush"),
      ...enabled.filter((tool) => tool === "use_zernio"),
      ...enabled.filter((tool) => tool === "use_mcp_server"),
      ...enabled.filter((tool) => tool === "use_ahrefs"),
      ...enabled.filter((tool) => tool === "use_web_search"),
    ];
  }

  return [
    ...enabled.filter((tool) => tool === "use_github_repository"),
    ...enabled.filter((tool) => tool === "use_gitlab_repository"),
    ...enabled.filter((tool) => tool === "use_bitbucket_repository"),
    ...enabled.filter((tool) => tool === "run_github_workflows"),
    ...enabled.filter((tool) => tool === "run_contentful_translation"),
    ...enabled.filter((tool) => tool === "create_native_tms_job"),
    ...enabled.filter((tool) => tool === "assign_translate_with_agent"),
    ...enabled.filter((tool) => tool === "list_issues"),
    ...enabled.filter((tool) => tool === "create_issue"),
    ...enabled.filter((tool) => tool === "use_crowdin"),
    ...enabled.filter((tool) => tool === "use_semrush"),
    ...enabled.filter((tool) => tool === "use_zernio"),
    ...enabled.filter((tool) => tool === "use_mcp_server"),
    ...enabled.filter((tool) => tool === "use_ahrefs"),
    ...enabled.filter((tool) => tool === "use_web_search"),
  ];
}

export function buildWorkspaceOrchestratorPlan(
  automation: WorkspaceAutomationRecord,
  triggerContext?: WorkspaceOrchestratorTriggerContext,
): WorkspaceOrchestratorPlan {
  if (hasWorkspaceAutomationIntercomTool(automation.toolConfig)) {
    const intercomTool =
      triggerContext?.operation === "push_approved"
        ? "push_intercom_translations"
        : "import_intercom_articles";
    const notificationTools = NOTIFICATION_TOOLS.filter((tool) =>
      notificationToolEnabled(tool, automation.toolConfig),
    );
    return { tools: [intercomTool, ...notificationTools] };
  }

  if (hasWorkspaceAutomationSanityTool(automation.toolConfig)) {
    const sanityTool =
      triggerContext?.operation === "push_approved"
        ? "push_sanity_translations"
        : "import_sanity_documents";
    const notificationTools = NOTIFICATION_TOOLS.filter((tool) =>
      notificationToolEnabled(tool, automation.toolConfig),
    );
    return { tools: [sanityTool, ...notificationTools] };
  }

  if (hasWorkspaceAutomationWebflowTool(automation.toolConfig)) {
    const webflowTool =
      triggerContext?.operation === "push_approved"
        ? "push_webflow_translations"
        : "import_webflow_items";
    const notificationTools = NOTIFICATION_TOOLS.filter((tool) =>
      notificationToolEnabled(tool, automation.toolConfig),
    );
    return { tools: [webflowTool, ...notificationTools] };
  }

  if (hasWorkspaceAutomationStoryblokTool(automation.toolConfig)) {
    const storyblokTool =
      triggerContext?.operation === "push_approved"
        ? "push_storyblok_translations"
        : "import_storyblok_stories";
    const notificationTools = NOTIFICATION_TOOLS.filter((tool) =>
      notificationToolEnabled(tool, automation.toolConfig),
    );
    return { tools: [storyblokTool, ...notificationTools] };
  }

  if (hasWorkspaceAutomationZendeskTool(automation.toolConfig)) {
    const zendeskTool =
      triggerContext?.operation === "push_approved"
        ? "push_zendesk_translations"
        : "import_zendesk_articles";
    const notificationTools = NOTIFICATION_TOOLS.filter((tool) =>
      notificationToolEnabled(tool, automation.toolConfig),
    );
    return { tools: [zendeskTool, ...notificationTools] };
  }

  if (hasWorkspaceAutomationNotionTool(automation.toolConfig)) {
    const notionTool =
      triggerContext?.operation === "push_approved"
        ? "push_notion_translations"
        : "import_notion_pages";
    const notificationTools = NOTIFICATION_TOOLS.filter((tool) =>
      notificationToolEnabled(tool, automation.toolConfig),
    );
    return { tools: [notionTool, ...notificationTools] };
  }

  if (hasWorkspaceAutomationGoogleDriveTool(automation.toolConfig)) {
    const googleDriveTool =
      triggerContext?.operation === "push_approved"
        ? "push_google_drive_translations"
        : "import_google_drive_files";
    const notificationTools = NOTIFICATION_TOOLS.filter((tool) =>
      notificationToolEnabled(tool, automation.toolConfig),
    );
    return { tools: [googleDriveTool, ...notificationTools] };
  }

  if (hasWorkspaceAutomationBrazeCampaignsTool(automation.toolConfig)) {
    const brazeTool =
      triggerContext?.operation === "push_approved"
        ? "push_braze_campaigns"
        : "import_braze_campaigns";
    const notificationTools = NOTIFICATION_TOOLS.filter((tool) =>
      notificationToolEnabled(tool, automation.toolConfig),
    );
    return { tools: [brazeTool, ...notificationTools] };
  }

  if (hasWorkspaceAutomationCustomerIoTool(automation.toolConfig)) {
    const customerIoTool =
      triggerContext?.operation === "push_approved"
        ? "push_customer_io_campaigns"
        : "import_customer_io_campaigns";
    const notificationTools = NOTIFICATION_TOOLS.filter((tool) =>
      notificationToolEnabled(tool, automation.toolConfig),
    );
    return { tools: [customerIoTool, ...notificationTools] };
  }

  if (hasWorkspaceAutomationIterableTool(automation.toolConfig)) {
    const iterableTool =
      triggerContext?.operation === "push_approved"
        ? "push_iterable_templates"
        : "import_iterable_templates";
    const notificationTools = NOTIFICATION_TOOLS.filter((tool) =>
      notificationToolEnabled(tool, automation.toolConfig),
    );
    return { tools: [iterableTool, ...notificationTools] };
  }

  if (hasWorkspaceAutomationBrazeTool(automation.toolConfig)) {
    const brazeTool =
      triggerContext?.operation === "push_approved"
        ? "push_braze_templates"
        : "import_braze_templates";
    const notificationTools = NOTIFICATION_TOOLS.filter((tool) =>
      notificationToolEnabled(tool, automation.toolConfig),
    );
    return { tools: [brazeTool, ...notificationTools] };
  }

  if (hasWorkspaceAutomationLoopsTool(automation.toolConfig)) {
    const loopsTool =
      triggerContext?.operation === "push_approved" ? "push_loops_emails" : "import_loops_emails";
    const notificationTools = NOTIFICATION_TOOLS.filter((tool) =>
      notificationToolEnabled(tool, automation.toolConfig),
    );
    return { tools: [loopsTool, ...notificationTools] };
  }

  if (hasWorkspaceAutomationHubspotTool(automation.toolConfig)) {
    const hubspotTool =
      triggerContext?.operation === "push_approved"
        ? "push_hubspot_content"
        : "import_hubspot_content";
    const notificationTools = NOTIFICATION_TOOLS.filter((tool) =>
      notificationToolEnabled(tool, automation.toolConfig),
    );
    return { tools: [hubspotTool, ...notificationTools] };
  }

  if (hasWorkspaceAutomationMailchimpTool(automation.toolConfig)) {
    const mailchimpTool =
      triggerContext?.operation === "push_approved"
        ? "push_mailchimp_content"
        : "import_mailchimp_content";
    const notificationTools = NOTIFICATION_TOOLS.filter((tool) =>
      notificationToolEnabled(tool, automation.toolConfig),
    );
    return { tools: [mailchimpTool, ...notificationTools] };
  }

  const workflowTools = orderWorkflowTools({
    toolConfig: automation.toolConfig,
    templateSkillId: triggerContext?.templateSkillId,
  });
  const notificationTools = NOTIFICATION_TOOLS.filter((tool) =>
    notificationToolEnabled(tool, automation.toolConfig),
  );

  return {
    tools: [...workflowTools, ...notificationTools],
  };
}

/**
 * Whether the plan includes an actionable workflow or notification tool. The recall_memory tool
 * is excluded defensively even though buildWorkspaceOrchestratorPlan no longer emits it.
 */
export function planHasActionableTool(plan: WorkspaceOrchestratorPlan): boolean {
  return plan.tools.some((tool) => !MEMORY_ONLY_TOOLS.includes(tool));
}
