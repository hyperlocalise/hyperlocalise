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
import type { WorkspaceAutomationSkillConnections } from "@/lib/agents/workspace-automation-skills";
import type { ContentfulConnectionOption } from "@/packages/automations/choosing-triggers/contentful-content-types";
import type { AutomationToolId } from "./automation-tool";
import type { GithubRepositoryOption } from "@/packages/automations/choosing-triggers/github-repository";

export type ProjectOption = {
  id: string;
  name: string;
  source?: string;
  externalProviderKind?: string | null;
  sourceLocale: string | null;
  targetLocales: string[];
};
export type GitlabProjectOption = {
  id: number;
  name: string;
  pathWithNamespace: string;
  defaultBranch: string | null;
  httpUrlToRepo: string;
  archived: boolean;
};
export type BitbucketRepositoryOption = {
  uuid: string;
  fullName: string;
  mainBranch: string | null;
};
export type McpServerConnectionOption = {
  id: string;
  displayName: string;
  serverUrl: string;
  enabled: boolean;
  allowedTools: string[];
};
export type SemrushConnectionOption = {
  id: string;
  displayName: string;
  enabled: boolean;
  validationStatus: string;
};
export type ZernioConnectionOption = {
  id: string;
  displayName: string;
  enabled: boolean;
  validationStatus: string;
};
/** A site or help center the workspace has connected. */
export type ContentConnectionOption = { id: string };

/** What a workspace has connected, and what is in there to choose from, as the app loads it. */
export type AutomationConnections = {
  projects: ProjectOption[];
  projectsLoading: boolean;
  projectsFailed: boolean;
  repositories: GithubRepositoryOption[];
  gitlabProjects: GitlabProjectOption[];
  gitlabProjectsFailed: boolean;
  bitbucketRepositories: BitbucketRepositoryOption[];
  bitbucketRepositoriesFailed: boolean;
  crowdinLiveProjects: ProjectOption[];
  contentfulConnections: ContentfulConnectionOption[];
  webflowConnections: ContentConnectionOption[];
  storyblokConnections: ContentConnectionOption[];
  zendeskConnections: ContentConnectionOption[];
  mcpServerConnections: McpServerConnectionOption[];
  semrushConnections: SemrushConnectionOption[];
  zernioConnections: ZernioConnectionOption[];
  githubConnected: boolean;
  gitlabConnected: boolean;
  bitbucketConnected: boolean;
  crowdinConnected: boolean;
  slackConnected: boolean;
  /** Whether any email service is connected. */
  emailConnected: boolean;
  /** Whether the email service the form names is connected. */
  emailProviderConnected: boolean;
  ahrefsConnected: boolean;
  intercomConnected: boolean;
  googleDriveConnected: boolean;
  sanityConnected: boolean;
  webflowConnected: boolean;
  storyblokConnected: boolean;
  zendeskConnected: boolean;
  notionConnected: boolean;
  brazeConnected: boolean;
  customerIoConnected: boolean;
  iterableConnected: boolean;
  loopsConnected: boolean;
  hubspotConnected: boolean;
  mailchimpConnected: boolean;
  /** Left out while a status is loading or failed to load, so only a known gap greys a skill out. */
  skillConnections: WorkspaceAutomationSkillConnections;
  /** Other tools whose status is loading or failed to load, so they don't claim to be missing. */
  unknownTools?: readonly AutomationToolId[];
  /** Tools the workspace can't connect at all. They are only shown where one is in use already. */
  hiddenTools?: readonly AutomationToolId[];
};
