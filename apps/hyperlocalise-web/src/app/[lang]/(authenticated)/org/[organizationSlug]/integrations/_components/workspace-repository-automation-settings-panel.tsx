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
"use client";

import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useIntl } from "react-intl";

import { createApiClient } from "@/lib/api-client";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { formStateToAutomationSettingsPayload } from "@/packages/integrations/automating-repositories/github-repository-automation-view-model";
import {
  RepositoryAutomationRefused,
  RepositoryAutomationSettingsPanel,
} from "@/packages/integrations/automating-repositories/repository-automation-settings-panel";
import { repositoryAutomationSettingsPanelMessages as messages } from "@/packages/integrations/automating-repositories/repository-automation-settings-panel.messages";

import { readApiFailure } from "./read-api-failure";

const settingsApi =
  createApiClient().api.orgs[":organizationSlug"]["github-installation"].repositories[
    ":githubRepositoryId"
  ]["automation-settings"];

/** Only for people who may manage integrations. */
export function WorkspaceRepositoryAutomationSettingsPanel({
  organizationSlug,
  githubRepositoryId,
  repositoryFullName,
  repositoryEnabled,
  repositoryArchived,
  showFullPageLink = false,
  onSaved,
}: {
  organizationSlug: string;
  githubRepositoryId: string;
  repositoryFullName: string;
  repositoryEnabled: boolean;
  repositoryArchived: boolean;
  showFullPageLink?: boolean;
  /** After the settings are saved or reset. */
  onSaved?: () => void;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const { client } = useGoSvcClient();
  const param = { organizationSlug, githubRepositoryId };
  const queryKey = ["github-repository-automation-settings", organizationSlug, githubRepositoryId];

  const automationQuery = useQuery({
    queryKey,
    enabled: repositoryEnabled && !repositoryArchived,
    queryFn: async () => {
      const response = await settingsApi.$get({ param });
      if (!response.ok) {
        const { error } = await readApiFailure(response);
        throw new Error(error || intl.formatMessage(messages.loadSettingsFailed));
      }
      return (await response.json()).githubRepositoryAutomationSettings;
    },
  });
  const projectsQuery = useQuery({
    queryKey: ["org-projects", organizationSlug],
    queryFn: async () => {
      try {
        const { projects } = await client.project.list(organizationSlug);
        return projects.map(({ id, name }) => ({ id, name }));
      } catch (error) {
        throw new Error(goSvcErrorMessage(error, intl.formatMessage(messages.loadProjectsFailed)), {
          cause: error,
        });
      }
    },
  });

  return (
    <RepositoryAutomationSettingsPanel
      repositoryFullName={repositoryFullName}
      repositoryEnabled={repositoryEnabled}
      repositoryArchived={repositoryArchived}
      automation={automationQuery.data ?? null}
      loadError={automationQuery.error}
      onRetry={() => void automationQuery.refetch()}
      projects={projectsQuery.data ?? []}
      isLoadingProjects={projectsQuery.isLoading}
      renderFullPageLink={
        showFullPageLink
          ? (link) => (
              <OrgNavLink
                href={`/org/${organizationSlug}/integrations/github/repositories/${githubRepositoryId}/automation`}
                {...link}
              />
            )
          : undefined
      }
      onSave={async (form) => {
        const response = await settingsApi.$put({
          param,
          json: { settings: formStateToAutomationSettingsPayload(form) },
        });
        if (!response.ok) {
          const { error = "save_failed", message } = await readApiFailure(response);
          throw new RepositoryAutomationRefused(error, message);
        }
        const saved = (await response.json()).githubRepositoryAutomationSettings;
        queryClient.setQueryData(queryKey, saved);
        onSaved?.();
        return saved;
      }}
      onReset={async () => {
        const response = await settingsApi.$delete({ param });
        if (!response.ok) {
          const { error } = await readApiFailure(response);
          throw new Error(error || intl.formatMessage(messages.resetFailed));
        }
        const saved = (await response.json()).githubRepositoryAutomationSettings;
        queryClient.setQueryData(queryKey, saved);
        onSaved?.();
        return saved;
      }}
    />
  );
}
