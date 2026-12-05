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
import "dotenv/config";

import { eq } from "drizzle-orm";
import { testClient } from "hono/testing";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";

// Activity events go to SQS; keep route tests off the network.
vi.mock("@/lib/activity-log/integration-events", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/activity-log/integration-events")>()),
  enqueueIntegrationConnectedActivity: vi.fn(async () => undefined),
  enqueueIntegrationCredentialRotatedActivity: vi.fn(async () => undefined),
  enqueueIntegrationDisconnectedActivity: vi.fn(async () => undefined),
}));

import type { StoryblokDiscoveryResult } from "@/lib/storyblok/types";

const mocks = vi.hoisted(() => ({
  resolveApiAuthContextFromSessionMock: vi.fn(
    (options) =>
      globalThis.__resolveTestApiAuthContextFromSession?.(options) ??
      globalThis.__testApiAuthContext ??
      null,
  ),
  discoverStoryblokWithTokenMock: vi.fn(),
  validateStoryblokAccessTokenMock: vi.fn(),
  saveStoryblokPipesAccessTokenMock: vi.fn(),
}));

vi.mock("@/api/auth/workos-session", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/api/auth/workos-session")>();
  return {
    ...actual,
    resolveApiAuthContextFromSession: mocks.resolveApiAuthContextFromSessionMock,
  };
});

vi.mock("@/lib/storyblok/discover-storyblok-space", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/storyblok/discover-storyblok-space")>();
  return {
    ...actual,
    discoverStoryblokWithToken: mocks.discoverStoryblokWithTokenMock,
    validateStoryblokAccessToken: mocks.validateStoryblokAccessTokenMock,
  };
});

vi.mock("@/lib/storyblok/pipes", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/storyblok/pipes")>();
  return {
    ...actual,
    saveStoryblokPipesAccessToken: mocks.saveStoryblokPipesAccessTokenMock,
  };
});

import { createApp } from "@/api/app";
import type { AppType } from "@/api/typed-app";
import { createAuthTestFixture } from "@/api/test-auth.fixture";
import { db, schema } from "@/lib/database/client";
import { err, ok } from "@/lib/primitives/result/results";

const client = testClient<AppType>(createApp());
const fixture = createAuthTestFixture();

const discovery: StoryblokDiscoveryResult = {
  spaces: [{ id: "12345", name: "Docs", region: "eu" }],
  space: {
    id: "12345",
    name: "Docs",
    region: "eu",
    languages: [{ code: "de", name: "German" }],
  },
  folders: [
    { id: "9", name: "Blog", slug: "blog", fullSlug: "blog", isFolder: true, updatedAt: null },
  ],
  translationExportAvailable: true,
};

function routes() {
  return client.api.orgs[":organizationSlug"]["storyblok-connections"];
}

function createBody(
  overrides: Partial<{
    displayName: string;
    spaceId: string;
    region: "ap" | "ca" | "cn" | "eu" | "us";
    folderSlugs: string[];
    accessToken: string;
    enabled: boolean;
  }> = {},
) {
  return {
    displayName: " Docs ",
    spaceId: "12345",
    region: "eu" as const,
    folderSlugs: ["/blog/", "blog", " /news "],
    accessToken: " pat-test-token ",
    enabled: false,
    ...overrides,
  };
}

