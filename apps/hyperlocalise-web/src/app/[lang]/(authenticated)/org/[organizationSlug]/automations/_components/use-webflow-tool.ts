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
import { useEffect, useMemo, useRef } from "react";
import { useQuery } from "@tanstack/react-query";

import type { WorkspaceAutomationFormState } from "@/lib/agents/workspace-automation-view-model";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import type { WebflowConnectionSummary } from "@/lib/webflow/types";

export function applyWebflowConnection(
  form: WorkspaceAutomationFormState,
  connection: WebflowConnectionSummary,
  primaryTag: string | null,
): WorkspaceAutomationFormState {
  return {
    ...form,
    webflowConnectionId: connection.id,
    webflowSiteId: connection.siteId,
    webflowCollectionIds: connection.collectionIds.length > 0 ? [...connection.collectionIds] : [],
    webflowSourceLocale: primaryTag ?? form.webflowSourceLocale,
  };
}

/** What the Webflow tool can choose from: the collections and languages of the connected site. */
export function useWebflowContent({
  organizationSlug,
  form,
  webflowConnected,
}: {
  organizationSlug: string;
  form: WorkspaceAutomationFormState;
  webflowConnected: boolean;
}) {
  const { client, loading: sessionLoading } = useGoSvcClient();
  const canDiscover = form.webflowEnabled && webflowConnected && Boolean(form.webflowConnectionId);
  const discoverQuery = useQuery({
    queryKey: ["webflow-discover", organizationSlug, form.webflowConnectionId],
    enabled: canDiscover && !sessionLoading,
    queryFn: async ({ signal }) => {
      const body = await client.cms.discoverWebflow(
        organizationSlug,
        { connectionId: form.webflowConnectionId },
        { signal },
      );
      return body.webflowDiscovery;
    },
  });

  const isDiscovering = canDiscover && discoverQuery.isPending;
  const discovery = discoverQuery.data ?? null;
  const collections = useMemo(() => discovery?.collections ?? [], [discovery?.collections]);
  const primaryTag = discovery?.locales?.primary.tag ?? null;

  return { collections, discoverQuery, discovery, isDiscovering, primaryTag };
}

/**
 * Picks the first connection and all its collections, and follows the languages of the site.
 *
 * It runs for as long as the tool is in the list, because its settings are not always on screen.
 */
export function useWebflowDefaults({
  connections,
  onChange,
  ...input
}: {
  organizationSlug: string;
  form: WorkspaceAutomationFormState;
  webflowConnected: boolean;
  connections: WebflowConnectionSummary[];
  onChange: (next: WorkspaceAutomationFormState) => void;
}) {
  const { form, webflowConnected } = input;
  const { collections, primaryTag } = useWebflowContent(input);
  const selectedConnection = connections.find(
    (connection) => connection.id === form.webflowConnectionId,
  );

  // Default to every collection: an empty selection is invalid ("Choose at
  // least one Webflow collection"), so pre-check all of them once per
  // connection. The applied key lets the user uncheck everything afterwards
  // without the default fighting back.
  //
  // The source locale is the live site primary locale, never a saved snapshot:
  // always sync it from discovery so a changed site primary flows through. Both
  // go in one change: a second one would start from the same form and undo the
  // first.
  const autoSelectedCollectionsKeyRef = useRef<string | null>(null);
  useEffect(() => {
    const next = { ...form };
    const collectionIds = collections.map((collection) => collection.id);
    const key = `${form.webflowConnectionId ?? ""}|${collectionIds.join(",")}`;
    if (
      collectionIds.length > 0 &&
      form.webflowCollectionIds.length === 0 &&
      autoSelectedCollectionsKeyRef.current !== key
    ) {
      autoSelectedCollectionsKeyRef.current = key;
      next.webflowCollectionIds = collectionIds;
    }
    if (primaryTag) {
      next.webflowSourceLocale = primaryTag;
    }
    if (
      next.webflowCollectionIds !== form.webflowCollectionIds ||
      next.webflowSourceLocale !== form.webflowSourceLocale
    ) {
      onChange(next);
    }
  }, [collections, form, onChange, primaryTag]);

  useEffect(() => {
    if (!form.webflowEnabled || !webflowConnected || form.webflowConnectionId) {
      return;
    }
    const first = connections[0];
    if (!first) {
      return;
    }
    onChange({ ...form, webflowConnectionId: first.id, webflowSiteId: first.siteId });
  }, [connections, form, onChange, webflowConnected]);

  useEffect(() => {
    if (!selectedConnection || form.webflowSiteId === selectedConnection.siteId) {
      return;
    }
    onChange({ ...form, webflowSiteId: selectedConnection.siteId });
  }, [form, onChange, selectedConnection]);
}
