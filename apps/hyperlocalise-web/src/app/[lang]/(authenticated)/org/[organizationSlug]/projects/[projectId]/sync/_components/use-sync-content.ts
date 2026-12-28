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
import {
  filterTranslatableSanityDocumentTypes,
  sanityDocumentTypeTitle,
} from "@/lib/sanity/localization-mode";
import {
  chosenContainer,
  type SyncContentItem,
  type SyncContentLoad,
  type SyncDraft,
} from "@/packages/projects/syncing-content/content-sync";

const SEARCH_DELAY_MS = 300;

export const NO_CONTENT: SyncContentLoad = { items: [], isLoading: false, isError: false };

type LoadInput = {
  connectionId: string;
  /** The Help Center or dataset chosen, for the services that have those. */
  containerId: string;
  search: string;
  signal: AbortSignal;
};

function itemsOf(
  kind: SyncContentItem["kind"],
  items: readonly { id: string; name: string }[],
): SyncContentItem[] {
  return items.map(({ id, name }) => ({ kind, id, title: name }));
}

/** Loads what the connected service chosen in the form has to bring in. */
export function useSyncContent({
  organizationSlug,
  draft,
  enabled,
}: {
  organizationSlug: string;
  draft: Pick<SyncDraft, "provider" | "connectionId" | "container">;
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
    intercom: async ({ containerId, signal }) =>
      (
        await client.cms.listIntercomCollections(organizationSlug, containerId, { signal })
      ).collections.map(({ id, name }) => ({ kind: "collection", id, title: name })),
    sanity: async ({ containerId, signal }) => {
      const [projectId = "", dataset = ""] = containerId.split("/");
      const { typeNames } = await client.cms.listSanityTypeNames(
        organizationSlug,
        projectId,
        dataset,
        { signal },
      );
      if (typeNames.length === 0) {
        return [];
      }
      const { types } = await client.cms.listSanityDocumentTypes(
        organizationSlug,
        projectId,
        dataset,
        { typeNames },
        { signal },
      );
      return filterTranslatableSanityDocumentTypes(types).map(({ name, title }) => ({
        kind: "document_type",
        id: name,
        title: title || sanityDocumentTypeTitle(name),
      }));
    },
    webflow: async ({ connectionId, signal }) => {
      const { webflowDiscovery } = await client.cms.discoverWebflow(
        organizationSlug,
        { connectionId },
        { signal },
      );
      // Webflow refused the token, which go-svc answers with nothing in it.
      if (!webflowDiscovery.site) {
        throw new Error("webflow_collections_unavailable");
      }
      return webflowDiscovery.collections.map(({ id, displayName, slug }) => ({
        kind: "collection",
        id,
        title: displayName || slug,
      }));
    },
    storyblok: async ({ connectionId, signal }) => {
      const { storyblokConnection } = await client.cms.getStoryblokConnection(
        organizationSlug,
        connectionId,
        { signal },
      );
      const { storyblokDiscovery } = await client.cms.discoverStoryblok(
        organizationSlug,
        { connectionId, spaceId: storyblokConnection.spaceId },
        { signal },
      );
      return storyblokDiscovery.folders.map(({ name, fullSlug }) => ({
        kind: "folder",
        id: fullSlug,
        title: name,
        description: fullSlug,
      }));
    },
    // The API key may not read campaigns, or nothing but campaigns.
    braze: async ({ signal }) => {
      const [library, drafts] = await Promise.allSettled([
        client.marketing.brazeLibrary(organizationSlug, {}, { signal }),
        client.marketing.brazeCampaigns(organizationSlug, { signal }),
      ]);
      if (library.status === "rejected" && drafts.status === "rejected") {
        throw library.reason;
      }
      return [
        ...(library.status === "fulfilled"
          ? [
              ...itemsOf("template", library.value.templates),
              ...itemsOf("content_block", library.value.contentBlocks),
            ]
          : []),
        ...(drafts.status === "fulfilled"
          ? [
              ...itemsOf("campaign", drafts.value.campaigns),
              ...itemsOf("canvas", drafts.value.canvases),
            ]
          : []),
      ];
    },
    iterable: async ({ signal }) => {
      const { templates, snippets } = await client.marketing.iterableLibrary(
        organizationSlug,
        {},
        { signal },
      );
      return [...itemsOf("template", templates), ...itemsOf("snippet", snippets)];
    },
    customer_io: async ({ signal }) => {
      const { marketing } = client;
      const [campaigns, broadcasts, newsletters, transactional] = await Promise.all([
        marketing.customerIoResources(organizationSlug, "campaigns", { signal }),
        marketing.customerIoResources(organizationSlug, "broadcasts", { signal }),
        marketing.customerIoResources(organizationSlug, "newsletters", { signal }),
        marketing.customerIoResources(organizationSlug, "transactional", { signal }),
      ]);
      return [
        ...itemsOf("campaign", campaigns.campaigns),
        ...itemsOf("broadcast", broadcasts.broadcasts),
        ...itemsOf("newsletter", newsletters.newsletters),
        ...itemsOf("transactional", transactional.transactionalMessages),
      ];
    },
    loops: async ({ signal }) => {
      const { transactional, campaigns, workflows } = await client.marketing.loopsLibrary(
        organizationSlug,
        { signal },
      );
      return [
        ...itemsOf("transactional", transactional),
        ...itemsOf("campaign", campaigns),
        ...itemsOf("workflow", workflows),
      ];
    },
    hubspot: async ({ signal }) => {
      const { library } = await client.marketing.hubspotLibrary(organizationSlug, { signal });
      return [
        ...itemsOf("email", library.emails),
        ...itemsOf("blog_post", library.blogPosts),
        ...itemsOf("form", library.forms),
      ];
    },
    mailchimp: async ({ signal }) => {
      const { library } = await client.marketing.mailchimpLibrary(organizationSlug, { signal });
      return [...itemsOf("campaign", library.campaigns), ...itemsOf("template", library.templates)];
    },
  };

  const containerLoaders: Partial<
    Record<
      ServiceSyncProvider,
      (signal: AbortSignal) => Promise<NonNullable<SyncContentLoad["containers"]>>
    >
  > = {
    intercom: async (signal) =>
      (await client.cms.listIntercomHelpCenters(organizationSlug, { signal })).helpCenters.map(
        ({ id, displayName }) => ({ id, title: displayName }),
      ),
    sanity: async (signal) => {
      const { projects } = await client.cms.listSanityProjects(organizationSlug, { signal });
      const lists = await Promise.all(
        projects.map(async (project) => {
          const { datasets } = await client.cms.listSanityDatasets(organizationSlug, project.id, {
            signal,
          });
          return datasets.map(({ name }) => ({
            id: `${project.id}/${name}`,
            title: `${project.displayName} / ${name}`,
            name,
            place: project.displayName,
          }));
        }),
      );
      return lists.flat();
    },
  };

  const service = isServiceSyncProvider(draft.provider) ? draft.provider : null;
  const isSearched = service === "notion";
  const loadContainers = service ? containerLoaders[service] : undefined;
  // The form says that the account has to be connected, so asking again changes nothing.
  const retry = (count: number, error: Error) => count < 2 && !(error instanceof GoSvcClientError);
  const isReady = enabled && Boolean(draft.connectionId) && !loading;
  const containersQuery = useQuery({
    queryKey: ["project-content-sync-containers", organizationSlug, service, user?.id],
    enabled: isReady && loadContainers !== undefined,
    queryFn: ({ signal }) => loadContainers!(signal),
    retry,
  });
  const containerId = loadContainers
    ? (chosenContainer(draft, containersQuery.data)?.id ?? "")
    : "";
  const query = useQuery({
    queryKey: [
      "project-content-sync-items",
      organizationSlug,
      service,
      draft.connectionId,
      containerId,
      user?.id,
      isSearched ? search : "",
    ],
    enabled: isReady && service !== null && (!loadContainers || Boolean(containerId)),
    queryFn: ({ signal }) =>
      loaders[service!]({ connectionId: draft.connectionId, containerId, search, signal }),
    retry,
    // Picks up a folder added in Integrations, or a page shared in Notion, in another tab.
    refetchOnWindowFocus: true,
    placeholderData: (previous, previousQuery) =>
      previousQuery?.queryKey[2] === service &&
      previousQuery.queryKey[3] === draft.connectionId &&
      previousQuery.queryKey[4] === containerId
        ? keepPreviousData(previous)
        : undefined,
  });

  return service
    ? {
        containers: containersQuery.data,
        items: query.data ?? [],
        isLoading:
          containersQuery.isLoading ||
          query.isLoading ||
          query.isPlaceholderData ||
          typed.trim() !== search,
        isError: containersQuery.isError || query.isError,
        onSearchChange: isSearched ? setTyped : undefined,
      }
    : NO_CONTENT;
}
