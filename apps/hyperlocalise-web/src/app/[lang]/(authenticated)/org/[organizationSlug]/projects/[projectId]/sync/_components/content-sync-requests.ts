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
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { type IntlShape, useIntl } from "react-intl";

import { apiClient } from "@/lib/api-client-instance";
import { isServiceSyncProvider } from "@/lib/agents/content-sync/content-sync-types";
import type { SyncDraft } from "@/packages/projects/syncing-content/content-sync";
import { contentSyncRequestError } from "@/packages/projects/syncing-content/content-sync-errors";
import { projectContentSyncPanelMessages as messages } from "@/packages/projects/syncing-content/content-sync-panel.messages";
import type { SyncConnectionsLoad } from "@/packages/projects/syncing-content/sync-form";

export function contentSyncRoute() {
  return apiClient.api.orgs[":organizationSlug"].projects[":projectId"]["content-sync"];
}

export async function readContentSyncError(response: Response, fallback: string, intl: IntlShape) {
  const body: unknown = await response.json().catch(() => null);
  if (body && typeof body === "object" && "error" in body && typeof body.error === "string") {
    return contentSyncRequestError(body.error, intl) ?? fallback;
  }
  return fallback;
}

/** What the server saves for the choices in the form. */
export function contentSyncBody(draft: SyncDraft) {
  if (isServiceSyncProvider(draft.provider)) {
    return {
      schedule: draft.schedule,
      syncConfig: {
        provider: draft.provider,
        connectionId: draft.connectionId,
        resourceKey: draft.resourceKey,
        providerFolder: "",
        projectFolder: draft.projectFolder,
        ...(draft.container ? { container: draft.container } : {}),
        items: draft.items,
        includeDrafts: draft.includeDrafts,
        publishTranslations: draft.publishTranslations,
        includeSubpages: draft.includeSubpages,
      },
    };
  }
  return {
    schedule: draft.schedule,
    syncConfig: {
      provider: draft.provider,
      connectionId: draft.connectionId,
      resourceKey: draft.resourceKey,
      providerFolder: draft.providerFolder.trim(),
      projectFolder: draft.projectFolder.trim(),
      ...(draft.branch.trim() ? { branch: draft.branch.trim() } : {}),
      ...(draft.provider === "contentful"
        ? { contentTypeIds: draft.contentTypeIds }
        : {
            pathTemplate: draft.pathTemplate.trim(),
            // Sent when empty too: a save without it keeps the saved one.
            commitMessage: draft.commitMessage.trim(),
          }),
      ...(draft.importExistingTranslations
        ? {
            importExistingTranslations: true,
            existingTranslationStatus: draft.approveExistingTranslations
              ? ("approved" as const)
              : ("needs_review" as const),
          }
        : {}),
      ...(draft.syncOnPush ? { syncOnPush: true } : {}),
      ...(draft.provider === "gitlab" && draft.gitlabConnectionId
        ? { gitlabConnectionId: draft.gitlabConnectionId }
        : {}),
    },
  };
}

/** Loads the repositories and the Contentful content types to choose from. */
export function useSyncConnections({
  organizationSlug,
  projectId,
  syncId,
  gitlabConnectionId,
  contentfulConnectionId,
  enabled,
}: {
  organizationSlug: string;
  projectId: string;
  /** Null for a new sync. */
  syncId: string | null;
  /** The chosen connection. Null asks for the saved sync's, else the default one. */
  gitlabConnectionId: string | null;
  /** The connection whose content types to load. Null asks for the saved sync's, else the first. */
  contentfulConnectionId: string | null;
  enabled: boolean;
}): SyncConnectionsLoad {
  const intl = useIntl();
  const query = useQuery({
    queryKey: [
      "project-content-sync",
      organizationSlug,
      projectId,
      syncId,
      "connections",
      gitlabConnectionId,
      contentfulConnectionId,
    ],
    enabled,
    queryFn: async () => {
      const response = await contentSyncRoute().connections.$get({
        param: { organizationSlug, projectId },
        query: {
          ...(syncId ? { syncId } : {}),
          ...(gitlabConnectionId ? { gitlabConnectionId } : {}),
          ...(contentfulConnectionId ? { contentfulConnectionId } : {}),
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
  return {
    data: query.data,
    isLoaded: query.isSuccess,
    isPrevious: query.isPlaceholderData,
    isError: query.isError,
  };
}
