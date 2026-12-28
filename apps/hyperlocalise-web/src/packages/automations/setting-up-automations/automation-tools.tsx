"use client";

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
import type { ReactElement } from "react";
import { EnvelopeIcon, FoldersIcon, GlobeIcon, MagnifyingGlassIcon } from "@phosphor-icons/react";
import type { MessageDescriptor } from "react-intl";
import type { SimpleIcon } from "simple-icons";
import {
  siBitbucket,
  siContentful,
  siCrowdin,
  siGithub,
  siGitlab,
  siGoogledrive,
  siIntercom,
  siModelcontextprotocol,
  siNotion,
  siSanity,
  siSemrush,
  siStoryblok,
  siWebflow,
  siZendesk,
} from "simple-icons";

import { IntegrationLogo } from "@/components/integration-logo/integration-logo";
import { SimpleBrandIcon } from "@/components/integration-logo/simple-brand-icon";
import { GuidelineIcon, JobsIcon, QueriesIcon } from "@/components/ui/app-icons";
import { UnicornIcon } from "@/components/unicorn-icon/unicorn-icon";
import type { WorkspaceAutomationSkillTool } from "@/lib/agents/workspace-automation-skills";
import type { WorkspaceAutomationFormState } from "@/lib/agents/workspace-automation-view-model";
import type { AutomationIconTone } from "@/packages/automations/tracking-automations/automation-icon-tile";

import type { AutomationConnections } from "./automation-connections";
import { automationEditorMessages as editorMessages } from "./automation-editor.messages";
import type { AutomationToolId } from "./automation-tool";
import { automationToolsMessages as messages } from "./automation-tools.messages";
import { collectCrowdinProjects } from "./crowdin-projects";
import {
  defaultCrowdinProjectId,
  resolveDefaultBitbucketRepository,
  resolveDefaultGithubRepositoryId,
  resolveDefaultGitlabProject,
  withBitbucketRepository,
  withGitlabRepository,
} from "./tool-defaults";

type Form = WorkspaceAutomationFormState;

/** What a tool does for the automation, which is where it stands in the list. */
export type AutomationToolGroup = "look_up" | "content" | "work" | "tell";

export const AUTOMATION_TOOL_GROUPS: ReadonlyArray<{
  id: AutomationToolGroup;
  title: MessageDescriptor;
}> = [
  { id: "look_up", title: messages.groupLookUp },
  { id: "content", title: messages.groupContent },
  { id: "work", title: messages.groupWork },
  { id: "tell", title: messages.groupTell },
];

export type AutomationToolDefinition = {
  id: AutomationToolId;
  group: AutomationToolGroup;
  name: MessageDescriptor;
  /** What it does, in a sentence. */
  description: MessageDescriptor;
  icon: ReactElement;
  tone: AutomationIconTone;
  isAdded: (form: Form) => boolean;
  add: (form: Form, context: AddToolContext) => Form;
  remove: (form: Form) => Form;
  /** Names the bin of its row. */
  removeLabel: MessageDescriptor;
  /** Left out for a tool of Hyperlocalise. Undefined as long as the answer isn't known. */
  isConnected?: (connections: AutomationConnections) => boolean | undefined;
  /** A tool in the list that can't be in the same automation. */
  isBlocked?: (form: Form) => boolean;
  /** What skills call it, when a skill can bring it. */
  skillTool?: WorkspaceAutomationSkillTool;
  /** The problems that a save can find with it. */
  errorKeys?: readonly string[];
};

/** What a new tool takes its first values from. */
export type AddToolContext = {
  connections: AutomationConnections;
  projectSourceLocale?: string | null;
};

/** Brand marks keep their colour, except in a row that is off, where they go grey. */
export const BRAND_ICON_CLASS = "size-4 in-data-disabled:grayscale";

export function ToolIcon({
  colored = true,
  icon,
}: {
  /** Off for a tool that cannot be used yet. */
  colored?: boolean;
  icon?: SimpleIcon;
}) {
  return icon ? (
    <SimpleBrandIcon icon={icon} colored={colored} className={BRAND_ICON_CLASS} />
  ) : (
    <MagnifyingGlassIcon className="size-4" />
  );
}

