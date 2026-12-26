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
import { useQuery } from "@tanstack/react-query";

import type { WorkspaceAutomationFormState } from "@/lib/agents/workspace-automation-view-model";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-request";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import type { HubspotResourceKind } from "@/lib/hubspot/constants";
import { HubspotContent } from "@/packages/automations/choosing-content/hubspot-content";

import { toLoadedContent } from "./to-loaded-content";

export type HubspotTreeSelection = Record<HubspotResourceKind, string[]>;

export const HUBSPOT_TREE_FIELDS: Record<
  HubspotResourceKind,
  | "hubspotEmailIds"
  | "hubspotFormIds"
  | "hubspotBlogPostIds"
  | "hubspotLandingPageIds"
  | "hubspotWebsitePageIds"
  | "hubspotMessageTemplateIds"
> = {
  email: "hubspotEmailIds",
  form: "hubspotFormIds",
  blog: "hubspotBlogPostIds",
  "landing-page": "hubspotLandingPageIds",
  "website-page": "hubspotWebsitePageIds",
  "message-template": "hubspotMessageTemplateIds",
};

export function toggleHubspotTreeSelection(
  form: WorkspaceAutomationFormState,
  kind: HubspotResourceKind,
  id: string,
): WorkspaceAutomationFormState {
  const field = HUBSPOT_TREE_FIELDS[kind];
  const ids = form[field];
  return {
    ...form,
    [field]: ids.includes(id) ? ids.filter((value) => value !== id) : [...ids, id],
  };
}

/** Loads what HubSpot has for the package's `HubspotContent`. */
export function HubspotResourceTree({
  organizationSlug,
  enabled,
  connected,
  selection,
  disabled,
  onToggle,
}: {
  organizationSlug: string;
  enabled: boolean;
  connected: boolean;
  selection: HubspotTreeSelection;
  disabled?: boolean;
  onToggle: (kind: HubspotResourceKind, id: string) => void;
}) {
  const { client: goSvcClient, loading: goSvcLoading } = useGoSvcClient();
  const libraryQuery = useQuery({
    queryKey: ["hubspot-library", organizationSlug],
    enabled: enabled && !goSvcLoading,
    queryFn: async ({ signal }) => {
      const { library } = await goSvcClient.marketing.hubspotLibrary(organizationSlug, { signal });
      return library;
    },
  });

  const { error } = libraryQuery;

  return (
    <HubspotContent
      library={toLoadedContent(libraryQuery, enabled && goSvcLoading)}
      connected={connected}
      mustReconnect={
        error instanceof GoSvcClientError && error.code === "hubspot_pipes_needs_reauthorization"
      }
      selection={selection}
      disabled={disabled}
      onToggle={onToggle}
    />
  );
}
