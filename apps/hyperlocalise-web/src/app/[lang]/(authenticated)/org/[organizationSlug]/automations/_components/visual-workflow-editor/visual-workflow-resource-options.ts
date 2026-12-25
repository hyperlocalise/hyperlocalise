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
import type { ProjectIcon } from "@/packages/projects/choosing-project-icons/project-icon";
import { useModelSettings } from "@/components/model-picker/use-model-settings";
import {
  ownKeyMachineTranslationChoice,
  type MachineTranslationChoice,
} from "@/lib/providers/shared/model-preferences";
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";

import { createApiClient } from "@/lib/api-client";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import type { ContentSyncProvider } from "@/lib/agents/content-sync/content-sync-types";
import type { LlmProvider } from "@/lib/database/types";
import { createVisualWorkflowsApi } from "../visual-workflows-api";
import {
  LANGUAGE_GROUPS_STALE_MS,
  languageGroupsQueryKey,
  listLanguageGroups,
} from "./work-what-sources";

const api = createApiClient();
const visualWorkflowsApi = createVisualWorkflowsApi();

export type VisualWorkflowProjectOption = {
  id: string;
  name: string;
  icon?: ProjectIcon | null;
  source?: "native" | "external_tms";
  sourceLocale?: string | null;
};

export type VisualWorkflowMemberOption = {
  userId?: string;
  workosUserId: string;
  label: string;
};

export type VisualWorkflowTeamOption = {
  id: string;
  label: string;
  isVendor?: boolean;
};

export type VisualWorkflowGithubRepositoryOption = {
  id: string;
  fullName: string;
  enabled: boolean;
  archived: boolean;
};

export type VisualWorkflowContentfulConnectionOption = {
  id: string;
  displayName: string;
  spaceId: string;
};

export type VisualWorkflowGitLabProjectOption = {
  id: number;
  pathWithNamespace: string;
};

export type VisualWorkflowBitbucketRepositoryOption = {
  uuid: string;
  fullName: string;
};

/** A model key the workspace has saved, which AI translate can pick a model from. */
export type VisualWorkflowModelKeyOption = {
  provider: LlmProvider;
  defaultModel: string;
};

export type VisualWorkflowResourceOption = {
  id: string;
  label: string;
  resourceKey: string;
};

/** The workspace's projects and active members, which the canvas and the settings panel share. */
function useVisualWorkflowPeopleAndProjects(organizationSlug?: string) {
  const enabled = Boolean(organizationSlug);
  const { client: goSvcClient, loading: accessTokenLoading } = useGoSvcClient();

  const projectsQuery = useQuery({
    queryKey: ["projects", organizationSlug],
    enabled: enabled && !accessTokenLoading,
    queryFn: async () => {
      const body = await goSvcClient.project.list(organizationSlug!);
      return (body.projects ?? []) as VisualWorkflowProjectOption[];
    },
  });

  const membersQuery = useQuery({
    queryKey: ["org-members", organizationSlug, "visual-workflow"],
    enabled: enabled && !accessTokenLoading,
    queryFn: async (): Promise<VisualWorkflowMemberOption[]> => {
      const body = await goSvcClient.member.list(organizationSlug!);
      return body.members
        .filter((member) => member.status === "active")
        .map((member) => ({
          userId: member.userId,
          workosUserId: member.workosUserId,
          label: member.displayName || member.email,
        }));
    },
  });

  return { projectsQuery, membersQuery };
}

/** Project, member and language group names by id, which a step's card shows in place of ids. */
export function useVisualWorkflowResourceNames(organizationSlug?: string) {
  const { projectsQuery, membersQuery } = useVisualWorkflowPeopleAndProjects(organizationSlug);
  // Shares its key with the What line and the language groups dialog, so a group made or
  // renamed there is named on the cards at once.
  const languageGroupsQuery = useQuery({
    queryKey: languageGroupsQueryKey(organizationSlug),
    queryFn: ({ signal }) => listLanguageGroups(organizationSlug!, signal),
    enabled: Boolean(organizationSlug),
    staleTime: LANGUAGE_GROUPS_STALE_MS,
  });
  const languageGroupNames = useMemo(
    () => new Map((languageGroupsQuery.data ?? []).map((group) => [group.id, group.name])),
    [languageGroupsQuery.data],
  );
  const projectNames = useMemo(
    () => new Map((projectsQuery.data ?? []).map((project) => [project.id, project.name])),
    [projectsQuery.data],
  );
  const memberNames = useMemo(
    () => new Map((membersQuery.data ?? []).map((member) => [member.workosUserId, member.label])),
    [membersQuery.data],
  );
  return { projectNames, memberNames, languageGroupNames };
}