function logo(file: string) {
  return <IntegrationLogo src={`/images/${file}`} className={BRAND_ICON_CLASS} />;
}

const GITHUB_ERRORS = ["githubRepository"] as const;

function usesAnotherRepository(form: Form) {
  return form.gitlabEnabled || form.bitbucketEnabled;
}

function removeGithub(form: Form): Form {
  return {
    ...form,
    githubEnabled: false,
    repositoryTargetKind: form.githubCommentEnabled ? "github" : "none",
    githubInstallationRepositoryId: form.githubCommentEnabled
      ? form.githubInstallationRepositoryId
      : "",
  };
}

function withGithubRepository(form: Form, { connections }: AddToolContext): Form {
  return {
    ...form,
    repositoryTargetKind: "github",
    githubInstallationRepositoryId: resolveDefaultGithubRepositoryId(
      form,
      connections.repositories,
    ),
    gitlabEnabled: false,
    gitlabPathWithNamespace: "",
  };
}

/** Every tool, in the order of its group. */
export const AUTOMATION_TOOLS: readonly AutomationToolDefinition[] = [
  {
    id: "guideline",
    group: "look_up",
    name: editorMessages.memories,
    description: editorMessages.memoriesDescription,
    icon: <GuidelineIcon className="size-4" />,
    tone: "builtIn",
    isAdded: (form) => form.knowledgeEnabled,
    add: (form) => ({ ...form, knowledgeEnabled: true }),
    remove: (form) => ({ ...form, knowledgeEnabled: false }),
    removeLabel: editorMessages.removeMemoriesTool,
  },
  {
    id: "knowledge_files",
    group: "look_up",
    name: editorMessages.knowledgeFiles,
    description: editorMessages.knowledgeFilesDescription,
    icon: <FoldersIcon className="size-4" />,
    tone: "builtIn",
    isAdded: (form) => form.knowledgeFilesEnabled,
    add: (form) => ({ ...form, knowledgeFilesEnabled: true }),
    remove: (form) => ({ ...form, knowledgeFilesEnabled: false }),
    removeLabel: editorMessages.removeKnowledgeFilesTool,
  },
  {
    id: "github",
    group: "look_up",
    name: editorMessages.useGithubRepo,
    description: editorMessages.useGithubRepoDescription,
    icon: <ToolIcon icon={siGithub} />,
    tone: "external",
    isAdded: (form) => form.githubEnabled && form.githubMode === "agent",
    add: (form, context) => ({
      ...withGithubRepository(form, context),
      githubEnabled: true,
      githubMode: "agent",
      pushSourceEnabled: false,
      pullTranslationsEnabled: false,
      validationEnabled: false,
    }),
    remove: removeGithub,
    removeLabel: editorMessages.removeGithubRepoTool,
    isConnected: ({ skillConnections }) => skillConnections.github,
    isBlocked: (form) => form.githubEnabled || usesAnotherRepository(form),
    skillTool: "use_github_repository",
    errorKeys: GITHUB_ERRORS,
  },
  {
    id: "gitlab",
    group: "look_up",
    name: editorMessages.useGitlabRepo,
    description: editorMessages.useGitlabRepoDescription,
    icon: <ToolIcon icon={siGitlab} />,
    tone: "external",
    isAdded: (form) => form.gitlabEnabled,
    add: (form, { connections }) =>
      withGitlabRepository(form, {
        pathWithNamespace:
          resolveDefaultGitlabProject(form, connections.gitlabProjects)?.pathWithNamespace ?? "",
      }),
    remove: (form) => ({
      ...form,
      gitlabEnabled: false,
      gitlabPathWithNamespace: "",
      repositoryTargetKind: form.githubEnabled || form.githubCommentEnabled ? "github" : "none",
    }),
    removeLabel: editorMessages.removeGitlabRepoTool,
    isConnected: ({ gitlabConnected }) => gitlabConnected,
    isBlocked: (form) => form.githubEnabled || form.githubCommentEnabled || form.bitbucketEnabled,
    errorKeys: ["gitlabRepository"],
  },
  {
    id: "bitbucket",
    group: "look_up",
    name: editorMessages.useBitbucketRepo,
    description: editorMessages.useBitbucketRepoDescription,
    icon: <ToolIcon icon={siBitbucket} />,
    tone: "external",
    isAdded: (form) => form.bitbucketEnabled,
    add: (form, { connections }) =>
      withBitbucketRepository(form, {
        fullName:
          resolveDefaultBitbucketRepository(form, connections.bitbucketRepositories)?.fullName ??
          "",
      }),
    remove: (form) => ({
      ...form,
      bitbucketEnabled: false,
      bitbucketRepositoryFullName: "",
      repositoryTargetKind: "none",
    }),
    removeLabel: editorMessages.removeBitbucketRepoTool,
    isConnected: ({ bitbucketConnected }) => bitbucketConnected,
    isBlocked: (form) => form.githubEnabled || form.githubCommentEnabled || form.gitlabEnabled,
    errorKeys: ["bitbucketRepository"],
  },
  {
    id: "crowdin",
    group: "look_up",
    name: editorMessages.crowdin,
    description: editorMessages.crowdinDescription,
    icon: <ToolIcon icon={siCrowdin} />,
    tone: "external",
    isAdded: (form) => form.crowdinEnabled,
    add: (form, { connections }) => ({
      ...form,
      crowdinEnabled: true,
      crowdinProjectId: defaultCrowdinProjectId(
        form,
        collectCrowdinProjects(connections.projects, connections.crowdinLiveProjects),
      ),
    }),
    remove: (form) => ({ ...form, crowdinEnabled: false, crowdinProjectId: "" }),
    removeLabel: editorMessages.removeCrowdinTool,
    isConnected: ({ skillConnections }) => skillConnections.crowdin,
    skillTool: "use_crowdin",
    errorKeys: ["crowdinProjectId"],
  },
  {
    id: "list_queries",
    group: "look_up",
    name: editorMessages.listIssues,
    description: editorMessages.listIssuesDescription,
    icon: <QueriesIcon className="size-4" />,
    tone: "builtIn",
    isAdded: (form) => form.listIssuesEnabled,
    add: (form) => ({ ...form, listIssuesEnabled: true }),
    remove: (form) => ({ ...form, listIssuesEnabled: false }),
    removeLabel: editorMessages.removeListIssues,
    skillTool: "list_issues",
  },
  {
    id: "web_search",
    group: "look_up",
    name: editorMessages.webSearch,
    description: editorMessages.webSearchDescription,
    icon: <GlobeIcon className="size-4" />,
    tone: "builtIn",
    isAdded: (form) => form.webSearchEnabled,
    add: (form) => ({ ...form, webSearchEnabled: true }),
    remove: (form) => ({ ...form, webSearchEnabled: false, webSearchProvider: "auto" }),
    removeLabel: editorMessages.removeWebSearchTool,
    skillTool: "use_web_search",
  },
  {
    id: "mcp",
    group: "look_up",
    name: editorMessages.mcpServer,
    description: editorMessages.mcpServerDescription,
    icon: <ToolIcon icon={siModelcontextprotocol} />,
    tone: "external",
    isAdded: (form) => form.mcpEnabled,
    add: (form) => ({ ...form, mcpEnabled: true }),
    remove: (form) => ({ ...form, mcpEnabled: false, mcpConnectionId: "" }),
    removeLabel: editorMessages.removeMcpServerTool,
    isConnected: (connections) => usableMcpServers(connections).length > 0,
    errorKeys: ["mcpConnectionId"],
  },
  {
    id: "semrush",
    group: "look_up",
    name: editorMessages.semrush,
    description: editorMessages.semrushDescription,
    icon: <ToolIcon icon={siSemrush} />,
    tone: "external",
    isAdded: (form) => form.semrushEnabled,
    add: (form) => ({ ...form, semrushEnabled: true }),
    remove: (form) => ({ ...form, semrushEnabled: false, semrushConnectionId: "" }),
    removeLabel: editorMessages.removeSemrushTool,
    isConnected: ({ semrushConnections }) => usableConnections(semrushConnections).length > 0,
    errorKeys: ["semrushConnectionId"],
  },
  {
    id: "ahrefs",
    group: "look_up",
    name: editorMessages.ahrefs,
    description: editorMessages.ahrefsDescription,
    icon: logo("ahrefs-logo.svg"),
    tone: "external",
    isAdded: (form) => form.ahrefsEnabled,
    add: (form) => ({ ...form, ahrefsEnabled: true }),
    remove: (form) => ({ ...form, ahrefsEnabled: false }),
    removeLabel: editorMessages.removeAhrefsTool,
    isConnected: ({ ahrefsConnected }) => ahrefsConnected,
    errorKeys: ["ahrefs"],
  },
  {
    id: "github_sync",
    group: "content",
    name: editorMessages.githubSyncWorkflows,
    description: editorMessages.githubSyncWorkflowsDescription,
    icon: <ToolIcon icon={siGithub} />,
    tone: "external",
    isAdded: (form) => form.githubEnabled && form.githubMode === "sync",
    add: (form, context) => ({
      ...withGithubRepository(form, context),
      githubEnabled: true,
      githubMode: "sync",
      validationEnabled:
        form.pushSourceEnabled || form.pullTranslationsEnabled ? form.validationEnabled : true,
    }),
    remove: (form) => ({
      ...removeGithub(form),
      pushSourceEnabled: false,
      pullTranslationsEnabled: false,
      validationEnabled: false,
    }),
    removeLabel: editorMessages.removeGithubSyncWorkflows,
    isConnected: ({ skillConnections }) => skillConnections.github,
    isBlocked: (form) => form.githubEnabled || usesAnotherRepository(form),
    errorKeys: GITHUB_ERRORS,
  },
  {
    id: "contentful",
    group: "content",
    name: editorMessages.contentfulTranslate,
    description: editorMessages.contentfulTranslateConnectedDescription,
    icon: <ToolIcon icon={siContentful} />,
    tone: "external",
    isAdded: (form) => form.contentfulEnabled,
    add: (form) => ({
      ...form,
      contentfulEnabled: true,
      triggerMode: form.triggerMode === "manual" ? "contentful" : form.triggerMode,
      contentfulRunQa: true,
      contentfulWriteDrafts: true,
    }),
    remove: (form) => ({ ...form, contentfulEnabled: false }),
    removeLabel: editorMessages.removeContentfulTranslate,
    isConnected: ({ skillConnections }) => skillConnections.contentful,
    skillTool: "run_contentful_translation",
    errorKeys: ["contentfulConnectionId", "contentfulTargetLocales", "contentfulEntryId"],
  },
  {
    id: "intercom",
    group: "content",
    name: editorMessages.syncIntercomTitle,
    description: editorMessages.syncIntercomDescription,
    icon: <ToolIcon icon={siIntercom} />,
    tone: "external",
    isAdded: (form) => form.intercomEnabled,
    add: (form) => ({ ...form, intercomEnabled: true }),
    remove: (form) => ({ ...form, intercomEnabled: false }),
    removeLabel: editorMessages.removeSyncIntercom,
    isConnected: ({ skillConnections }) => skillConnections.intercom,
    skillTool: "import_intercom_articles",
    errorKeys: ["intercomHelpCenterId", "intercomSourceLocale", "intercom"],
  },
  {
    id: "google_drive",
    group: "content",
    name: editorMessages.syncGoogleDriveTitle,
    description: editorMessages.syncGoogleDriveDescription,
    icon: <ToolIcon icon={siGoogledrive} />,
    tone: "external",
    isAdded: (form) => form.googleDriveEnabled,
    add: (form) => ({ ...form, googleDriveEnabled: true }),
    remove: (form) => ({ ...form, googleDriveEnabled: false }),
    removeLabel: editorMessages.removeSyncGoogleDrive,
    isConnected: ({ skillConnections }) => skillConnections.google_drive,
    skillTool: "import_google_drive_files",
    errorKeys: ["googleDrive"],
  },
  {
    id: "sanity",
    group: "content",
    name: editorMessages.syncSanityTitle,
    description: editorMessages.syncSanityDescription,
    icon: <ToolIcon icon={siSanity} />,
    tone: "external",
    isAdded: (form) => form.sanityEnabled,
    add: (form) => ({ ...form, sanityEnabled: true }),
    remove: (form) => ({ ...form, sanityEnabled: false }),
    removeLabel: editorMessages.removeSyncSanity,
    isConnected: ({ skillConnections }) => skillConnections.sanity,
    skillTool: "import_sanity_documents",
    errorKeys: [
      "sanityProjectId",
      "sanityDataset",
      "sanityDocumentTypes",
      "sanitySourceLocale",
      "sanity",
    ],
  },
  {
    id: "webflow",
    group: "content",
    name: editorMessages.syncWebflowTitle,
    description: editorMessages.syncWebflowDescription,
    icon: <ToolIcon icon={siWebflow} />,
    tone: "external",
    isAdded: (form) => form.webflowEnabled,
    add: (form) => ({ ...form, webflowEnabled: true }),
    remove: (form) => ({ ...form, webflowEnabled: false }),
    removeLabel: editorMessages.removeSyncWebflow,
    isConnected: ({ skillConnections }) => skillConnections.webflow,
    skillTool: "import_webflow_items",
    errorKeys: ["webflowConnectionId", "webflowCollectionIds", "webflowSourceLocale", "webflow"],
  },
  {
    id: "storyblok",
    group: "content",
    name: editorMessages.syncStoryblokTitle,
    description: editorMessages.syncStoryblokDescription,
    icon: <ToolIcon icon={siStoryblok} />,
    tone: "external",
    isAdded: (form) => form.storyblokEnabled,
    add: (form) => ({ ...form, storyblokEnabled: true }),
    remove: (form) => ({ ...form, storyblokEnabled: false }),
    removeLabel: editorMessages.removeSyncStoryblok,
    isConnected: ({ skillConnections }) => skillConnections.storyblok,
    skillTool: "import_storyblok_stories",
    errorKeys: ["storyblokConnectionId", "storyblok"],
  },
  {
    id: "zendesk",
    group: "content",
    name: editorMessages.syncZendeskTitle,
    description: editorMessages.syncZendeskDescription,
    icon: <ToolIcon icon={siZendesk} />,
    tone: "external",
    isAdded: (form) => form.zendeskEnabled,
    add: (form) => ({ ...form, zendeskEnabled: true }),
    remove: (form) => ({ ...form, zendeskEnabled: false }),
    removeLabel: editorMessages.removeSyncZendesk,
    isConnected: ({ skillConnections }) => skillConnections.zendesk,
    skillTool: "import_zendesk_articles",
    errorKeys: ["zendeskConnectionId", "zendesk"],
  },
  {
    id: "notion",
    group: "content",
    name: editorMessages.syncNotionTitle,
    description: editorMessages.syncNotionDescription,
    icon: <ToolIcon icon={siNotion} />,
    tone: "external",
    isAdded: (form) => form.notionEnabled,
    add: (form) => ({ ...form, notionEnabled: true }),
    remove: (form) => ({ ...form, notionEnabled: false }),
    removeLabel: editorMessages.removeSyncNotion,
    isConnected: ({ skillConnections }) => skillConnections.notion,
    skillTool: "import_notion_pages",
    errorKeys: ["notionSources", "notion"],
  },
  {
    id: "braze",
    group: "content",
    name: editorMessages.syncBrazeTitle,
    description: editorMessages.syncBrazeDescription,
    icon: logo("braze-logo.svg"),
    tone: "external",
    isAdded: (form) => form.brazeEnabled,
    add: (form) => ({
      ...form,
      brazeEnabled: true,
      brazeCampaignsEnabled: false,
      iterableEnabled: false,
      loopsEnabled: false,
      hubspotEnabled: false,
    }),
    remove: (form) => ({ ...form, brazeEnabled: false }),
    removeLabel: editorMessages.removeSyncBraze,
    isConnected: ({ skillConnections }) => skillConnections.braze,
    isBlocked: (form) =>
      form.brazeCampaignsEnabled ||
      form.iterableEnabled ||
      form.loopsEnabled ||
      form.hubspotEnabled,
    skillTool: "import_braze_templates",
    errorKeys: ["brazeSourceLocale", "braze"],
  },
  {
    id: "braze_campaigns",
    group: "content",
    name: editorMessages.syncBrazeCampaignsTitle,
    description: editorMessages.syncBrazeCampaignsDescription,
    icon: logo("braze-logo.svg"),
    tone: "external",
    isAdded: (form) => form.brazeCampaignsEnabled,
    add: (form) => ({
      ...form,
      brazeCampaignsEnabled: true,
      brazeEnabled: false,
      iterableEnabled: false,
      loopsEnabled: false,
      hubspotEnabled: false,
    }),
    remove: (form) => ({ ...form, brazeCampaignsEnabled: false }),
    removeLabel: editorMessages.removeSyncBraze,
    isConnected: ({ skillConnections }) => skillConnections.braze,
    isBlocked: (form) =>
      form.brazeEnabled || form.iterableEnabled || form.loopsEnabled || form.hubspotEnabled,
    skillTool: "import_braze_campaigns",
    errorKeys: ["brazeSourceLocale", "braze"],
  },
  {
    id: "customer_io",
    group: "content",
    name: editorMessages.syncCustomerIoTitle,
    description: editorMessages.syncCustomerIoDescription,
    icon: logo("customerio-logo.svg"),
    tone: "external",
    isAdded: (form) => form.customerIoEnabled,
    add: (form) => ({
      ...form,
      customerIoEnabled: true,
      brazeEnabled: false,
      brazeCampaignsEnabled: false,
      iterableEnabled: false,
      loopsEnabled: false,
      hubspotEnabled: false,
    }),
    remove: (form) => ({ ...form, customerIoEnabled: false }),
    removeLabel: editorMessages.removeSyncCustomerIo,
    isConnected: ({ skillConnections }) => skillConnections.customer_io,
    isBlocked: (form) =>
      form.brazeEnabled ||
      form.brazeCampaignsEnabled ||
      form.iterableEnabled ||
      form.loopsEnabled ||
      form.hubspotEnabled,
    skillTool: "import_customer_io_campaigns",
    errorKeys: ["customerIo"],
  },
  {
    id: "iterable",
    group: "content",
    name: editorMessages.syncIterableTitle,
    description: editorMessages.syncIterableDescription,
    icon: logo("iterable-logo.png"),
    tone: "external",
    isAdded: (form) => form.iterableEnabled,
    add: (form, { projectSourceLocale }) => ({
      ...form,
      iterableEnabled: true,
      iterableSourceLocale: form.iterableSourceLocale.trim() || projectSourceLocale?.trim() || "",
      loopsEnabled: false,
      brazeEnabled: false,
      brazeCampaignsEnabled: false,
      customerIoEnabled: false,
    }),
    remove: (form) => ({ ...form, iterableEnabled: false }),
    removeLabel: editorMessages.removeSyncIterable,
    isConnected: ({ skillConnections }) => skillConnections.iterable,
    isBlocked: (form) =>
      form.loopsEnabled ||
      form.brazeEnabled ||
      form.brazeCampaignsEnabled ||
      form.customerIoEnabled,
    skillTool: "import_iterable_templates",
    errorKeys: ["iterableSourceLocale", "iterable"],
  },
  {
    id: "loops",
    group: "content",
    name: editorMessages.syncLoopsTitle,
    description: editorMessages.syncLoopsDescription,
    icon: logo("loops-logo.png"),
    tone: "external",
    isAdded: (form) => form.loopsEnabled,
    add: (form) => ({
      ...form,
      loopsEnabled: true,
      iterableEnabled: false,
      brazeEnabled: false,
      brazeCampaignsEnabled: false,
      customerIoEnabled: false,
      hubspotEnabled: false,
    }),
    remove: (form) => ({ ...form, loopsEnabled: false }),
    removeLabel: editorMessages.removeSyncLoops,
    isConnected: ({ skillConnections }) => skillConnections.loops,
    isBlocked: (form) =>
      form.iterableEnabled ||
      form.brazeEnabled ||
      form.brazeCampaignsEnabled ||
      form.customerIoEnabled ||
      form.hubspotEnabled,
    skillTool: "import_loops_emails",
    errorKeys: ["loops"],
  },
  {
    id: "hubspot",
    group: "content",
    name: editorMessages.syncHubspotTitle,
    description: editorMessages.syncHubspotDescription,
    icon: logo("hubspot-logo.svg"),
    tone: "external",
    isAdded: (form) => form.hubspotEnabled,
    add: (form) => ({
      ...form,
      hubspotEnabled: true,
      mailchimpEnabled: false,
      brazeEnabled: false,
      brazeCampaignsEnabled: false,
      customerIoEnabled: false,
      loopsEnabled: false,
    }),
    remove: (form) => ({ ...form, hubspotEnabled: false }),
    removeLabel: editorMessages.removeSyncHubSpot,
    isConnected: ({ skillConnections }) => skillConnections.hubspot,
    isBlocked: (form) =>
      form.mailchimpEnabled ||
      form.brazeEnabled ||
      form.brazeCampaignsEnabled ||
      form.customerIoEnabled ||
      form.loopsEnabled,
    skillTool: "import_hubspot_content",
    errorKeys: ["hubspot"],
  },
  {
    id: "mailchimp",
    group: "content",
    name: editorMessages.syncMailchimpTitle,
    description: editorMessages.syncMailchimpDescription,
    icon: logo("mailchimp-logo.svg"),
    tone: "external",
    isAdded: (form) => form.mailchimpEnabled,
    add: (form) => ({
      ...form,
      mailchimpEnabled: true,
      hubspotEnabled: false,
      brazeEnabled: false,
      brazeCampaignsEnabled: false,
      customerIoEnabled: false,
      iterableEnabled: false,
      loopsEnabled: false,
    }),
    remove: (form) => ({ ...form, mailchimpEnabled: false }),
    removeLabel: editorMessages.removeSyncMailchimp,
    isConnected: ({ skillConnections }) => skillConnections.mailchimp,
    isBlocked: (form) =>
      form.hubspotEnabled ||
      form.brazeEnabled ||
      form.brazeCampaignsEnabled ||
      form.customerIoEnabled ||
      form.iterableEnabled ||
      form.loopsEnabled,
    skillTool: "import_mailchimp_content",
    errorKeys: ["mailchimp"],
  },
  {
    id: "create_job",
    group: "work",
    name: editorMessages.createJob,
    description: editorMessages.createJobDescription,
    icon: <JobsIcon className="size-4" />,
    tone: "builtIn",
    isAdded: (form) => form.createNativeTmsJobEnabled,
    add: (form) => ({
      ...form,
      createNativeTmsJobEnabled: true,
      createNativeTmsJobUseProjectTargetLocales: true,
      triggerMode: form.triggerMode === "manual" ? "source_upload" : form.triggerMode,
    }),
    remove: (form) => ({
      ...form,
      createNativeTmsJobEnabled: false,
      createNativeTmsJobTargetLocales: [],
      assignTranslateWithAgentEnabled: false,
      triggerMode:
        form.triggerMode === "source_upload" && !form.contentfulEnabled
          ? "manual"
          : form.triggerMode,
    }),
    removeLabel: editorMessages.removeCreateJob,
    skillTool: "create_native_tms_job",
    errorKeys: ["createNativeTmsJobTargetLocales"],
  },
  {
    id: "translate_with_agent",
    group: "work",
    name: editorMessages.translateWithAgent,
    description: editorMessages.translateWithAgentDescription,
    icon: <UnicornIcon className="size-4" />,
    tone: "builtIn",
    isAdded: (form) => form.assignTranslateWithAgentEnabled,
    add: (form) => ({
      ...form,
      createNativeTmsJobEnabled: true,
      createNativeTmsJobUseProjectTargetLocales: form.createNativeTmsJobEnabled
        ? form.createNativeTmsJobUseProjectTargetLocales
        : true,
      assignTranslateWithAgentEnabled: true,
      triggerMode: form.triggerMode === "manual" ? "source_upload" : form.triggerMode,
    }),
    remove: (form) => ({ ...form, assignTranslateWithAgentEnabled: false }),
    removeLabel: editorMessages.removeTranslateWithAgent,
    skillTool: "assign_translate_with_agent",
  },
  {
    id: "create_query",
    group: "work",
    name: editorMessages.createIssue,
    description: editorMessages.createIssueDescription,
    icon: <QueriesIcon className="size-4" />,
    tone: "builtIn",
    isAdded: (form) => form.createIssueEnabled,
    add: (form) => ({ ...form, createIssueEnabled: true }),
    remove: (form) => ({ ...form, createIssueEnabled: false }),
    removeLabel: editorMessages.removeCreateIssue,
    skillTool: "create_issue",
  },
  {
    id: "zernio",
    group: "work",
    name: editorMessages.zernio,
    description: editorMessages.zernioDescription,
    icon: logo("zernio-logo.svg"),
    tone: "external",
    isAdded: (form) => form.zernioEnabled,
    add: (form) => ({ ...form, zernioEnabled: true }),
    remove: (form) => ({ ...form, zernioEnabled: false, zernioConnectionId: "" }),
    removeLabel: editorMessages.removeZernioTool,
    isConnected: ({ zernioConnections }) => usableConnections(zernioConnections).length > 0,
    errorKeys: ["zernioConnectionId"],
  },
  {
    id: "github_comment",
    group: "tell",
    name: editorMessages.commentOnPullRequest,
    description: editorMessages.githubCommentConnectedDescription,
    icon: <ToolIcon icon={siGithub} />,
    tone: "external",
    isAdded: (form) => form.githubCommentEnabled,
    add: (form, context) => ({
      ...withGithubRepository(form, context),
      githubCommentEnabled: true,
    }),
    remove: (form) => ({ ...form, githubCommentEnabled: false }),
    removeLabel: editorMessages.removeGithubCommentNotifications,
    isConnected: ({ skillConnections }) => skillConnections.github,
    isBlocked: usesAnotherRepository,
    skillTool: "notify_github_comment",
    errorKeys: GITHUB_ERRORS,
  },
  {
    id: "slack",
    group: "tell",
    name: editorMessages.sendToSlack,
    description: editorMessages.slackConnectedDescription,
    icon: logo("slack-logo.svg"),
    tone: "external",
    isAdded: (form) => form.slackEnabled,
    add: (form) => ({ ...form, slackEnabled: true }),
    remove: (form) => ({ ...form, slackEnabled: false, slackChannelId: "" }),
    removeLabel: editorMessages.removeSlackNotifications,
    isConnected: ({ skillConnections }) => skillConnections.slack,
    skillTool: "notify_slack",
    errorKeys: ["slackChannelId"],
  },
  {
    id: "email",
    group: "tell",
    name: editorMessages.sendEmail,
    description: editorMessages.emailConnectedDescription,
    icon: <EnvelopeIcon className="size-4" />,
    tone: "builtIn",
    isAdded: (form) => form.emailEnabled,
    add: (form) => ({ ...form, emailEnabled: true }),
    remove: (form) => ({ ...form, emailEnabled: false, emailRecipients: [], emailFrom: "" }),
    removeLabel: editorMessages.removeEmailNotifications,
    isConnected: ({ skillConnections }) => skillConnections.email,
    skillTool: "notify_email",
    errorKeys: ["emailRecipients", "emailFrom"],
  },
];

