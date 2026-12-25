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
import { useEffect, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useAuth } from "@workos-inc/authkit-nextjs/components";

import {
  isServiceSyncProvider,
  type ServiceSyncProvider,
} from "@/lib/agents/content-sync/content-sync-types";
import { apiClient } from "@/lib/api-client-instance";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-request";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import type {
  SyncContentItem,
  SyncContentLoad,
  SyncDraft,
} from "@/packages/projects/syncing-content/content-sync";

const SEARCH_DELAY_MS = 300;

export const NO_CONTENT: SyncContentLoad = { items: [], isLoading: false, isError: false };

type LoadInput = { connectionId: string; search: string; signal: AbortSignal };

/** Loads what the connected service chosen in the form has to bring in. */
export function useSyncContent({
  organizationSlug,
  draft,
  enabled,
}: {
  organizationSlug: string;
  draft: Pick<SyncDraft, "provider" | "connectionId">;
  enabled: boolean;
}): SyncContentLoad {
  const { user } = useAuth();
  const { client, loading } = useGoSvcClient();
  const [typed, setTyped] = useState("");
  const [search, setSearch] = useState("");
  useEffect(() => {
    const timeout = window.setTimeout(() => setSearch(typed.trim()), SEARCH_DELAY_MS);
    return () => window.clearTimeout(timeout);
  }, [typed]);

  const loaders: Record<ServiceSyncProvider, (input: LoadInput) => Promise<SyncContentItem[]>> = {
    zendesk: async ({ connectionId }) => {
      const response = await apiClient.api.orgs[":organizationSlug"]["zendesk-connections"][
        ":connectionId"
      ]["help-center"].$get({ param: { organizationSlug, connectionId } });
      if (!response.ok) {
        throw new Error("zendesk_sections_unavailable");
      }
      const { zendeskHelpCenter } = await response.json();
      return zendeskHelpCenter.sections.map(({ id, name, categoryName }) => ({
        kind: "section",
        id,
        title: name,
        place: categoryName ?? undefined,
      }));
    },
    // Notion answers with a part of a large workspace, so it does the search.
    notion: async ({ search: query, signal }) => {
      const lists = await Promise.all(
        (["page", "database"] as const).map(async (kind) => {
          const { pages } = await client.notion.listPages(
            organizationSlug,
            { query, kind },
            { signal },
          );
          return pages.map(({ id, title, icon }) => ({ kind, id, title, emoji: icon, query }));
        }),
      );
      return lists.flat();
    },
    // A sync reads with the person's own account, which can't open what a colleague added.
    google_drive: async ({ signal }) =>
      (await client.googleDrive.listFolders(organizationSlug, { signal }))
        .filter(({ connectedByWorkosUserId }) => connectedByWorkosUserId === user?.id)
        .map(({ id, name, pathLabel, isFolder }) => ({
          kind: isFolder ? "folder" : "file",
          id,
          title: name,
          description: pathLabel,
        })),
  };

  const service = isServiceSyncProvider(draft.provider) ? draft.provider : null;
  const isSearched = service === "notion";
  const query = useQuery({
    queryKey: [
      "project-content-sync-items",
      organizationSlug,
      service,
      draft.connectionId,
      user?.id,
      isSearched ? search : "",
    ],
    enabled: enabled && service !== null && Boolean(draft.connectionId) && !loading,
    queryFn: ({ signal }) =>
      loaders[service!]({ connectionId: draft.connectionId, search, signal }),
    // The form says that the account has to be connected, so asking again changes nothing.
    retry: (count, error) => count < 2 && !(error instanceof GoSvcClientError),
    // Picks up a folder added in Integrations, or a page shared in Notion, in another tab.
    refetchOnWindowFocus: true,
    placeholderData: (previous, previousQuery) =>
      previousQuery?.queryKey[2] === service && previousQuery.queryKey[3] === draft.connectionId
        ? keepPreviousData(previous)
        : undefined,
  });

  return service
    ? {
        items: query.data ?? [],
        isLoading: query.isLoading || query.isPlaceholderData || typed.trim() !== search,
        isError: query.isError,
        onSearchChange: isSearched ? setTyped : undefined,
      }
    : NO_CONTENT;
}
