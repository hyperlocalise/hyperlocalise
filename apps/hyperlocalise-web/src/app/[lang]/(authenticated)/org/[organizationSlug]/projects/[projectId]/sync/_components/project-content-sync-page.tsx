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
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useIntl } from "react-intl";

import { useAppShellBreadcrumbAppend } from "@/components/app-shell/store/use-app-shell-breadcrumb";
import { useUnsavedChangesLeaveGuard } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/_components/unsaved-changes-leave-guard";
import { buildProjectPath } from "@/components/app-shell/navigation-config";
import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { initialSyncDraft, type SyncDraft } from "@/packages/projects/syncing-content/content-sync";
import { ContentSyncPage } from "@/packages/projects/syncing-content/content-sync-page";
import { projectContentSyncPanelMessages as messages } from "@/packages/projects/syncing-content/content-sync-panel.messages";

import {
  contentSyncBody,
  contentSyncRoute,
  readContentSyncError,
  useSyncConnections,
} from "./content-sync-requests";
import { useSyncContent } from "./use-sync-content";

const RUNNING_POLL_MS = 5000;
// Picks up runs that a schedule or a push starts while the page is open.
const SCHEDULED_POLL_MS = 60_000;

/** The page of a saved repository sync of a project: loads, saves, runs and removes it. */
export function ProjectContentSyncPage({
  organizationSlug,
  projectId,
  syncId,
  canManage,
}: {
  organizationSlug: string;
  projectId: string;
  syncId: string;
  canManage: boolean;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const queryKey = ["project-content-sync", organizationSlug, projectId, syncId];
  const param = { organizationSlug, projectId };
  const query = { syncId };
  const syncPath = buildProjectPath(organizationSlug, projectId, "sync");
  const [draft, setDraft] = useState<SyncDraft | null>(null);
  const [isDirty, setIsDirty] = useState(false);
  const { leaveGuardDialog, leaveTo } = useUnsavedChangesLeaveGuard(isDirty);

  const syncQuery = useQuery({
    queryKey,
    queryFn: async () => {
      const response = await contentSyncRoute().$get({ param, query });
      if (!response.ok) {
        throw new Error(
          intl.formatMessage(
            response.status === 404 ? messages.errorSyncRemoved : messages.loadError,
          ),
        );
      }
      return (await response.json()).contentSync;
    },
    refetchInterval: ({ state: { data } }) => {
      if (data?.runs[0]?.status === "running") {
        return RUNNING_POLL_MS;
      }
      const startsByItself =
        data?.sync && (data.sync.schedule !== "manual" || data.sync.syncConfig?.syncOnPush);
      return startsByItself ? SCHEDULED_POLL_MS : false;
    },
    refetchOnWindowFocus: true,
  });
  const savedSync = syncQuery.data?.sync;
  useAppShellBreadcrumbAppend({
    id: "project-sync",
    label: savedSync
      ? (savedSync.syncConfig?.resourceKey ?? intl.formatMessage(messages.title))
      : undefined,
    isLoading: syncQuery.isLoading,
  });
  const chosen = draft ?? initialSyncDraft(syncQuery.data?.sync ?? null);
  const connections = useSyncConnections({
    organizationSlug,
    projectId,
    syncId,
    gitlabConnectionId: chosen.gitlabConnectionId || null,
    contentfulConnectionId: (chosen.provider === "contentful" && chosen.connectionId) || null,
    enabled: canManage,
  });
  const content = useSyncContent({ organizationSlug, draft: chosen, enabled: canManage });

  /** The Sync page shows this sync too. */
  const forgetSources = () =>
    void queryClient.invalidateQueries({
      queryKey: ["project-content-sources", organizationSlug, projectId],
    });

  return (
    <>
      <ContentSyncPage
        contentSync={syncQuery.data}
        isLoading={syncQuery.isLoading}
        loadError={syncQuery.error?.message ?? null}
        connections={connections}
        content={content}
        draft={draft}
        canManage={canManage}
        renderIntegrationsLink={(props) => (
          <OrgNavLink href={`/org/${organizationSlug}/integrations`} {...props} />
        )}
        onDraftChange={setDraft}
        onDirtyChange={setIsDirty}
        onRetry={() => void syncQuery.refetch()}
        // The repositories haven't changed, so the GitLab project list isn't asked for again.
        onReload={() => queryClient.invalidateQueries({ queryKey, exact: true })}
        onSave={async (sync) => {
          const response = await contentSyncRoute().$put({
            param,
            query,
            json: contentSyncBody(sync),
          });
          if (!response.ok) {
            throw new Error(
              await readContentSyncError(response, intl.formatMessage(messages.saveError), intl),
            );
          }
          forgetSources();
          await queryClient.invalidateQueries({ queryKey });
        }}
        onSyncNow={async () => {
          const response = await contentSyncRoute().runs.$post({ param, query });
          if (!response.ok) {
            throw new Error(
              await readContentSyncError(
                response,
                intl.formatMessage(messages.syncStartError),
                intl,
              ),
            );
          }
        }}
        onRemove={async () => {
          const response = await contentSyncRoute().$delete({ param, query });
          if (response.status === 409) {
            throw new Error(intl.formatMessage(messages.removeInProgress));
          }
          if (!response.ok && response.status !== 404) {
            throw new Error(
              await readContentSyncError(response, intl.formatMessage(messages.removeError), intl),
            );
          }
          forgetSources();
          leaveTo(syncPath);
        }}
      />
      {leaveGuardDialog}
    </>
  );
}
