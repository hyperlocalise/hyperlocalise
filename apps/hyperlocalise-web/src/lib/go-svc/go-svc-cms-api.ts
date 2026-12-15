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

import type {
  IntercomCollectionSummary,
  IntercomHelpCenterSummary,
} from "@/lib/intercom/articles-api";
import type {
  SanityDatasetSummary,
  SanityDocumentTypeSummary,
  SanityLocaleCatalogEntry,
  SanityLocaleSource,
  SanityManageProject,
  SanityPipesConnectionStatus,
} from "@/lib/sanity/types";
import type { StoryblokRegion } from "@/lib/storyblok/constants";
import type { StoryblokConnectionSummary, StoryblokDiscoveryResult } from "@/lib/storyblok/types";
import type { WebflowConnectionSummary, WebflowDiscoveryResult } from "@/lib/webflow/types";

import type { GoSvcRequestOptions } from "./go-svc-client.types";
import { goSvcErrorMessage } from "./go-svc-error";
import { GoSvcClientError, orgPath, type GoSvcRequest } from "./go-svc-request";

/** Leave out `siteToken` to use the token saved for `connectionId`. */
export type DiscoverWebflowInput = {
  siteToken?: string;
  connectionId?: string;
  siteId?: string;
};

export type CreateWebflowConnectionInput = {
  displayName: string;
  siteId: string;
  collectionIds?: string[];
  siteToken: string;
  enabled?: boolean;
};

export type UpdateWebflowConnectionInput = Partial<CreateWebflowConnectionInput>;

/** Leave out `accessToken` to use the token and region saved for `connectionId`. */
export type DiscoverStoryblokInput = {
  region?: StoryblokRegion;
  accessToken?: string;
  connectionId?: string;
  spaceId?: string;
};

export type CreateStoryblokConnectionInput = {
  displayName: string;
  spaceId: string;
  region?: StoryblokRegion;
  folderSlugs?: string[];
  accessToken: string;
  enabled?: boolean;
};

export type UpdateStoryblokConnectionInput = Partial<CreateStoryblokConnectionInput>;

/** Where a Sanity dataset keeps its locales. */
export type SanityLocaleCatalogInput = {
  localeType?: string;
  tagField?: string;
  titleField?: string;
};

export type SanityDocumentTypesInput = SanityLocaleCatalogInput & {
  typeNames: string[];
  sourceLocale?: string;
};

/**
 * The server's own words for a failed request, or `fallback` when it sent none. Validation and
 * "not found" answers from these routes carry only a code.
 */
export function cmsErrorMessage(error: unknown, fallback: string): string {
  if (
    error instanceof GoSvcClientError &&
    error.message === `go-svc request failed with status ${error.status}`
  ) {
    return fallback;
  }
  return goSvcErrorMessage(error, fallback);
}

/** Webflow, Storyblok, Sanity and Intercom connections and pickers (`apps/go-svc/integrations-cms.go`). */
export class GoSvcCmsApi {
  constructor(private readonly request: GoSvcRequest) {}

  listWebflowConnections(organizationSlug: string, options: GoSvcRequestOptions = {}) {
    return this.request.json<{ webflowConnections: WebflowConnectionSummary[] }>(
      orgPath(organizationSlug, "webflow-connections"),
      options,
    );
  }

