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

import { GoSvcMarketingApi } from "./go-svc-marketing-api";
import { GoSvcRequest } from "./go-svc-request";

function createApi(answer: unknown = {}) {
  const fetch = vi.fn<typeof globalThis.fetch>(async () => Response.json(answer));
  const api = new GoSvcMarketingApi(
    new GoSvcRequest({ baseUrl: "https://go.test", getAccessToken: () => "token", fetch }),
  );
  return {
    api,
    sent: () => {
      const [url, init] = fetch.mock.calls[0]!;
      return {
        method: init?.method,
        url,
        body: typeof init?.body === "string" ? JSON.parse(init.body) : undefined,
        signal: init?.signal,
      };
    },
  };
}

describe("go-svc marketing api", () => {
  it.each(["braze", "customer-io", "iterable", "loops"] as const)(
    "reads %s settings",
    async (provider) => {
      const answer = { settings: null, pipe: { provider, connected: false } };
      const { api, sent } = createApi(answer);
      const { signal } = new AbortController();
      await expect(api.settings("ac me", provider, { signal })).resolves.toEqual(answer);
      expect(sent()).toEqual({
        method: "GET",
        url: `https://go.test/v1/orgs/ac%20me/pipes/${provider}/settings`,
        body: undefined,
        signal,
      });
    },
  );

  it("saves settings with and without a new key", async () => {
    const braze = createApi();
    await braze.api.saveSettings("acme", "braze", { restEndpoint: "iad-03", secret: "key" });
    expect(braze.sent()).toMatchObject({
      method: "PUT",
      url: "https://go.test/v1/orgs/acme/pipes/braze/settings",
      body: { restEndpoint: "iad-03", secret: "key" },
    });

    const customerIo = createApi();
    await customerIo.api.saveSettings("acme", "customer-io", { region: "eu" });
    expect(customerIo.sent()).toMatchObject({
      method: "PUT",
      url: "https://go.test/v1/orgs/acme/pipes/customer-io/settings",
      body: { region: "eu" },
    });

    const iterable = createApi();
    await iterable.api.saveSettings("acme", "iterable", { region: "us" });
    expect(iterable.sent()).toMatchObject({
      url: "https://go.test/v1/orgs/acme/pipes/iterable/settings",
      body: { region: "us" },
    });

    const loops = createApi();
    await loops.api.saveSettings("acme", "loops", { secret: "key" });
    expect(loops.sent()).toMatchObject({
      url: "https://go.test/v1/orgs/acme/pipes/loops/settings",
      body: { secret: "key" },
    });
  });

  it.each([
    ["brazeLibrary", "braze/library"],
    ["iterableLibrary", "iterable/library"],
  ] as const)("%s asks for a project only when there is one", async (method, path) => {
    const all = createApi();
    await all.api[method]("acme");
    expect(all.sent()).toMatchObject({
      method: "GET",
      url: `https://go.test/v1/orgs/acme/${path}`,
    });

    const scoped = createApi();
    const { signal } = new AbortController();
    await scoped.api[method]("acme", { projectId: "project 1" }, { signal });
    expect(scoped.sent()).toMatchObject({
      url: `https://go.test/v1/orgs/acme/${path}?projectId=project+1`,
      signal,
    });
  });

  it.each([
    ["brazeCampaigns", "braze/campaigns"],
    ["hubspotLibrary", "hubspot/library"],
    ["mailchimpLibrary", "mailchimp/library"],
  ] as const)("%s reads its picker", async (method, path) => {
    const { api, sent } = createApi();
    await api[method]("acme");
    expect(sent()).toMatchObject({
      method: "GET",
      url: `https://go.test/v1/orgs/acme/${path}`,
    });
  });

  it.each(["broadcasts", "campaigns", "newsletters", "transactional"] as const)(
    "lists Customer.io %s",
    async (list) => {
      const { api, sent } = createApi();
      await api.customerIoResources("acme", list);
      expect(sent()).toMatchObject({
        method: "GET",
        url: `https://go.test/v1/orgs/acme/customer-io/${list}`,
      });
    },
  );

  it("lists the actions of a Customer.io message", async () => {
    const { api, sent } = createApi();
    await api.customerIoActions("acme", { kind: "campaign", id: "a/b" });
    expect(sent()).toMatchObject({
      method: "GET",
      url: "https://go.test/v1/orgs/acme/customer-io/actions?kind=campaign&id=a%2Fb",
    });
  });
});
