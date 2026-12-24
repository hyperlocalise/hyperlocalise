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

import { delay, http, HttpResponse } from "msw";

import {
  intercomCollectionSummariesFixture,
  intercomHelpCenterSummariesFixture,
} from "@/app/[lang]/(authenticated)/org/[organizationSlug]/automations/_components/intercom-api.fixture";
import type { PipesProviderAvailability } from "@/lib/pipes/availability";
import type { PipesStatus } from "@/lib/pipes/types";

import {
  sanityDatasetsFixture,
  sanityDocumentTypesFixture,
  sanityLocalesFixture,
  sanityProjectsFixture,
  sanityTypeNamesFixture,
  storyblokConnectionFixture,
  storyblokDiscoveryFixture,
  webflowConnectionFixture,
  webflowDiscoveryFixture,
  zendeskConnectionFixture,
  zendeskHelpCenterFixture,
} from "./cms.fixture";

const BASE = "*/v1/orgs/:organizationSlug";

type CmsMswState = "loaded" | "empty" | "loading" | "error";

/** Answers a read by state: `loading` never answers, `empty` sends `empty` and `error` fails. */
async function read(state: CmsMswState, body: object, empty: object) {
  if (state === "loading") {
    await delay("infinite");
  }
  if (state === "error") {
    return HttpResponse.json(
      { error: "cms_unavailable", message: "The provider did not answer." },
      { status: 503 },
    );
  }
  return HttpResponse.json(state === "empty" ? empty : body);
}

export function createWebflowMswHandlers({
  connections = [webflowConnectionFixture],
  discovery = webflowDiscoveryFixture,
  state = "loaded",
  discoveryState = "loaded",
}: {
  connections?: (typeof webflowConnectionFixture)[];
  discovery?: typeof webflowDiscoveryFixture;
  state?: CmsMswState;
  discoveryState?: CmsMswState;
} = {}) {
  let saved = connections;
  const path = `${BASE}/webflow-connections`;
  return [
    http.get(path, () => read(state, { webflowConnections: saved }, { webflowConnections: [] })),
    http.post(`${path}/discover`, () =>
      read(
        discoveryState,
        { webflowDiscovery: discovery },
        { webflowDiscovery: { ...discovery, sites: [], site: null, collections: [] } },
      ),
    ),
    http.post(path, () => {
      saved = [webflowConnectionFixture];
      return HttpResponse.json({ webflowConnection: webflowConnectionFixture }, { status: 201 });
    }),
    http.patch(`${path}/:connectionId`, () =>
      HttpResponse.json({ webflowConnection: webflowConnectionFixture }),
    ),
    http.delete(`${path}/:connectionId`, () => {
      saved = [];
      return new HttpResponse(null, { status: 204 });
    }),
  ];
}

export function createStoryblokMswHandlers({
  connections = [storyblokConnectionFixture],
  discovery = storyblokDiscoveryFixture,
  state = "loaded",
  discoveryState = "loaded",
}: {
  connections?: (typeof storyblokConnectionFixture)[];
  discovery?: typeof storyblokDiscoveryFixture;
  state?: CmsMswState;
  discoveryState?: CmsMswState;
} = {}) {
  let saved = connections;
  const path = `${BASE}/storyblok-connections`;
  return [
    http.get(path, () =>
      read(state, { storyblokConnections: saved }, { storyblokConnections: [] }),
    ),
    http.post(`${path}/discover`, () =>
      read(
        discoveryState,
        { storyblokDiscovery: discovery },
        { storyblokDiscovery: { ...discovery, folders: [] } },
      ),
    ),
    http.post(path, () => {
      saved = [storyblokConnectionFixture];
      return HttpResponse.json(
        { storyblokConnection: storyblokConnectionFixture },
        { status: 201 },
      );
    }),
    http.patch(`${path}/:connectionId`, () =>
      HttpResponse.json({ storyblokConnection: storyblokConnectionFixture }),
    ),
    http.delete(`${path}/:connectionId`, () => {
      saved = [];
      return new HttpResponse(null, { status: 204 });
    }),
  ];
}