/** The MCP servers that are on. */
export function usableMcpServers({ mcpServerConnections }: AutomationConnections) {
  return mcpServerConnections.filter((connection) => connection.enabled);
}

/** The connections that are on and work. */
export function usableConnections<T extends { enabled: boolean; validationStatus: string }>(
  connections: readonly T[],
): T[] {
  return connections.filter(
    (connection) => connection.enabled && connection.validationStatus === "valid",
  );
}

/** Whether the workspace has what a tool runs on. Nothing while that isn't known. */
export function isToolConnected(
  { id, isConnected }: AutomationToolDefinition,
  connections: AutomationConnections,
): boolean | undefined {
  if (!isConnected) return true;
  return connections.unknownTools?.includes(id) ? undefined : isConnected(connections);
}

/** Whether a tool waits for a connection: its service isn't connected, or none is chosen. */
export function needsConnection(
  tool: AutomationToolDefinition,
  form: Form,
  connections: AutomationConnections,
): boolean {
  if (isToolConnected(tool, connections) === false) return true;
  switch (tool.id) {
    case "email":
      return connections.skillConnections.email === true && !connections.emailProviderConnected;
    case "contentful":
      return !form.contentfulConnectionId;
    case "webflow":
      return !form.webflowConnectionId;
    case "storyblok":
      return !form.storyblokConnectionId;
    case "zendesk":
      return !form.zendeskConnectionId;
    case "mcp":
      return !form.mcpConnectionId;
    case "semrush":
      return !form.semrushConnectionId;
    case "zernio":
      return !form.zernioConnectionId;
    default:
      return false;
  }
}
