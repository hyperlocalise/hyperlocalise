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

import {
  ContentfulManagementClient,
  CONTENTFUL_WEBHOOK_PUBLISH_TOPIC,
  CONTENTFUL_WEBHOOK_SECRET_HEADER,
} from "./client";
import type { ContentfulEntry } from "./types";

function parseRequestBody(body: BodyInit | null | undefined) {
  if (typeof body === "string") {
    return JSON.parse(body) as Record<string, unknown>;
  }
  throw new Error("expected string request body");
}

function entry(version: number): ContentfulEntry {
  return {
    sys: {
      id: "entry-1",
      version,
      contentType: { sys: { id: "blogPost" } },
    },
    fields: {
      title: { "en-US": "Hello" },
    },
  };
}

describe("ContentfulManagementClient", () => {
  it("retries draft updates after a version conflict by re-fetching the entry", async () => {
    const fetchImpl = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith("/entries/entry-1") && init?.method === "PUT") {
        const version =
          init.headers instanceof Headers ? init.headers.get("x-contentful-version") : null;
        if (version === "1") {
          return new Response(null, { status: 409 });
        }
        return Response.json(entry(2));
      }

      if (url.endsWith("/entries/entry-1")) {
        return Response.json(entry(2));
      }

      return new Response(null, { status: 404 });
    });

    const client = new ContentfulManagementClient({
      accessToken: "token",
      spaceId: "space",
      environmentId: "master",
      fetchImpl: fetchImpl as typeof fetch,
    });

    const updatedResult = await client.updateEntryDraft({
      entry: entry(1),
      translations: [{ fieldId: "title", locale: "fr-FR", value: "Bonjour" }],
    });
    if (isErr(updatedResult)) {
      throw new Error("expected draft update");
    }

    expect(updatedResult.value.sys.version).toBe(2);
    expect(fetchImpl).toHaveBeenCalledTimes(3);
    const successfulPut = fetchImpl.mock.calls.find(
      ([url, init]) =>
        typeof url === "string" &&
        url.endsWith("/entries/entry-1") &&
        init?.method === "PUT" &&
        init.headers instanceof Headers &&
        init.headers.get("x-contentful-version") === "2",
    );
    expect(successfulPut).toBeDefined();
  });

  it("waits and tries again while Contentful is busy, and keeps the entry's tags", async () => {
    const metadata = { tags: [{ sys: { type: "Link", linkType: "Tag", id: "campaign" } }] };
    const busy = () =>
      new Response(null, { status: 429, headers: { "x-contentful-ratelimit-reset": "2" } });
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(busy())
      .mockResolvedValueOnce(busy())
      .mockResolvedValueOnce(Response.json(entry(2)));
    const sleep = vi.fn(async () => {});
    const client = new ContentfulManagementClient({
      accessToken: "token",
      spaceId: "space",
      environmentId: "master",
      fetchImpl: fetchImpl as unknown as typeof fetch,
      sleep,
    });

    const result = await client.updateEntryDraft({
      entry: { ...entry(1), metadata },
      translations: [{ fieldId: "title", locale: "fr-FR", value: "Bonjour" }],
    });

    expect(isErr(result)).toBe(false);
    expect(sleep.mock.calls).toEqual([[2000], [2000]]);
    expect(parseRequestBody(fetchImpl.mock.lastCall?.[1]?.body)).toEqual({
      fields: { title: { "en-US": "Hello", "fr-FR": "Bonjour" } },
      metadata,
    });
  });

  it.each([
    ["the limit lasts long", "3600", 1],
    ["it stays busy", "1", 6],
  ])("gives up when %s", async (_name, reset, calls) => {
    const fetchImpl = vi.fn(
      async () =>
        new Response(null, { status: 429, headers: { "x-contentful-ratelimit-reset": reset } }),
    );
    const client = new ContentfulManagementClient({
      accessToken: "token",
      spaceId: "space",
      environmentId: "master",
      fetchImpl: fetchImpl as unknown as typeof fetch,
      sleep: async () => {},
    });

    expect(await client.getEntry("entry-1")).toMatchObject({ error: { status: 429 } });
    expect(fetchImpl).toHaveBeenCalledTimes(calls);
  });

  it("creates, updates, lists, and deletes provider webhooks", async () => {
    const webhooks = new Map<string, { version: number; body: Record<string, unknown> }>();
    let nextId = 1;

    const fetchImpl = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith("/webhook_definitions") && init?.method === "POST") {
        const body = parseRequestBody(init.body);
        const id = `webhook-${nextId++}`;
        webhooks.set(id, { version: 1, body });
        return Response.json({
          sys: { id, version: 1 },
          ...body,
        });
      }

      if (url.includes("/webhook_definitions/") && init?.method === "PUT") {
        const id = url.split("/").pop() ?? "";
        const existing = webhooks.get(id);
        if (!existing) {
          return new Response(null, { status: 404 });
        }
        const body = parseRequestBody(init.body);
        existing.version += 1;
        existing.body = { ...existing.body, ...body };
        return Response.json({
          sys: { id, version: existing.version },
          ...existing.body,
        });
      }

      if (url.includes("/webhook_definitions/") && init?.method === "DELETE") {
        const id = url.split("/").pop() ?? "";
        webhooks.delete(id);
        return new Response(null, { status: 204 });
      }

      if (url.endsWith("/webhook_definitions/webhook-1")) {
        const existing = webhooks.get("webhook-1");
        return Response.json({
          sys: { id: "webhook-1", version: existing?.version ?? 1 },
          ...existing?.body,
        });
      }

      if (url.endsWith("/webhook_definitions")) {
        return Response.json({
          items: [...webhooks.entries()].map(([id, value]) => ({
            sys: { id, version: value.version },
            ...value.body,
          })),
        });
      }

      return new Response(null, { status: 404 });
    });

    const client = new ContentfulManagementClient({
      accessToken: "token",
      spaceId: "space",
      environmentId: "master",
      fetchImpl: fetchImpl as typeof fetch,
    });

    const createdResult = await client.createWebhook({
      name: "Hyperlocalise: Help Center",
      url: "https://app.example.com/api/webhooks/contentful/sub-1",
      topics: [CONTENTFUL_WEBHOOK_PUBLISH_TOPIC],
      filters: [],
      headers: [
        {
          key: CONTENTFUL_WEBHOOK_SECRET_HEADER,
          value: "secret-value",
          secret: true,
        },
      ],
    });
    if (isErr(createdResult)) {
      throw new Error("expected webhook creation");
    }

    expect(createdResult.value.sys.id).toBe("webhook-1");

    const listedResult = await client.listWebhooks();
    if (isErr(listedResult)) {
      throw new Error("expected webhook list");
    }
    expect(listedResult.value).toHaveLength(1);

    const updatedResult = await client.updateWebhook("webhook-1", {
      version: 1,
      name: "Hyperlocalise: Docs",
      url: createdResult.value.url,
      topics: createdResult.value.topics,
      filters: createdResult.value.filters,
      headers: [{ key: CONTENTFUL_WEBHOOK_SECRET_HEADER, secret: true }],
    });
    if (isErr(updatedResult)) {
      throw new Error("expected webhook update");
    }
    expect(updatedResult.value.name).toBe("Hyperlocalise: Docs");

    const deleteResult = await client.deleteWebhook("webhook-1");
    if (isErr(deleteResult)) {
      throw new Error("expected webhook deletion");
    }
    const emptyListResult = await client.listWebhooks();
    if (isErr(emptyListResult)) {
      throw new Error("expected empty webhook list");
    }
    expect(emptyListResult.value).toHaveLength(0);
  });

  it("reads every page of a space's languages", async () => {
    const codes = Array.from({ length: 101 }, (_, index) => `x-${index}`);
    const fetchImpl = vi.fn(async (url: string) => {
      const { searchParams } = new URL(url);
      const skip = Number(searchParams.get("skip"));
      return Response.json({
        total: codes.length,
        items: codes
          .slice(skip, skip + Number(searchParams.get("limit")))
          .map((code) => ({ code, name: code })),
      });
    });
    const client = new ContentfulManagementClient({
      accessToken: "token",
      spaceId: "space",
      environmentId: "master",
      fetchImpl: fetchImpl as typeof fetch,
    });

    const result = await client.listLocales();
    if (isErr(result)) {
      throw new Error("expected locales");
    }
    expect(result.value.map(({ code }) => code)).toEqual(codes);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it("lists content types for the configured environment", async () => {
    const fetchImpl = vi.fn(async (url: string) => {
      if (url.includes("/content_types?limit=100&skip=0")) {
        return Response.json({
          total: 2,
          items: [
            { sys: { id: "helpCenterArticle" }, name: "Help Center Article" },
            { sys: { id: "blogPost" }, name: "Blog Post" },
          ],
        });
      }

      return new Response(null, { status: 404 });
    });

    const client = new ContentfulManagementClient({
      accessToken: "token",
      spaceId: "space",
      environmentId: "master",
      fetchImpl: fetchImpl as typeof fetch,
    });

    const result = await client.listContentTypes();
    if (isErr(result)) {
      throw new Error("expected content type list");
    }

    expect(result.value).toEqual([
      { id: "helpCenterArticle", name: "Help Center Article" },
      { id: "blogPost", name: "Blog Post" },
    ]);
  });

  it("paginates content types when a space has more than one page", async () => {
    const fetchImpl = vi.fn(async (url: string) => {
      if (url.includes("/content_types?limit=100&skip=0")) {
        return Response.json({
          total: 101,
          items: Array.from({ length: 100 }, (_, index) => ({
            sys: { id: `contentType${index}` },
            name: `Content Type ${index}`,
          })),
        });
      }

      if (url.includes("/content_types?limit=100&skip=100")) {
        return Response.json({
          total: 101,
          items: [{ sys: { id: "contentType100" }, name: "Content Type 100" }],
        });
      }

      return new Response(null, { status: 404 });
    });

    const client = new ContentfulManagementClient({
      accessToken: "token",
      spaceId: "space",
      environmentId: "master",
      fetchImpl: fetchImpl as typeof fetch,
    });

    const result = await client.listContentTypes();
    if (isErr(result)) {
      throw new Error("expected paginated content type list");
    }

    expect(result.value).toHaveLength(101);
    expect(result.value[0]).toEqual({ id: "contentType0", name: "Content Type 0" });
    expect(result.value[100]).toEqual({ id: "contentType100", name: "Content Type 100" });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it("surfaces Contentful management API error messages from response bodies", async () => {
    const fetchImpl = vi.fn(async () =>
      Response.json(
        {
          sys: { type: "Error", id: "AccessTokenInvalid" },
          message: "The access token you sent could not be found or is invalid.",
        },
        { status: 401 },
      ),
    );

    const client = new ContentfulManagementClient({
      accessToken: "token",
      spaceId: "space",
      environmentId: "master",
      fetchImpl: fetchImpl as typeof fetch,
    });

    const result = await client.listContentTypes();
    if (!isErr(result)) {
      throw new Error("expected content type list failure");
    }

    expect(result.error.status).toBe(401);
    expect(result.error.message).toBe(
      "The access token you sent could not be found or is invalid.",
    );
    expect(result.error.contentfulErrorId).toBe("AccessTokenInvalid");
  });

  it("lists published entries over several pages, smaller ones when an answer is too large", async () => {
    const all = Array.from({ length: 60 }, (_, index) => ({
      sys: {
        id: `entry-${index}`,
        version: 3,
        publishedVersion: index === 1 ? undefined : 2,
        contentType: { sys: { id: "blogPost" } },
      },
      fields: {},
    }));
    const limits: number[] = [];
    const client = new ContentfulManagementClient({
      accessToken: "token",
      spaceId: "space",
      environmentId: "master",
      fetchImpl: (async (url: string) => {
        const { searchParams } = new URL(url);
        expect(searchParams.get("content_type")).toBe("blogPost");
        const [skip, limit] = [Number(searchParams.get("skip")), Number(searchParams.get("limit"))];
        limits.push(limit);
        return limit > 25
          ? Response.json({ message: "Response size too big." }, { status: 400 })
          : Response.json({ total: all.length, items: all.slice(skip, skip + limit) });
      }) as typeof fetch,
    });

    const listed = await client.listPublishedEntries({ contentTypeId: "blogPost" });
    if (isErr(listed)) {
      throw new Error("expected entries");
    }
    expect(listed.value.map(({ sys }) => sys.id)).toEqual(
      all.filter(({ sys }) => sys.publishedVersion).map(({ sys }) => sys.id),
    );
    expect(limits).toEqual([100, 25, 25, 25]);
  });
});
