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
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { type IntlShape, useIntl } from "react-intl";

import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { apiClient } from "@/lib/api-client-instance";
import { initialSyncDraft, type SyncDraft } from "@/packages/projects/syncing-content/content-sync";
import { contentSyncRequestError } from "@/packages/projects/syncing-content/content-sync-errors";
import { ContentSyncPanel } from "@/packages/projects/syncing-content/content-sync-panel";
import { projectContentSyncPanelMessages as messages } from "@/packages/projects/syncing-content/content-sync-panel.messages";

const RUNNING_POLL_MS = 5000;
// Picks up runs the schedule starts while the page is open.
const SCHEDULED_POLL_MS = 60_000;

async function readApiError(response: Response, fallback: string, intl: IntlShape) {
  const body: unknown = await response.json().catch(() => null);
  if (body && typeof body === "object" && "error" in body && typeof body.error === "string") {
    return contentSyncRequestError(body.error, intl) ?? fallback;
  }
  return fallback;
}

function contentSyncRoute() {
  return apiClient.api.orgs[":organizationSlug"].projects[":projectId"]["content-sync"];
}

function projectContentSyncQueryKey(organizationSlug: string, projectId: string) {
  return ["project-content-sync", organizationSlug, projectId];
}

/** Loads, saves and runs the content sync of a project of the workspace. */
export function ProjectContentSyncPanel({
  organizationSlug,
  projectId,
  canManage,
  active = true,
  onDirtyChange,
}: {
  organizationSlug: string;
  projectId: string;
  canManage: boolean;
  /** Whether the section is on screen; a hidden panel keeps its edits but stops polling. */
  active?: boolean;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const queryKey = projectContentSyncQueryKey(organizationSlug, projectId);
  const param = { organizationSlug, projectId };
  const [draft, setDraft] = useState<SyncDraft | null>(null);

  const syncQuery = useQuery({
    queryKey,
    queryFn: async () => {
      const response = await contentSyncRoute().$get({ param });
      if (!response.ok) {
        throw new Error(intl.formatMessage(messages.loadError));
      }
      return (await response.json()).contentSync;
    },
    refetchInterval: (query) => {
      if (!active) {
        return false;
      }
      const data = query.state.data;
      if (data?.runs[0]?.status === "running") {
        return RUNNING_POLL_MS;
      }
      return data?.sync && data.sync.schedule !== "manual" ? SCHEDULED_POLL_MS : false;
    },
    refetchOnWindowFocus: active,
  });

  // The repositories are asked for once the section has been shown: every project Settings
  // visit mounts this panel hidden, and listing GitLab projects costs the customer's server.
  const [shown, setShown] = useState(active);
  if (active && !shown) {
    setShown(true);
  }
  // The GitLab projects listed are the chosen connection's; empty asks for the saved sync's,
  // else the default's. Bitbucket has one connection for the whole workspace.
  const chosenGitLabConnectionId =
    (draft ?? initialSyncDraft(syncQuery.data?.sync ?? null)).gitlabConnectionId || null;
  const connectionsQuery = useQuery({
    queryKey: [...queryKey, "connections", chosenGitLabConnectionId],
    enabled: canManage && shown,
    queryFn: async () => {
      const response = await contentSyncRoute().connections.$get({
        param,
        query: chosenGitLabConnectionId ? { gitlabConnectionId: chosenGitLabConnectionId } : {},
      });
      if (!response.ok) {
        throw new Error(intl.formatMessage(messages.loadConnectionsError));
      }
      return await response.json();
    },
    // Picks up a repository enabled in Integrations in another tab.
    refetchOnWindowFocus: active,
    // While another connection's projects load, the previous answer keeps the pickers in place.
    placeholderData: keepPreviousData,
  });

  const refetchSync = syncQuery.refetch;
  const refetchConnections = connectionsQuery.refetch;
  const wasActive = useRef(active);
  // Opening the section shows current runs and repositories, not what was loaded while it was hidden.
  useEffect(() => {
    const opened = active && !wasActive.current;
    wasActive.current = active;
    if (!opened) {
      return;
    }
    void refetchSync();
    if (canManage) {
      void refetchConnections();
    }
  }, [active, canManage, refetchConnections, refetchSync]);

  return (
    <ContentSyncPanel
      contentSync={syncQuery.data}
      isLoading={syncQuery.isLoading}
      loadError={syncQuery.error?.message ?? null}
      connections={{
        data: connectionsQuery.data,
        isLoaded: connectionsQuery.isSuccess,
        isPrevious: connectionsQuery.isPlaceholderData,
        isError: connectionsQuery.isError,
      }}
      draft={draft}
      canManage={canManage}
      renderIntegrationsLink={(props) => (
        <OrgNavLink href={`/org/${organizationSlug}/integrations`} {...props} />
      )}
      onDraftChange={setDraft}
      onDirtyChange={onDirtyChange}
      onRetry={() => void syncQuery.refetch()}
      // The repositories haven't changed, so the GitLab project list isn't asked for again.
      onReload={() => queryClient.invalidateQueries({ queryKey, exact: true })}
      onSave={async (draft) => {
        const response = await contentSyncRoute().$put({
          param,
          json: {
            schedule: draft.schedule,
            syncConfig: {
              provider: draft.provider,
              connectionId: draft.connectionId,
              resourceKey: draft.resourceKey,
              providerFolder: draft.providerFolder.trim(),
              projectFolder: draft.projectFolder.trim(),
              ...(draft.branch.trim() ? { branch: draft.branch.trim() } : {}),
              pathTemplate: draft.pathTemplate.trim(),
              ...(draft.importExistingTranslations
                ? {
                    importExistingTranslations: true,
                    existingTranslationStatus: draft.approveExistingTranslations
                      ? "approved"
                      : "needs_review",
                  }
                : {}),
              ...(draft.provider === "bitbucket" && draft.syncOnPush ? { syncOnPush: true } : {}),
              ...(draft.provider === "gitlab" && draft.gitlabConnectionId
                ? { gitlabConnectionId: draft.gitlabConnectionId }
                : {}),
            },
          },
        });
        if (!response.ok) {
          throw new Error(
            await readApiError(response, intl.formatMessage(messages.saveError), intl),
          );
        }
        await queryClient.invalidateQueries({ queryKey });
      }}
      onSyncNow={async () => {
        const response = await contentSyncRoute().runs.$post({ param });
        if (!response.ok) {
          throw new Error(
            await readApiError(response, intl.formatMessage(messages.syncStartError), intl),
          );
        }
      }}
      onRemove={async () => {
        const response = await contentSyncRoute().$delete({ param });
        if (response.status === 409) {
          throw new Error(intl.formatMessage(messages.removeInProgress));
        }
        if (!response.ok && response.status !== 404) {
          throw new Error(
            await readApiError(response, intl.formatMessage(messages.removeError), intl),
          );
        }
      }}
    />
  );
}
