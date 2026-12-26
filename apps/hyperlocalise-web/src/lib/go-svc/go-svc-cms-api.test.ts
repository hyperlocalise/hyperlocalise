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

import { describe, expect, it, vi } from "vite-plus/test";

import { cmsErrorMessage, GoSvcCmsApi } from "./go-svc-cms-api";
import { GoSvcClientError, goSvcResponseError, type GoSvcRequest } from "./go-svc-request";

const { signal } = new AbortController();

function createApi() {
  const json = vi.fn().mockResolvedValue({});
  const empty = vi.fn().mockResolvedValue(undefined);
  return { api: new GoSvcCmsApi({ json, empty } as unknown as GoSvcRequest), json, empty };
}

describe("GoSvcCmsApi", () => {
  it("calls the Webflow connection routes", async () => {
    const { api, json, empty } = createApi();
    const create = { displayName: "Site", siteId: "1", siteToken: "secret" };
    await api.listWebflowConnections("acme inc", { signal });
    expect(json).toHaveBeenLastCalledWith("/v1/orgs/acme%20inc/webflow-connections", { signal });
    await api.getWebflowConnection("acme", "conn/1");
    expect(json).toHaveBeenLastCalledWith("/v1/orgs/acme/webflow-connections/conn%2F1", {});
    await api.discoverWebflow("acme", { connectionId: "c1", siteId: "1" }, { signal });
    expect(json).toHaveBeenLastCalledWith("/v1/orgs/acme/webflow-connections/discover", {
      method: "POST",
      body: { connectionId: "c1", siteId: "1" },
      signal,
    });
    await api.createWebflowConnection("acme", create);
    expect(json).toHaveBeenLastCalledWith("/v1/orgs/acme/webflow-connections", {
      method: "POST",
      body: create,
    });
    await api.updateWebflowConnection("acme", "c1", { enabled: false });
    expect(json).toHaveBeenLastCalledWith("/v1/orgs/acme/webflow-connections/c1", {
      method: "PATCH",
      body: { enabled: false },
    });
    await api.validateWebflowConnection("acme", "c1");
    expect(json).toHaveBeenLastCalledWith("/v1/orgs/acme/webflow-connections/c1/validate", {
      method: "POST",
    });
    await api.deleteWebflowConnection("acme", "c1");
    expect(empty).toHaveBeenCalledExactlyOnceWith("/v1/orgs/acme/webflow-connections/c1", {
      method: "DELETE",
    });
  });

  it("calls the Storyblok connection routes", async () => {
    const { api, json, empty } = createApi();
    const create = { displayName: "Site", spaceId: "1", accessToken: "secret" };
    await api.listStoryblokConnections("acme inc", { signal });
    expect(json).toHaveBeenLastCalledWith("/v1/orgs/acme%20inc/storyblok-connections", { signal });
    await api.getStoryblokConnection("acme", "conn/1");
    expect(json).toHaveBeenLastCalledWith("/v1/orgs/acme/storyblok-connections/conn%2F1", {});
    await api.discoverStoryblok("acme", { connectionId: "c1", spaceId: "1" }, { signal });
    expect(json).toHaveBeenLastCalledWith("/v1/orgs/acme/storyblok-connections/discover", {
      method: "POST",
      body: { connectionId: "c1", spaceId: "1" },
      signal,
    });
    await api.createStoryblokConnection("acme", create);
    expect(json).toHaveBeenLastCalledWith("/v1/orgs/acme/storyblok-connections", {
      method: "POST",
      body: create,
    });
    await api.updateStoryblokConnection("acme", "c1", { enabled: false });
    expect(json).toHaveBeenLastCalledWith("/v1/orgs/acme/storyblok-connections/c1", {
      method: "PATCH",
      body: { enabled: false },
    });
    await api.validateStoryblokConnection("acme", "c1");
    expect(json).toHaveBeenLastCalledWith("/v1/orgs/acme/storyblok-connections/c1/validate", {
      method: "POST",
    });
    await api.deleteStoryblokConnection("acme", "c1");
    expect(empty).toHaveBeenCalledExactlyOnceWith("/v1/orgs/acme/storyblok-connections/c1", {
      method: "DELETE",
    });
  });

  it("calls the Sanity routes", async () => {
    const { api, json } = createApi();
    await api.saveSanityToken("acme", "secret");
    expect(json).toHaveBeenLastCalledWith("/v1/orgs/acme/sanity", {
      method: "PUT",
      body: { apiToken: "secret" },
    });
    await api.listSanityProjects("acme", { signal });
    expect(json).toHaveBeenLastCalledWith("/v1/orgs/acme/sanity/projects", { signal });
    await api.listSanityDatasets("acme", "p1");
    expect(json).toHaveBeenLastCalledWith("/v1/orgs/acme/sanity/projects/p1/datasets", {});

    const dataset = "/v1/orgs/acme/sanity/projects/p1/datasets/production";
    await api.listSanityTypeNames("acme", "p1", "production");
    expect(json).toHaveBeenLastCalledWith(`${dataset}/types`, {});
    const catalog = { localeType: "locale", tagField: "tag", titleField: "name" };
    await api.listSanityLocales("acme", "p1", "production", catalog, { signal });
    expect(json).toHaveBeenLastCalledWith(`${dataset}/locales`, { query: catalog, signal });
    await api.listSanityDocumentTypes("acme", "p1", "production", {
      typeNames: ["page", "post"],
      sourceLocale: "en",
      ...catalog,
    });
    expect(json).toHaveBeenLastCalledWith(`${dataset}/document-types`, {
      query: { typeNames: "page,post", sourceLocale: "en", ...catalog },
    });
  });

  it("calls the Intercom routes", async () => {
    const { api, json } = createApi();
    await api.listIntercomHelpCenters("acme", { signal });
    expect(json).toHaveBeenLastCalledWith("/v1/orgs/acme/intercom/help-centers", { signal });
    await api.listIntercomCollections("acme", "123");
    expect(json).toHaveBeenLastCalledWith(
      "/v1/orgs/acme/intercom/help-centers/123/collections",
      {},
    );
  });
});

describe("cmsErrorMessage", () => {
  it("shows what the server said", async () => {
    const error = await goSvcResponseError(
      Response.json({ error: "storyblok_invalid", message: "Wrong region." }, { status: 400 }),
    );
    expect(cmsErrorMessage(error, "Fallback")).toBe("Wrong region.");
  });

  it("falls back when the server sent only a code", async () => {
    const error = await goSvcResponseError(
      Response.json({ error: "invalid_payload", message: "" }, { status: 400 }),
    );
    expect(cmsErrorMessage(error, "Fallback")).toBe("Fallback");
  });

  it("falls back when the request never reached the server", () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const error = new GoSvcClientError({ code: "network_error", message: "Unable to reach" });
    expect(cmsErrorMessage(error, "Fallback")).toBe("Fallback");
  });
});
