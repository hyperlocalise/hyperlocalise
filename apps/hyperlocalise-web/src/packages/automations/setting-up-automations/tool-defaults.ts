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
import type { WorkspaceAutomationFormState } from "@/lib/agents/workspace-automation-view-model";
import type { GithubRepositoryOption } from "@/packages/automations/choosing-triggers/github-repository";

import type {
  BitbucketRepositoryOption,
  GitlabProjectOption,
  ProjectOption,
} from "./automation-connections";

export function resolveDefaultGithubRepositoryId(
  form: WorkspaceAutomationFormState,
  repositories: GithubRepositoryOption[],
) {
  if (
    form.githubInstallationRepositoryId &&
    repositories.some((repository) => repository.id === form.githubInstallationRepositoryId)
  ) {
    return form.githubInstallationRepositoryId;
  }

  return repositories.find((repository) => repository.enabled && !repository.archived)?.id ?? "";
}

export function resolveDefaultGitlabProject(
  form: WorkspaceAutomationFormState,
  projects: GitlabProjectOption[],
): GitlabProjectOption | null {
  const current = projects.find(
    (project) => project.pathWithNamespace === form.gitlabPathWithNamespace,
  );
  if (current) {
    return current;
  }
  return projects.find((project) => !project.archived) ?? null;
}

export function withGitlabRepository(
  form: WorkspaceAutomationFormState,
  project: { pathWithNamespace: string },
): WorkspaceAutomationFormState {
  return {
    ...form,
    gitlabEnabled: true,
    gitlabPathWithNamespace: project.pathWithNamespace,
    repositoryTargetKind: "gitlab",
    githubEnabled: false,
    githubCommentEnabled: false,
    githubInstallationRepositoryId: "",
    bitbucketEnabled: false,
    bitbucketRepositoryFullName: "",
  };
}

export function resolveDefaultBitbucketRepository(
  form: WorkspaceAutomationFormState,
  repositories: BitbucketRepositoryOption[],
): BitbucketRepositoryOption | null {
  const current = repositories.find(
    (repository) => repository.fullName === form.bitbucketRepositoryFullName,
  );
  return current ?? repositories[0] ?? null;
}

export function withBitbucketRepository(
  form: WorkspaceAutomationFormState,
  repository: { fullName: string },
): WorkspaceAutomationFormState {
  return {
    ...form,
    bitbucketEnabled: true,
    bitbucketRepositoryFullName: repository.fullName,
    repositoryTargetKind: "bitbucket",
    githubEnabled: false,
    githubCommentEnabled: false,
    githubInstallationRepositoryId: "",
    gitlabEnabled: false,
    gitlabPathWithNamespace: "",
  };
}

export function defaultCrowdinProjectId(
  form: WorkspaceAutomationFormState,
  crowdinProjects: ProjectOption[],
) {
  if (crowdinProjects.some((project) => project.id === form.projectId)) {
    return form.projectId;
  }
  if (crowdinProjects.some((project) => project.id === form.crowdinProjectId)) {
    return form.crowdinProjectId;
  }
  return crowdinProjects[0]?.id ?? "";
}
