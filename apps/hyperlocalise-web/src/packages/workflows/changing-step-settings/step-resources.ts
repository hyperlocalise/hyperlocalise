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
import type { llmProviderContentEditoralog } from "@/lib/providers/shared/catalog";
import type { ContentSyncProvider } from "@/lib/agents/content-sync/content-sync-types";
import type {
  MachineTranslationChoice,
  ModelChoice,
} from "@/lib/providers/shared/model-preferences";
import type { VisualWorkflowV3Definition } from "@/lib/visual-workflows/schema/types";
import type { ProjectIcon } from "@/packages/projects/choosing-project-icons/project-icon";

export type StepProjectOption = {
  id: string;
  name: string;
  icon?: ProjectIcon | null;
  source?: "native" | "external_tms";
  sourceLocale?: string | null;
};

export type StepMemberOption = {
  userId?: string;
  workosUserId: string;
  label: string;
};

export type StepTeamOption = {
  id: string;
  label: string;
  isVendor?: boolean;
};

export type StepGithubRepositoryOption = {
  id: string;
  fullName: string;
  enabled: boolean;
  archived: boolean;
};

export type StepContentfulConnectionOption = {
  id: string;
  displayName: string;
  spaceId: string;
};

export type StepGitLabProjectOption = {
  id: number;
  pathWithNamespace: string;
};

export type StepBitbucketRepositoryOption = {
  uuid: string;
  fullName: string;
};

/** A model key the workspace has saved, which AI translate can pick a model from. */
export type StepModelKeyOption = {
  provider: keyof typeof llmProviderContentEditoralog;
  defaultModel: string;
};

export type StepResourceOption = {
  id: string;
  label: string;
  resourceKey: string;
};

/** A workflow that another one can call. */
export type StepCallableWorkflow = {
  id: string;
  name: string;
  publishedVersion: number | null;
  publishedDefinition: VisualWorkflowV3Definition | null;
};

/** What the workspace has that a step's settings can name, as the app loads it. */
export type StepResources = {
  projects: StepProjectOption[];
  projectsLoading: boolean;
  members: StepMemberOption[];
  /** The teams that can approve, which vendor teams cannot. */
  teams: StepTeamOption[];
  /** Every team, vendor teams included: who can claim an Assign task step's task. */
  taskTeams: StepTeamOption[];
  modelKeys: StepModelKeyOption[];
  /** The key runs use when a step names no model; null with no key or while loading. */
  defaultModelKey: StepModelKeyOption | null;
  /** Machine translation engines a translate step can name; empty while none is offered. */
  machineTranslationEngines: MachineTranslationChoice[];
  /** Whether the engines above are the workspace's real list. */
  machineTranslationEnginesKnown: boolean;
  /** What a step without a model runs with; null while loading or unknown to this person. */
  defaultTranslationChoice: ModelChoice | null;
  /** Whether the keys above are the workspace's real list, not unknown to this person. */
  modelKeysKnown: boolean;
  modelKeysLoading: boolean;
  repositories: StepGithubRepositoryOption[];
  gitlabProjects: StepGitLabProjectOption[];
  bitbucketRepositories: StepBitbucketRepositoryOption[];
  workflows: StepCallableWorkflow[];
  githubConnected: boolean;
  gitlabConnected: boolean;
  bitbucketConnected: boolean;
  /** What a content sync step can sync with, for each service. */
  resourceOptionsFor: (provider: ContentSyncProvider) => StepResourceOption[];
};