export function useVisualWorkflowResourceOptions(organizationSlug?: string) {
  const enabled = Boolean(organizationSlug);
  const { client: goSvcClient, loading: accessTokenLoading } = useGoSvcClient();

  const { projectsQuery, membersQuery } = useVisualWorkflowPeopleAndProjects(organizationSlug);

  const teamsQuery = useQuery({
    queryKey: ["org-teams", organizationSlug, "visual-workflow"],
    enabled: enabled && !accessTokenLoading,
    queryFn: async (): Promise<VisualWorkflowTeamOption[]> => {
      const body = await goSvcClient.team.list(organizationSlug!);
      return body.teams.map((team) => ({
        id: team.id,
        label: team.name,
        isVendor: team.isVendor,
      }));
    },
  });

  // Shares its key with the AI engine page, so saving a key there shows here at once.
  const modelKeysQuery = useQuery({
    queryKey: ["provider-credential", organizationSlug],
    enabled,
    queryFn: async () => {
      const response = await api.api.orgs[":organizationSlug"]["provider-credential"].$get({
        param: { organizationSlug: organizationSlug! },
      });
      // A role that cannot see the workspace's keys still builds workflows; the picker then
      // offers the default only and never claims a key is missing.
      if (response.status === 403) {
        return null;
      }
      if (!response.ok) {
        throw new Error("Couldn't fetch provider credential");
      }
      return (await response.json()) as {
        providerCredentials: VisualWorkflowModelKeyOption[];
        providerCredential: VisualWorkflowModelKeyOption | null;
      };
    },
  });

  // What the workspace translates with by default, and the machine translation engines it may choose.
  const modelSettingsQuery = useModelSettings(organizationSlug ?? "", enabled);

  const githubQuery = useQuery({
    queryKey: ["github-installation", organizationSlug],
    enabled,
    queryFn: async () => {
      const response = await api.api.orgs[":organizationSlug"]["github-installation"].$get({
        param: { organizationSlug: organizationSlug! },
      });
      if (!response.ok) {
        throw new Error("Couldn't load GitHub installation");
      }
      return (await response.json()).installation as { githubInstallationId: string } | null;
    },
  });

  const repositoriesQuery = useQuery({
    queryKey: ["github-installation-repositories", organizationSlug],
    enabled: enabled && Boolean(githubQuery.data),
    queryFn: async () => {
      const response = await api.api.orgs[":organizationSlug"][
        "github-installation"
      ].repositories.$get({
        param: { organizationSlug: organizationSlug! },
        query: {},
      });
      if (!response.ok) {
        return [] as VisualWorkflowGithubRepositoryOption[];
      }
      return ((await response.json()).repositories ?? []) as VisualWorkflowGithubRepositoryOption[];
    },
  });

  const contentfulQuery = useQuery({
    queryKey: ["contentful-connections", organizationSlug],
    enabled,
    queryFn: async () => {
      const response = await api.api.orgs[":organizationSlug"]["contentful-connections"].$get({
        param: { organizationSlug: organizationSlug! },
      });
      if (!response.ok) {
        return [] as VisualWorkflowContentfulConnectionOption[];
      }
      return ((await response.json()).contentfulConnections ??
        []) as VisualWorkflowContentfulConnectionOption[];
    },
  });

  // Runs use the workspace's own GitLab server, never a member's GitLab.com sign-in, so the
  // picker only lists projects that server has.
  const gitlabConnectionQuery = useQuery({
    queryKey: ["gitlab-connection", organizationSlug],
    enabled,
    queryFn: async () => {
      const response = await api.api.orgs[":organizationSlug"].gitlab.connection.$get({
        param: { organizationSlug: organizationSlug! },
      });
      if (!response.ok) {
        return null;
      }
      return (await response.json()).gitlabConnection as { serverUrl: string } | null;
    },
  });

  const gitlabServerUrl = gitlabConnectionQuery.data?.serverUrl ?? null;
  const gitlabQuery = useQuery({
    queryKey: ["gitlab-projects", organizationSlug, "visual-workflow", gitlabServerUrl],
    enabled: enabled && gitlabServerUrl !== null,
    queryFn: async () => {
      const response = await api.api.orgs[":organizationSlug"].gitlab.projects.$get({
        param: { organizationSlug: organizationSlug! },
      });
      if (!response.ok) {
        return [] as VisualWorkflowGitLabProjectOption[];
      }
      return ((await response.json()).projects ?? []) as VisualWorkflowGitLabProjectOption[];
    },
  });

  // Runs use the workspace's one shared Bitbucket connection.
  const bitbucketQuery = useQuery({
    queryKey: ["bitbucket", organizationSlug, "repositories"],
    enabled: enabled && !accessTokenLoading,
    queryFn: async () => {
      try {
        return await goSvcClient.devTools.listBitbucketRepositories(organizationSlug!);
      } catch {
        return { connected: true, repositories: [] };
      }
    },
  });

  const workflowsQuery = useQuery({
    queryKey: ["visual-workflows", organizationSlug, "call-options"],
    enabled,
    queryFn: () => visualWorkflowsApi.listVisualWorkflows(organizationSlug!),
  });

  const githubConnected = Boolean(githubQuery.data);
  const repositories = (repositoriesQuery.data ?? []).filter(
    (repository) => repository.enabled && !repository.archived,
  );
  const contentfulConnections = contentfulQuery.data ?? [];
  // A cached list from a removed server would otherwise linger.
  const gitlabProjects = gitlabServerUrl !== null ? (gitlabQuery.data ?? []) : [];
  const projects = projectsQuery.data ?? [];
  const bitbucketRepositories = bitbucketQuery.data?.repositories ?? [];

  return {
    projects,
    projectsLoading: projectsQuery.isLoading,
    members: membersQuery.data ?? [],
    // A vendor team cannot approve: its people have no inbox, and the run would wait until the
    // deadline (`human-approval-requests.ts`). This list is the Human Approval picker.
    teams: (teamsQuery.data ?? []).filter((team) => !team.isVendor),
    /** Every team, vendor teams included: who can claim an Assign task step's task. */
    taskTeams: teamsQuery.data ?? [],
    modelKeys: modelKeysQuery.data?.providerCredentials ?? [],
    /** The key runs use when a step names no model; null with no key or while loading. */
    defaultModelKey: modelKeysQuery.data?.providerCredential ?? null,
    /** Machine translation engines a translate step can name; empty while none is offered. */
    machineTranslationEngines: [
      ...(modelSettingsQuery.data?.machineTranslationEngines ?? []).map((engine) => ({
        ...engine,
        source: "managed" as const,
      })),
      ...(modelSettingsQuery.data?.engineConnections ?? []).map((connection) =>
        ownKeyMachineTranslationChoice(connection.provider),
      ),
    ] satisfies MachineTranslationChoice[],
    /** Whether the engines above are the workspace's real list. */
    machineTranslationEnginesKnown: modelSettingsQuery.isSuccess,
    /** What a step without a model runs with; null while loading or unknown to this person. */
    defaultTranslationChoice: modelSettingsQuery.data?.preferences.translation ?? null,
    modelKeysLoading: modelKeysQuery.isLoading,
    /** Whether the keys above are the workspace's real list, not unknown to this person. */
    modelKeysKnown: modelKeysQuery.isSuccess && modelKeysQuery.data !== null,
    repositories,
    /** GitLab projects on the workspace's connected server, for repository pickers. */
    gitlabProjects,
    /** Bitbucket repositories on the workspace's connection, for repository pickers. */
    bitbucketRepositories,
    contentfulConnections,
    workflows: (workflowsQuery.data ?? []).filter(
      (workflow) => workflow.publishedVersion !== null && workflow.publishedDefinition !== null,
    ),
    githubConnected,
    gitlabConnected: gitlabServerUrl !== null,
    // Unknown while loading, so the hint only shows once the answer is no.
    bitbucketConnected: bitbucketQuery.data?.connected ?? true,
    resourceOptionsFor(provider: ContentSyncProvider): VisualWorkflowResourceOption[] {
      if (provider === "github") {
        return repositories.map((repository) => ({
          id: repository.id,
          label: repository.fullName,
          resourceKey: repository.fullName,
        }));
      }
      if (provider === "contentful") {
        return contentfulConnections.map((connection) => ({
          id: connection.id,
          label: connection.displayName || connection.spaceId,
          resourceKey: connection.spaceId,
        }));
      }
      if (provider === "bitbucket") {
        // The uuid proves at run time that the path still names the chosen repository.
        return bitbucketRepositories.map((repository) => ({
          id: repository.uuid,
          label: repository.fullName,
          resourceKey: repository.fullName,
        }));
      }
      if (provider === "gitlab") {
        // The id proves at run time that the path still names the chosen project.
        return gitlabProjects.map((project) => ({
          id: String(project.id),
          label: project.pathWithNamespace,
          resourceKey: project.pathWithNamespace,
        }));
      }
      return [];
    },
  };
}
