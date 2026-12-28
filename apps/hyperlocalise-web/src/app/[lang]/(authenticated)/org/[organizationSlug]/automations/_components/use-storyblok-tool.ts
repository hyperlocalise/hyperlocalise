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
import { useEffect, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";

import type { WorkspaceAutomationFormState } from "@/lib/agents/workspace-automation-view-model";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import type { StoryblokConnectionSummary } from "@/lib/storyblok/types";

/** What the Storyblok tool can choose from: the folders and languages of the connected space. */
export function useStoryblokContent({
  organizationSlug,
  form,
  storyblokConnected,
  connections,
}: {
  organizationSlug: string;
  form: WorkspaceAutomationFormState;
  storyblokConnected: boolean;
  connections: StoryblokConnectionSummary[];
}) {
  const { client, loading: sessionLoading } = useGoSvcClient();
  const selectedConnection = connections.find(
    (connection) => connection.id === form.storyblokConnectionId,
  );

  const canDiscover = form.storyblokEnabled && storyblokConnected && Boolean(selectedConnection);
  const discoverQuery = useQuery({
    queryKey: [
      "storyblok-discover",
      organizationSlug,
      form.storyblokConnectionId,
      selectedConnection?.spaceId,
    ],
    enabled: canDiscover && !sessionLoading,
    queryFn: async ({ signal }) => {
      const body = await client.cms.discoverStoryblok(
        organizationSlug,
        { connectionId: form.storyblokConnectionId, spaceId: selectedConnection?.spaceId },
        { signal },
      );
      return body.storyblokDiscovery;
    },
  });

  const isDiscovering = canDiscover && discoverQuery.isPending;
  const discovery = discoverQuery.data ?? null;
  const folders = discovery?.folders ?? [];
  const languages = useMemo(() => discovery?.space?.languages ?? [], [discovery]);

  return { discoverQuery, folders, isDiscovering, languages, selectedConnection };
}

/**
 * Picks the first connection.
 *
 * It runs for as long as the tool is in the list, because its settings are not always on screen.
 */
export function useStoryblokDefaults({
  form,
  storyblokConnected,
  connections,
  onChange,
}: {
  form: WorkspaceAutomationFormState;
  storyblokConnected: boolean;
  connections: StoryblokConnectionSummary[];
  onChange: (next: WorkspaceAutomationFormState) => void;
}) {
  useEffect(() => {
    if (!form.storyblokEnabled || !storyblokConnected || form.storyblokConnectionId) {
      return;
    }
    const first = connections[0];
    if (!first) {
      return;
    }
    onChange({ ...form, storyblokConnectionId: first.id });
  }, [connections, form, onChange, storyblokConnected]);
}