describe("storyblokConnectionRoutes", () => {
  beforeAll(async () => {
    await db.$client.query("select 1");
  });

  beforeEach(() => {
    mocks.discoverStoryblokWithTokenMock.mockResolvedValue(ok(discovery));
    mocks.validateStoryblokAccessTokenMock.mockResolvedValue(ok(discovery));
    mocks.saveStoryblokPipesAccessTokenMock.mockResolvedValue(
      ok({ connected: true, needsReauthorization: false, apiKeyLast4: "oken" }),
    );
  });

  afterEach(async () => {
    vi.clearAllMocks();
    await fixture.cleanup();
  });

  it("creates, lists, reads, and deletes a connection without returning the token", async () => {
    const identity = fixture.createWorkosIdentityWithRole("admin");
    const headers = await fixture.authHeadersFor(identity);
    const organizationSlug = identity.organization.slug ?? "missing-slug";
    const auth = globalThis.__testApiAuthContext!;

    const created = await routes().$post(
      { param: { organizationSlug }, json: createBody() },
      { headers },
    );
    expect(created.status).toBe(201);
    const createdBody = await created.json();
    expect(createdBody).toMatchObject({
      storyblokConnection: {
        displayName: "Docs",
        spaceId: "12345",
        region: "eu",
        folderSlugs: ["blog", "news"],
        enabled: false,
        maskedTokenSuffix: "…oken",
        organizationId: auth.organization.localOrganizationId,
      },
    });
    if (!("storyblokConnection" in createdBody)) {
      throw new Error("expected storyblokConnection");
    }
    expect(createdBody.storyblokConnection).not.toHaveProperty("accessToken");
    expect(JSON.stringify(createdBody)).not.toContain("pat-test-token");
    expect(mocks.validateStoryblokAccessTokenMock).toHaveBeenCalledWith({
      accessToken: "pat-test-token",
      region: "eu",
      spaceId: "12345",
    });
    expect(mocks.saveStoryblokPipesAccessTokenMock).toHaveBeenCalledWith(
      expect.objectContaining({
        localOrganizationId: auth.organization.localOrganizationId,
        workosUserId: identity.user.workosUserId,
        accessToken: "pat-test-token",
      }),
    );

    const listed = await routes().$get({ param: { organizationSlug } }, { headers });
    expect(listed.status).toBe(200);
    await expect(listed.json()).resolves.toMatchObject({
      storyblokConnections: [expect.objectContaining({ id: createdBody.storyblokConnection.id })],
    });

    const fetched = await routes()[":connectionId"].$get(
      { param: { organizationSlug, connectionId: createdBody.storyblokConnection.id } },
      { headers },
    );
    expect(fetched.status).toBe(200);

    const deleted = await routes()[":connectionId"].$delete(
      { param: { organizationSlug, connectionId: createdBody.storyblokConnection.id } },
      { headers },
    );
    expect(deleted.status).toBe(204);
  });

  it("rejects discovery payloads without credentials before calling Storyblok", async () => {
    const identity = fixture.createWorkosIdentityWithRole("admin");
    const headers = await fixture.authHeadersFor(identity);
    const organizationSlug = identity.organization.slug ?? "missing-slug";

    const response = await routes().discover.$post(
      { param: { organizationSlug }, json: { region: "eu", spaceId: "12345" } },
      { headers },
    );

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({
      error: "invalid_storyblok_discover_payload",
    });
    expect(mocks.discoverStoryblokWithTokenMock).not.toHaveBeenCalled();
  });

  it("discovers a space with an inline token", async () => {
    const identity = fixture.createWorkosIdentityWithRole("developer");
    const headers = await fixture.authHeadersFor(identity);
    const organizationSlug = identity.organization.slug ?? "missing-slug";

    const response = await routes().discover.$post(
      {
        param: { organizationSlug },
        json: { region: "us", spaceId: "12345", accessToken: " pat-inline " },
      },
      { headers },
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ storyblokDiscovery: discovery });
    expect(mocks.discoverStoryblokWithTokenMock).toHaveBeenCalledWith({
      accessToken: "pat-inline",
      region: "us",
      spaceId: "12345",
    });
  });

  it("denies members without integration read or write access", async () => {
    const identity = fixture.createWorkosIdentityWithRole("member");
    const headers = await fixture.authHeadersFor(identity);
    const organizationSlug = identity.organization.slug ?? "missing-slug";
    const param = { organizationSlug };

    const list = await routes().$get({ param }, { headers });
    const discover = await routes().discover.$post(
      { param, json: { region: "eu", spaceId: "12345", accessToken: "pat" } },
      { headers },
    );
    const create = await routes().$post({ param, json: createBody() }, { headers });

    expect(list.status).toBe(403);
    expect(discover.status).toBe(403);
    expect(create.status).toBe(403);
    expect(mocks.discoverStoryblokWithTokenMock).not.toHaveBeenCalled();
    expect(mocks.validateStoryblokAccessTokenMock).not.toHaveBeenCalled();
    expect(mocks.saveStoryblokPipesAccessTokenMock).not.toHaveBeenCalled();
  });

  it("lets developers list connections but not create them", async () => {
    const identity = fixture.createWorkosIdentityWithRole("developer");
    const headers = await fixture.authHeadersFor(identity);
    const organizationSlug = identity.organization.slug ?? "missing-slug";

    const list = await routes().$get({ param: { organizationSlug } }, { headers });
    const create = await routes().$post(
      { param: { organizationSlug }, json: createBody() },
      { headers },
    );

    expect(list.status).toBe(200);
    expect(create.status).toBe(403);
    expect(mocks.saveStoryblokPipesAccessTokenMock).not.toHaveBeenCalled();
  });

  it("rejects a non-numeric space id before calling Storyblok", async () => {
    const identity = fixture.createWorkosIdentityWithRole("admin");
    const headers = await fixture.authHeadersFor(identity);
    const organizationSlug = identity.organization.slug ?? "missing-slug";

    const response = await routes().$post(
      { param: { organizationSlug }, json: createBody({ spaceId: "acme-space" }) },
      { headers },
    );

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({
      error: "invalid_storyblok_connection_payload",
    });
    expect(mocks.validateStoryblokAccessTokenMock).not.toHaveBeenCalled();
  });

  it("maps token validation failures without inserting a row", async () => {
    mocks.validateStoryblokAccessTokenMock.mockResolvedValue(
      err({
        code: "storyblok_request_failed",
        status: 401,
        message: "Invalid or expired Storyblok personal access token.",
      }),
    );
    const identity = fixture.createWorkosIdentityWithRole("admin");
    const headers = await fixture.authHeadersFor(identity);
    const organizationSlug = identity.organization.slug ?? "missing-slug";
    const auth = globalThis.__testApiAuthContext!;

    const response = await routes().$post(
      { param: { organizationSlug }, json: createBody() },
      { headers },
    );

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({
      error: "storyblok_validation_failed",
    });
    expect(mocks.saveStoryblokPipesAccessTokenMock).not.toHaveBeenCalled();
    const rows = await db
      .select({ id: schema.storyblokConnections.id })
      .from(schema.storyblokConnections)
      .where(eq(schema.storyblokConnections.organizationId, auth.organization.localOrganizationId));
    expect(rows).toEqual([]);
  });

  it("hides another workspace's connection on list, get, and delete", async () => {
    const owner = fixture.createWorkosIdentityWithRole("admin");
    const ownerHeaders = await fixture.authHeadersFor(owner);
    const ownerSlug = owner.organization.slug ?? "missing-slug";
    const created = await routes().$post(
      { param: { organizationSlug: ownerSlug }, json: createBody() },
      { headers: ownerHeaders },
    );
    const createdBody = await created.json();
    if (!("storyblokConnection" in createdBody)) {
      throw new Error("expected storyblokConnection");
    }
    const connectionId = createdBody.storyblokConnection.id;

    const stranger = fixture.createWorkosIdentityWithRole("admin");
    const strangerHeaders = await fixture.authHeadersFor(stranger);
    const strangerSlug = stranger.organization.slug ?? "missing-slug";
    const param = { organizationSlug: strangerSlug, connectionId };

    const listed = await routes().$get(
      { param: { organizationSlug: strangerSlug } },
      { headers: strangerHeaders },
    );
    expect(listed.status).toBe(200);
    await expect(listed.json()).resolves.toEqual({ storyblokConnections: [] });

    const fetched = await routes()[":connectionId"].$get({ param }, { headers: strangerHeaders });
    expect(fetched.status).toBe(404);
    await expect(fetched.json()).resolves.toMatchObject({
      error: "storyblok_connection_not_found",
    });

    const deleted = await routes()[":connectionId"].$delete(
      { param },
      { headers: strangerHeaders },
    );
    expect(deleted.status).toBe(404);

    const stillThere = await routes()[":connectionId"].$get(
      { param: { organizationSlug: ownerSlug, connectionId } },
      { headers: ownerHeaders },
    );
    expect(stillThere.status).toBe(200);
  });
});
