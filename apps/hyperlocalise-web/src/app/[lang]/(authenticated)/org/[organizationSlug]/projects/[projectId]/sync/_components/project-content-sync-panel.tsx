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
import { useState } from "react";
import { type IntlShape, useIntl } from "react-intl";

import { useUnsavedChangesLeaveGuard } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/_components/unsaved-changes-leave-guard";
import { buildProjectPath } from "@/components/app-shell/navigation-config";
import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { Box } from "@/components/ui/layout/box";
import { PageHeader } from "@/components/ui/page-header";
import { PageShell } from "@/components/ui/page-shell";
import { apiClient } from "@/lib/api-client-instance";
import {
  initialSyncDraft,
  type ContentSync,
  type SyncDraft,
} from "@/packages/projects/syncing-content/content-sync";
import { contentSyncRequestError } from "@/packages/projects/syncing-content/content-sync-errors";
import { ContentSyncPanel } from "@/packages/projects/syncing-content/content-sync-panel";
import { projectContentSyncPanelMessages as messages } from "@/packages/projects/syncing-content/content-sync-panel.messages";

const RUNNING_POLL_MS = 5000;
// Picks up runs that a schedule or a push starts while the page is open.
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

const NEW_SYNC: ContentSync = { sync: null, runs: [] };

/** The page of one repository sync of a project: loads, saves, runs and removes it. */
export function ProjectContentSyncPanel({
  organizationSlug,
  projectId,
  syncId,
  canManage,
}: {
  organizationSlug: string;
  projectId: string;
  /** Null sets up a new sync. */
  syncId: string | null;
  canManage: boolean;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const queryKey = ["project-content-sync", organizationSlug, projectId, syncId];
  const param = { organizationSlug, projectId };
  const savedQuery = syncId ? { syncId } : {};
  const syncPath = buildProjectPath(organizationSlug, projectId, "sync");
  const [draft, setDraft] = useState<SyncDraft | null>(null);
  const [dirty, setDirty] = useState(false);
  const { leaveGuardDialog, leaveTo } = useUnsavedChangesLeaveGuard(dirty);

  const syncQuery = useQuery({
    queryKey,
    enabled: syncId !== null,
    queryFn: async () => {
      const response = await contentSyncRoute().$get({ param, query: savedQuery });
      if (!response.ok) {
        throw new Error(
          intl.formatMessage(
            response.status === 404 ? messages.errorSyncRemoved : messages.loadError,
          ),
        );
      }
      return (await response.json()).contentSync;
    },
    refetchInterval: (query) => {
      const data = query.state.data;
      if (data?.runs[0]?.status === "running") {
        return RUNNING_POLL_MS;
      }
      const startsByItself =
        data?.sync && (data.sync.schedule !== "manual" || data.sync.syncConfig?.syncOnPush);
      return startsByItself ? SCHEDULED_POLL_MS : false;
    },
    refetchOnWindowFocus: true,
  });
  const contentSync = syncId ? syncQuery.data : NEW_SYNC;

  // The GitLab projects listed are the chosen connection's; empty asks for the saved sync's,
  // else the default's. Bitbucket has one connection for the whole workspace.
  const chosenGitLabConnectionId =
    (draft ?? initialSyncDraft(contentSync?.sync ?? null)).gitlabConnectionId || null;
  const connectionsQuery = useQuery({
    queryKey: [...queryKey, "connections", chosenGitLabConnectionId],
    enabled: canManage,
    queryFn: async () => {
      const response = await contentSyncRoute().connections.$get({
        param,
        query: {
          ...savedQuery,
          ...(chosenGitLabConnectionId ? { gitlabConnectionId: chosenGitLabConnectionId } : {}),
        },
      });
      if (!response.ok) {
        throw new Error(intl.formatMessage(messages.loadConnectionsError));
      }
      return await response.json();
    },
    // Picks up a repository enabled in Integrations in another tab.
    refetchOnWindowFocus: true,
    // While another connection's projects load, the previous answer keeps the pickers in place.
    placeholderData: keepPreviousData,
  });

  /** The Sync page shows this sync too. */
  const forgetSources = () =>
    void queryClient.invalidateQueries({
      queryKey: ["project-content-sources", organizationSlug, projectId],
    });

  const repository = contentSync?.sync?.syncConfig?.resourceKey;

  return (
    <PageShell data-testid="page-project-repository-sync">
      <PageHeader
        titleVisibility="visible"
        title={repository ?? intl.formatMessage(syncId ? messages.title : messages.newTitle)}
        back={{
          label: intl.formatMessage(messages.backToSync),
          link: <OrgNavLink href={syncPath} />,
        }}
      />
      <Box maxWidth="article">
        <ContentSyncPanel
          contentSync={contentSync}
          isLoading={syncId ? syncQuery.isLoading : connectionsQuery.isLoading}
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
          onDirtyChange={setDirty}
          onRetry={() => void syncQuery.refetch()}
          // The repositories haven't changed, so the GitLab project list isn't asked for again.
          onReload={() => queryClient.invalidateQueries({ queryKey, exact: true })}
          onSave={async (draft) => {
            const json = {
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
                        ? ("approved" as const)
                        : ("needs_review" as const),
                    }
                  : {}),
                ...(draft.provider !== "gitlab" && draft.syncOnPush ? { syncOnPush: true } : {}),
                ...(draft.provider === "gitlab" && draft.gitlabConnectionId
                  ? { gitlabConnectionId: draft.gitlabConnectionId }
                  : {}),
              },
            };
            const response = syncId
              ? await contentSyncRoute().$put({ param, query: savedQuery, json })
              : await contentSyncRoute().$post({ param, json });
            if (!response.ok) {
              throw new Error(
                await readApiError(response, intl.formatMessage(messages.saveError), intl),
              );
            }
            forgetSources();
            if (!syncId) {
              const { sync } = await response.json();
              leaveTo(`${syncPath}/${sync.id}`);
              return;
            }
            await queryClient.invalidateQueries({ queryKey });
          }}
          onSyncNow={async () => {
            const response = await contentSyncRoute().runs.$post({ param, query: savedQuery });
            if (!response.ok) {
              throw new Error(
                await readApiError(response, intl.formatMessage(messages.syncStartError), intl),
              );
            }
          }}
          onRemove={async () => {
            const response = await contentSyncRoute().$delete({ param, query: savedQuery });
            if (response.status === 409) {
              throw new Error(intl.formatMessage(messages.removeInProgress));
            }
            if (!response.ok && response.status !== 404) {
              throw new Error(
                await readApiError(response, intl.formatMessage(messages.removeError), intl),
              );
            }
            forgetSources();
            leaveTo(syncPath);
          }}
        />
      </Box>
      {leaveGuardDialog}
    </PageShell>
  );
}