export function createSanityMswHandlers({ state = "loaded" }: { state?: CmsMswState } = {}) {
  const dataset = `${BASE}/sanity/projects/:projectId/datasets/:dataset`;
  return [
    http.get(`${BASE}/sanity/projects`, () =>
      read(state, { projects: sanityProjectsFixture }, { projects: [] }),
    ),
    http.get(`${BASE}/sanity/projects/:projectId/datasets`, () =>
      read(state, { datasets: sanityDatasetsFixture }, { datasets: [] }),
    ),
    http.get(`${dataset}/types`, () =>
      read(state, { typeNames: sanityTypeNamesFixture }, { typeNames: [] }),
    ),
    http.get(`${dataset}/locales`, () =>
      read(
        state,
        { locales: sanityLocalesFixture, languages: ["en", "fr"], source: "catalog" },
        { locales: [], languages: [], source: "none" },
      ),
    ),
    http.get(`${dataset}/document-types`, () =>
      read(
        state,
        { types: sanityDocumentTypesFixture, languages: ["en", "fr"], localeSource: "catalog" },
        { types: [], languages: [], localeSource: "none" },
      ),
    ),
    http.put(`${BASE}/sanity`, () =>
      HttpResponse.json({ sanity: { connected: true, needsReauthorization: false } }),
    ),
  ];
}

export function createIntercomMswHandlers({ state = "loaded" }: { state?: CmsMswState } = {}) {
  const path = `${BASE}/intercom/help-centers`;
  return [
    http.get(path, () =>
      read(
        state,
        { restEndpoint: "us", helpCenters: intercomHelpCenterSummariesFixture },
        { restEndpoint: "us", helpCenters: [] },
      ),
    ),
    http.get(`${path}/:helpCenterId/collections`, () =>
      read(state, { collections: intercomCollectionSummariesFixture }, { collections: [] }),
    ),
  ];
}

/** The connection status and sign-in options of a provider that connects through WorkOS Pipes. */
export function createCmsPipeMswHandlers({
  status = {},
  availability = {},
  state = "loaded",
}: {
  status?: Partial<PipesStatus>;
  availability?: Partial<PipesProviderAvailability>;
  state?: CmsMswState;
} = {}) {
  return [
    http.get(`${BASE}/pipes/:provider/availability`, () =>
      HttpResponse.json({
        availability: {
          workosConfigured: true,
          providerConfigured: true,
          providerEnabled: true,
          supportedAuthMethods: ["oauth", "api_key"],
          ...availability,
        },
      }),
    ),
    http.get(`${BASE}/pipes/:provider`, ({ params }) => {
      const pipe = {
        provider: params.provider,
        connected: false,
        needsReauthorization: false,
        apiKeyLast4: null,
      };
      return read(state, { pipe: { ...pipe, ...status } }, { pipe });
    }),
    http.delete(`${BASE}/pipes/:provider`, () => new HttpResponse(null, { status: 204 })),
  ];
}

export function createZendeskMswHandlers({
  connections = [zendeskConnectionFixture],
  state = "loaded",
  helpCenterState = "loaded",
  saveError,
}: {
  connections?: (typeof zendeskConnectionFixture)[];
  state?: CmsMswState;
  helpCenterState?: CmsMswState;
  /** The code that a new connection is refused with. */
  saveError?: string;
} = {}) {
  let saved = connections;
  // The web app serves these itself, not go-svc.
  const path = "*/api/orgs/:organizationSlug/zendesk-connections";
  return [
    http.get(path, () => read(state, { zendeskConnections: saved }, { zendeskConnections: [] })),
    http.get(`${path}/:connectionId/help-center`, () =>
      read(
        helpCenterState,
        { zendeskHelpCenter: zendeskHelpCenterFixture },
        { zendeskHelpCenter: { ...zendeskHelpCenterFixture, sections: [] } },
      ),
    ),
    http.post(path, () => {
      if (saveError) {
        return HttpResponse.json({ error: saveError }, { status: 400 });
      }
      saved = [zendeskConnectionFixture];
      return HttpResponse.json({ zendeskConnection: zendeskConnectionFixture }, { status: 201 });
    }),
    http.patch(`${path}/:connectionId`, () =>
      HttpResponse.json({ zendeskConnection: zendeskConnectionFixture }),
    ),
    http.delete(`${path}/:connectionId`, ({ params }) => {
      saved = saved.filter((connection) => connection.id !== params.connectionId);
      return new HttpResponse(null, { status: 204 });
    }),
  ];
}
