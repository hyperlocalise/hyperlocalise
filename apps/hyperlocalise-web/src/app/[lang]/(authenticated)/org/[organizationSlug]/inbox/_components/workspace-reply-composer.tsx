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
import { useQuery } from "@tanstack/react-query";
import { memo, useMemo } from "react";

import { apiClient } from "@/lib/api-client-instance";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { PromptInputProvider } from "@/packages/ai/chatting-with-ai/prompt-input";
import { chatRepositorySelectionKey } from "@/packages/inbox/following-conversations/chat-repository";
import {
  buildChatProjectOptions,
  resolveChatProjectSelection,
} from "@/packages/inbox/following-conversations/project-selector-model";
import {
  ReplyComposer,
  type ReplyComposerProps,
} from "@/packages/inbox/following-conversations/reply-composer";

import { useTmsLiveProjects } from "../../_hooks/use-tms-live-projects";
import { createInboxApi, type InboxApi } from "./inbox-api";

type WorkspaceReplyComposerProps = Omit<
  ReplyComposerProps,
  | "repositories"
  | "repositoriesIsError"
  | "repositoriesIsLoading"
  | "projects"
  | "projectsIsError"
  | "projectsIsLoading"
  | "projectRepositoryKeys"
> & {
  organizationSlug: string;
  inboxApi?: InboxApi;
};

/** The message box with the workspace's projects and repositories to choose from. */
export const WorkspaceReplyComposer = memo(function WorkspaceReplyComposer({
  organizationSlug,
  inboxApi: injectedInboxApi,
  draft,
  draftProjectId,
  draftRepositoryKey,
  onDraftProjectChange,
  onDraftRepositoryChange,
  ...viewProps
}: WorkspaceReplyComposerProps) {
  const { client: goSvcClient, loading: accessTokenLoading } = useGoSvcClient();
  const inboxApi = useMemo(
    () =>
      injectedInboxApi ?? createInboxApi(apiClient, goSvcClient.conversation, goSvcClient.devTools),
    [goSvcClient, injectedInboxApi],
  );
  const repositoriesQuery = useQuery({
    queryKey: ["chat-repositories", organizationSlug],
    // Without the token Bitbucket would be left out, and the shorter list cached.
    enabled: !accessTokenLoading,
    queryFn: () => inboxApi.listChatRepositories(organizationSlug),
  });
  const nativeProjectsQuery = useQuery({
    queryKey: ["chat-composer-projects", organizationSlug, "native"],
    queryFn: async () => {
      try {
        const body = await goSvcClient.project.list(organizationSlug);
        return body.projects;
      } catch (error) {
        throw new Error(goSvcErrorMessage(error, "Couldn't load projects"), { cause: error });
      }
    },
  });
  const tmsProjectsQuery = useTmsLiveProjects(organizationSlug);
  const projects = buildChatProjectOptions({
    nativeProjects: nativeProjectsQuery.data ?? [],
    tmsProjects: tmsProjectsQuery.data ?? [],
  });
  const projectsIsLoading = nativeProjectsQuery.isLoading || tmsProjectsQuery.isLoading;
  const projectsIsError = nativeProjectsQuery.isError;
  const composerProjectId = resolveChatProjectSelection({
    projects,
    selectedProjectId: draftProjectId ?? "",
    lockedProjectId: viewProps.lockedProjectId ?? null,
    initialProjectId: viewProps.initialProjectId ?? null,
  });
  const projectRepositoriesQuery = useQuery({
    queryKey: ["project-repositories", organizationSlug, composerProjectId, "chat-keys"],
    enabled: Boolean(composerProjectId),
    queryFn: async () => {
      const response = await apiClient.api.orgs[":organizationSlug"].projects[
        ":projectId"
      ].repositories.$get({
        param: { organizationSlug, projectId: composerProjectId },
      });
      if (response.status !== 200) {
        return [];
      }
      const body = await response.json();
      return body.projectRepositories.source === "project"
        ? body.projectRepositories.repositories.map((repository) =>
            chatRepositorySelectionKey(repository.provider, repository.fullName),
          )
        : [];
    },
  });

  return (
    <PromptInputProvider initialInput={draft ?? ""}>
      <ReplyComposer
        {...viewProps}
        draft={draft}
        draftProjectId={draftProjectId}
        draftRepositoryKey={draftRepositoryKey}
        onDraftProjectChange={onDraftProjectChange}
        onDraftRepositoryChange={onDraftRepositoryChange}
        projectRepositoryKeys={projectRepositoriesQuery.data ?? []}
        projects={projects}
        projectsIsError={projectsIsError}
        projectsIsLoading={projectsIsLoading}
        repositories={repositoriesQuery.data ?? []}
        repositoriesIsError={repositoriesQuery.isError}
        repositoriesIsLoading={repositoriesQuery.isLoading}
      />
    </PromptInputProvider>
  );
});
