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

import { isErr } from "@/lib/primitives/result/results";

import { WebflowDataClient } from "./client";

describe("WebflowDataClient", () => {
  it("lists sites and loads site locales", async () => {
    const fetchImpl = vi.fn(async (url: string) => {
      if (url.endsWith("/v2/sites")) {
        return Response.json({
          sites: [{ id: "site-1", displayName: "Marketing" }],
        });
      }
      if (url.endsWith("/v2/sites/site-1")) {
        return Response.json({
          id: "site-1",
          displayName: "Marketing",
          locales: {
            primary: {
              id: "loc-primary",
              cmsLocaleId: "cms-primary",
              tag: "en-US",
              enabled: true,
            },
            secondary: [
              {
                id: "loc-fr",
                cmsLocaleId: "cms-fr",
                tag: "fr-FR",
                enabled: true,
              },
            ],
          },
        });
      }
      return new Response(null, { status: 404 });
    });

    const client = new WebflowDataClient({
      accessToken: "token",
      fetchImpl: fetchImpl as typeof fetch,
    });

    const sites = await client.listSites();
    if (isErr(sites)) {
      throw new Error("expected sites");
    }
    expect(sites.value).toHaveLength(1);

    const site = await client.getSite("site-1");
    if (isErr(site)) {
      throw new Error("expected site");
    }
    expect(site.value.locales.primary.tag).toBe("en-US");
    expect(site.value.locales.secondary[0]?.tag).toBe("fr-FR");
  });

  it("patches one language of an item, named in the body", async () => {
    const fetchImpl = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.includes("/items/item-1") && init?.method === "PATCH") {
        expect(url).not.toContain("cmsLocaleId");
        if (typeof init.body !== "string") {
          throw new Error("expected a JSON string request body");
        }
        const body = JSON.parse(init.body) as {
          cmsLocaleId: string;
          fieldData: Record<string, string>;
        };
        expect(body.cmsLocaleId).toBe("cms-fr");
        expect(body.fieldData.title).toBe("Bonjour");
        return Response.json({
          id: "item-1",
          fieldData: body.fieldData,
        });
      }
      return new Response(null, { status: 404 });
    });

    const client = new WebflowDataClient({
      accessToken: "token",
      fetchImpl: fetchImpl as typeof fetch,
    });

    const patched = await client.patchCollectionItem({
      collectionId: "col-1",
      itemId: "item-1",
      cmsLocaleId: "cms-fr",
      fieldData: { title: "Bonjour" },
    });
    if (isErr(patched)) {
      throw new Error("expected patch");
    }
    expect(patched.value.fieldData.title).toBe("Bonjour");
  });

  it("waits as long as Webflow asks for while it is busy", async () => {
    const busy = () => new Response("{}", { status: 429, headers: { "retry-after": "60" } });
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(busy())
      .mockResolvedValueOnce(Response.json({ sites: [] }));
    const sleep = vi.fn(async () => undefined);
    const client = new WebflowDataClient({ accessToken: "token", fetchImpl, sleep });
    expect(isErr(await client.listSites())).toBe(false);
    expect(sleep).toHaveBeenCalledExactlyOnceWith(60_000);

    // It gives up after three waits, and at once when the wait is too long.
    fetchImpl.mockReset().mockImplementation(async () => busy());
    const result = await client.listSites();
    expect(isErr(result) && result.error).toMatchObject({ status: 429 });
    expect(fetchImpl).toHaveBeenCalledTimes(4);
    fetchImpl
      .mockReset()
      .mockResolvedValue(new Response("{}", { status: 429, headers: { "retry-after": "61" } }));
    expect(isErr(await client.listSites())).toBe(true);
    expect(fetchImpl).toHaveBeenCalledOnce();
  });

  it("publishes languages of an item, and reports what Webflow could not publish", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(
        Response.json({ publishedItemIds: ["item-1"], errors: [] }, { status: 202 }),
      )
      .mockResolvedValueOnce(
        Response.json({ publishedItemIds: [], errors: ["Slug is taken"] }, { status: 202 }),
      );
    const client = new WebflowDataClient({ accessToken: "token", fetchImpl });
    const publish = () =>
      client.publishCollectionItem({
        collectionId: "col-1",
        itemId: "item-1",
        cmsLocaleIds: ["cms-fr"],
      });
    expect(isErr(await publish())).toBe(false);
    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(url).toMatch(/\/v2\/collections\/col-1\/items\/publish$/);
    expect(JSON.parse(init.body)).toEqual({ items: [{ id: "item-1", cmsLocaleIds: ["cms-fr"] }] });
    const refused = await publish();
    expect(isErr(refused) && refused.error.message).toBe("Slug is taken");
  });

  it("lists collection items with sortBy/sortOrder and lastUpdated filter", async () => {
    const seenUrls: string[] = [];
    const fetchImpl = vi.fn(async (url: string) => {
      seenUrls.push(url);
      return Response.json({ items: [], pagination: { total: 0, limit: 100, offset: 0 } });
    });

    const client = new WebflowDataClient({
      accessToken: "token",
      fetchImpl: fetchImpl as typeof fetch,
    });

    const listed = await client.listCollectionItems({
      collectionId: "col-1",
      cmsLocaleId: "cms-primary",
      lastUpdatedGte: "2026-10-01T00:00:00.000Z",
      sortLastUpdatedAsc: true,
    });
    if (isErr(listed)) {
      throw new Error("expected list");
    }
    const url = new URL(seenUrls[0] ?? "");
    expect(url.searchParams.get("sortBy")).toBe("lastUpdated");
    expect(url.searchParams.get("sortOrder")).toBe("asc");
    expect(url.searchParams.get("lastUpdated[gte]")).toBe("2026-10-01T00:00:00.000Z");
    expect(seenUrls[0]).not.toContain("sort%5BlastUpdated%5D");
  });

  it("creates a missing locale variant with translated field data", async () => {
    const fetchImpl = vi.fn(async (url: string, init?: RequestInit) => {
      expect(url).toContain("/v2/collections/col-1/items/insert");
      expect(init?.method).toBe("POST");
      if (typeof init?.body !== "string") {
        throw new Error("expected a JSON string request body");
      }
      const body = JSON.parse(init.body) as {
        items: Array<{ id: string; cmsLocaleIds: string[]; fieldData: Record<string, string> }>;
      };
      expect(body.items).toHaveLength(1);
      expect(body.items[0]).toMatchObject({
        id: "item-1",
        cmsLocaleIds: ["cms-fr"],
        fieldData: { title: "Bonjour" },
      });
      return Response.json({
        items: [{ id: "item-1", cmsLocaleId: "cms-fr", fieldData: body.items[0].fieldData }],
      });
    });

    const client = new WebflowDataClient({
      accessToken: "token",
      fetchImpl: fetchImpl as typeof fetch,
    });

    const created = await client.createCollectionItemVariant({
      collectionId: "col-1",
      itemId: "item-1",
      cmsLocaleId: "cms-fr",
      fieldData: { title: "Bonjour" },
    });
    if (isErr(created)) {
      throw new Error("expected create");
    }
    expect(created.value.cmsLocaleId).toBe("cms-fr");
    expect(created.value.fieldData.title).toBe("Bonjour");
  });
});