  getWebflowConnection(
    organizationSlug: string,
    connectionId: string,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ webflowConnection: WebflowConnectionSummary }>(
      orgPath(organizationSlug, "webflow-connections", connectionId),
      options,
    );
  }

  /** Reads the sites, collections and locales a token can reach, without saving anything. */
  discoverWebflow(
    organizationSlug: string,
    body: DiscoverWebflowInput,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ webflowDiscovery: WebflowDiscoveryResult }>(
      orgPath(organizationSlug, "webflow-connections", "discover"),
      { method: "POST", body, ...options },
    );
  }

  createWebflowConnection(
    organizationSlug: string,
    body: CreateWebflowConnectionInput,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ webflowConnection: WebflowConnectionSummary }>(
      orgPath(organizationSlug, "webflow-connections"),
      { method: "POST", body, ...options },
    );
  }

  /** Leave out `siteToken` to keep the saved token. */
  updateWebflowConnection(
    organizationSlug: string,
    connectionId: string,
    body: UpdateWebflowConnectionInput,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ webflowConnection: WebflowConnectionSummary }>(
      orgPath(organizationSlug, "webflow-connections", connectionId),
      { method: "PATCH", body, ...options },
    );
  }

  deleteWebflowConnection(
    organizationSlug: string,
    connectionId: string,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.empty(orgPath(organizationSlug, "webflow-connections", connectionId), {
      method: "DELETE",
      ...options,
    });
  }

  validateWebflowConnection(
    organizationSlug: string,
    connectionId: string,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ webflowConnection: WebflowConnectionSummary }>(
      orgPath(organizationSlug, "webflow-connections", connectionId, "validate"),
      { method: "POST", ...options },
    );
  }

  listStoryblokConnections(organizationSlug: string, options: GoSvcRequestOptions = {}) {
    return this.request.json<{ storyblokConnections: StoryblokConnectionSummary[] }>(
      orgPath(organizationSlug, "storyblok-connections"),
      options,
    );
  }

  getStoryblokConnection(
    organizationSlug: string,
    connectionId: string,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ storyblokConnection: StoryblokConnectionSummary }>(
      orgPath(organizationSlug, "storyblok-connections", connectionId),
      options,
    );
  }

  /** Reads the spaces, folders and languages a token can reach, without saving anything. */
  discoverStoryblok(
    organizationSlug: string,
    body: DiscoverStoryblokInput,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ storyblokDiscovery: StoryblokDiscoveryResult }>(
      orgPath(organizationSlug, "storyblok-connections", "discover"),
      { method: "POST", body, ...options },
    );
  }

  createStoryblokConnection(
    organizationSlug: string,
    body: CreateStoryblokConnectionInput,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ storyblokConnection: StoryblokConnectionSummary }>(
      orgPath(organizationSlug, "storyblok-connections"),
      { method: "POST", body, ...options },
    );
  }

  /** Leave out `accessToken` to keep the saved token. */
  updateStoryblokConnection(
    organizationSlug: string,
    connectionId: string,
    body: UpdateStoryblokConnectionInput,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ storyblokConnection: StoryblokConnectionSummary }>(
      orgPath(organizationSlug, "storyblok-connections", connectionId),
      { method: "PATCH", body, ...options },
    );
  }

  deleteStoryblokConnection(
    organizationSlug: string,
    connectionId: string,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.empty(orgPath(organizationSlug, "storyblok-connections", connectionId), {
      method: "DELETE",
      ...options,
    });
  }

  validateStoryblokConnection(
    organizationSlug: string,
    connectionId: string,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ storyblokConnection: StoryblokConnectionSummary }>(
      orgPath(organizationSlug, "storyblok-connections", connectionId, "validate"),
      { method: "POST", ...options },
    );
  }

  saveSanityToken(organizationSlug: string, apiToken: string, options: GoSvcRequestOptions = {}) {
    return this.request.json<{ sanity: SanityPipesConnectionStatus }>(
      orgPath(organizationSlug, "sanity"),
      { method: "PUT", body: { apiToken }, ...options },
    );
  }

  listSanityProjects(organizationSlug: string, options: GoSvcRequestOptions = {}) {
    return this.request.json<{ projects: SanityManageProject[] }>(
      orgPath(organizationSlug, "sanity", "projects"),
      options,
    );
  }

  listSanityDatasets(
    organizationSlug: string,
    projectId: string,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ datasets: SanityDatasetSummary[] }>(
      orgPath(organizationSlug, "sanity", "projects", projectId, "datasets"),
      options,
    );
  }

  listSanityTypeNames(
    organizationSlug: string,
    projectId: string,
    dataset: string,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ typeNames: string[] }>(
      sanityDatasetPath(organizationSlug, projectId, dataset, "types"),
      options,
    );
  }

  listSanityLocales(
    organizationSlug: string,
    projectId: string,
    dataset: string,
    query: SanityLocaleCatalogInput = {},
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{
      locales: SanityLocaleCatalogEntry[];
      languages: string[];
      source: SanityLocaleSource;
    }>(sanityDatasetPath(organizationSlug, projectId, dataset, "locales"), { ...options, query });
  }

  /** Reads how each document type is translated, and in which languages. */
  listSanityDocumentTypes(
    organizationSlug: string,
    projectId: string,
    dataset: string,
    { typeNames, ...query }: SanityDocumentTypesInput,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{
      types: SanityDocumentTypeSummary[];
      languages: string[];
      localeSource: SanityLocaleSource;
      unsupportedSourceTypes?: string[];
    }>(sanityDatasetPath(organizationSlug, projectId, dataset, "document-types"), {
      ...options,
      query: { ...query, typeNames: typeNames.join(",") },
    });
  }

  listIntercomHelpCenters(organizationSlug: string, options: GoSvcRequestOptions = {}) {
    return this.request.json<{ restEndpoint: string; helpCenters: IntercomHelpCenterSummary[] }>(
      orgPath(organizationSlug, "intercom", "help-centers"),
      options,
    );
  }

  listIntercomCollections(
    organizationSlug: string,
    helpCenterId: string,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ collections: IntercomCollectionSummary[] }>(
      orgPath(organizationSlug, "intercom", "help-centers", helpCenterId, "collections"),
      options,
    );
  }
}

function sanityDatasetPath(
  organizationSlug: string,
  projectId: string,
  dataset: string,
  resource: string,
): string {
  return orgPath(
    organizationSlug,
    "sanity",
    "projects",
    projectId,
    "datasets",
    dataset,
    resource,
  );
}
