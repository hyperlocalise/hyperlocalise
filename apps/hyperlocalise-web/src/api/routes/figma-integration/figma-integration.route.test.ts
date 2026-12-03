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

const mocks = vi.hoisted(() => ({
  collectFigmaPageMock: vi.fn(),
  listFigmaPageLocaleStatusesMock: vi.fn(),
  startFigmaLocalizationMock: vi.fn(),
  getFigmaLocalizationStatusMock: vi.fn(),
  getCurrentFigmaPageJobMock: vi.fn(),
  generateFigmaLocalizationMock: vi.fn(),
  generateFigmaLocaleJobsMock: vi.fn(),
  pullFigmaPageLocaleContentMock: vi.fn(),
  getAccessibleFigmaProjectMock: vi.fn(),
  matchFigmaTextsToKeysMock: vi.fn(),
  searchFigmaProjectKeysMock: vi.fn(),
  getFigmaKeyTranslationsMock: vi.fn(),
  syncFigmaFrameVisualContextMock: vi.fn(),
  reconcileWorkosMembershipsForUserMock: vi.fn(),
  resolveApiAuthContextFromSessionMock: vi.fn(
    (options) =>
      globalThis.__resolveTestApiAuthContextFromSession?.(options) ??
      globalThis.__testApiAuthContext ??
      null,
  ),
}));

vi.mock("@/lib/figma/localize-file", () => ({
  collectFigmaPage: mocks.collectFigmaPageMock,
  listFigmaPageLocaleStatuses: mocks.listFigmaPageLocaleStatusesMock,
  startFigmaLocalization: mocks.startFigmaLocalizationMock,
  getFigmaLocalizationStatus: mocks.getFigmaLocalizationStatusMock,
  getCurrentFigmaPageJob: mocks.getCurrentFigmaPageJobMock,
  generateFigmaLocalization: mocks.generateFigmaLocalizationMock,
  generateFigmaLocaleJobs: mocks.generateFigmaLocaleJobsMock,
  pullFigmaPageLocaleContent: mocks.pullFigmaPageLocaleContentMock,
  getAccessibleFigmaProject: mocks.getAccessibleFigmaProjectMock,
}));

vi.mock("@/lib/figma/design-context", () => ({
  matchFigmaTextsToKeys: mocks.matchFigmaTextsToKeysMock,
  searchFigmaProjectKeys: mocks.searchFigmaProjectKeysMock,
  getFigmaKeyTranslations: mocks.getFigmaKeyTranslationsMock,
  syncFigmaFrameVisualContext: mocks.syncFigmaFrameVisualContextMock,
}));

vi.mock("@/api/auth/workos-membership-reconcile", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/api/auth/workos-membership-reconcile")>();

  return {
    ...actual,
    reconcileWorkosMembershipsForUser: mocks.reconcileWorkosMembershipsForUserMock,
  };
});

vi.mock("@/api/auth/workos-session", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/api/auth/workos-session")>();
  return {
    ...actual,
    resolveApiAuthContextFromSession: mocks.resolveApiAuthContextFromSessionMock,
  };
});

import { createApp } from "@/api/app";
import type { AppType } from "@/api/typed-app";
import { createApiKeyTestFixture } from "@/api/routes/api-key/api-key.fixture";
import { createProjectTestFixture } from "@/api/routes/project/project.fixture";
import { createFigmaConnection } from "@/lib/figma/connections";
import { db, schema } from "@/lib/database/client";
import { env } from "@/lib/env";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-request";

const client = testClient<AppType>(createApp());
const apiKeyFixture = createApiKeyTestFixture();
const projectFixture = createProjectTestFixture();

const sampleSegment = {
  key: "figma.k.01TESTSEGMENTKEY",
  nodeId: "1:2",
  regionIndex: 0,
  text: "Hello",
};

describe("figmaIntegrationRoutes", () => {
  beforeAll(async () => {
    await db.$client.query("select 1");
  });

  beforeEach(() => {
    mocks.reconcileWorkosMembershipsForUserMock.mockResolvedValue({ status: "skipped" });
  });

  afterEach(async () => {
    vi.clearAllMocks();
    await apiKeyFixture.cleanup();
    await projectFixture.cleanup();
  });

  it("returns health without auth", async () => {
    const response = await client.api.integrations.figma.health.$get();
    expect(response.status).toBe(200);
    const figmaOauthConfigured = Boolean(env.FIGMA_OAUTH_CLIENT_ID);
    await expect(response.json()).resolves.toEqual({
      ok: true,
      figmaOauthConfigured,
      ...(figmaOauthConfigured && env.FIGMA_OAUTH_CLIENT_ID
        ? { figmaOauthClientId: env.FIGMA_OAUTH_CLIENT_ID }
        : {}),
    });
  });

  it("allows Figma plugin origins on OPTIONS", async () => {
    const figmaOrigin = "https://www.figma.com";
    const allowed = await createApp().request("http://localhost/api/integrations/figma/session", {
      method: "OPTIONS",
      headers: { Origin: figmaOrigin },
    });
    expect(allowed.status).toBe(204);
    expect(allowed.headers.get("Access-Control-Allow-Origin")).toBe(figmaOrigin);
    expect(allowed.headers.get("Access-Control-Allow-Headers")?.toLowerCase()).toContain(
      "x-hyperlocalise-connection-token",
    );
    expect(allowed.headers.get("Access-Control-Allow-Headers")?.toLowerCase()).toContain(
      "x-hyperlocalise-access-token",
    );

    const denied = await createApp().request("http://localhost/api/integrations/figma/health", {
      method: "GET",
      headers: { Origin: "https://evil.example" },
    });
    expect(denied.status).toBe(200);
    expect(denied.headers.get("Access-Control-Allow-Origin")).toBeNull();
  });

  it("rejects session requests without a connection or access token", async () => {
    const response = await client.api.integrations.figma.session.$get();
    expect(response.status).toBe(401);
    const body = await response.json();
    expect(body).toMatchObject({ error: "figma_connection_token_required" });
  });

  it("rejects legacy sealed-session and bearer authentication", async () => {
    const sealed = await client.api.integrations.figma.session.$get(undefined, {
      headers: {
        "X-Hyperlocalise-Figma-Session": "sealed.session.value",
        "X-Hyperlocalise-Organization-Slug": "acme",
      },
    });
    expect(sealed.status).toBe(401);

    const bearer = await client.api.integrations.figma.session.$get(undefined, {
      headers: {
        Authorization: "Bearer sealed.session.from.bearer",
      },
    });
    expect(bearer.status).toBe(401);
  });

  it("rejects unknown connection tokens", async () => {
    const response = await client.api.integrations.figma.session.$get(undefined, {
      headers: {
        "X-Hyperlocalise-Connection-Token": "hl_figma_unknown_token_value",
      },
    });
    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toMatchObject({ error: "figma_connection_not_found" });
  });

  it("returns the workspace session and lists accessible projects", async () => {
    const identity = apiKeyFixture.createWorkosIdentityWithRole("admin");
    await apiKeyFixture.authHeadersFor(identity);
    const auth = globalThis.__testApiAuthContext!;
    const organizationId = auth.organization.localOrganizationId;

    const { apiKey } = await apiKeyFixture.createOwnedApiKey(identity, {
      name: "Figma session key",
    });
    const projectResponse = await projectFixture.createProjectViaApi(identity);
    const projectBody = (await projectResponse.json()) as { project: { id: string } };

    const created = await createFigmaConnection({
      organizationId,
      userId: auth.user.localUserId,
      displayName: "Figma session",
      apiKeyId: apiKey.id,
    });

    const response = await client.api.integrations.figma.session.$get(undefined, {
      headers: {
        "X-Hyperlocalise-Connection-Token": created.connectionToken,
      },
    });

    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      session: { projects: Array<{ id: string }>; connection: { id: string } };
    };
    expect(body.session.projects.map((project) => project.id)).toContain(projectBody.project.id);
    expect(body.session.connection.id).toBe(created.connection.id);
  });

  it("rejects session when the backing API key was revoked", async () => {
    const identity = apiKeyFixture.createWorkosIdentityWithRole("admin");
    await apiKeyFixture.authHeadersFor(identity);
    const auth = globalThis.__testApiAuthContext!;
    const organizationId = auth.organization.localOrganizationId;

    const { apiKey } = await apiKeyFixture.createOwnedApiKey(identity, {
      name: "Figma revoked key",
    });
    const created = await createFigmaConnection({
      organizationId,
      userId: auth.user.localUserId,
      displayName: "Figma revoked",
      apiKeyId: apiKey.id,
    });

    await db
      .update(schema.organizationApiKeys)
      .set({ revokedAt: new Date() })
      .where(eq(schema.organizationApiKeys.id, apiKey.id));

    const response = await client.api.integrations.figma.session.$get(undefined, {
      headers: {
        "X-Hyperlocalise-Connection-Token": created.connectionToken,
      },
    });

    expect(response.status).toBe(401);
    const body = await response.json();
    expect(body).toMatchObject({ error: "figma_api_key_not_found" });
  });

  it("rejects session when the backing API key is missing required permissions", async () => {
    const identity = apiKeyFixture.createWorkosIdentityWithRole("admin");
    await apiKeyFixture.authHeadersFor(identity);
    const auth = globalThis.__testApiAuthContext!;
    const organizationId = auth.organization.localOrganizationId;

    const { apiKey } = await apiKeyFixture.createOwnedApiKey(identity, {
      name: "Figma scoped key",
    });
    const created = await createFigmaConnection({
      organizationId,
      userId: auth.user.localUserId,
      displayName: "Figma scoped",
      apiKeyId: apiKey.id,
    });

    await db
      .update(schema.organizationApiKeys)
      .set({ permissions: ["files:read", "jobs:read"] })
      .where(eq(schema.organizationApiKeys.id, apiKey.id));

    const response = await client.api.integrations.figma.session.$get(undefined, {
      headers: {
        "X-Hyperlocalise-Connection-Token": created.connectionToken,
      },
    });

    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toMatchObject({
      error: "figma_api_key_missing_permissions",
    });
  });

  it("lists org projects on session without binding a connection to one", async () => {
    const identity = apiKeyFixture.createWorkosIdentityWithRole("admin");
    await apiKeyFixture.authHeadersFor(identity);
    const auth = globalThis.__testApiAuthContext!;
    const organizationId = auth.organization.localOrganizationId;

    const { apiKey } = await apiKeyFixture.createOwnedApiKey(identity, {
      name: "Figma unbound key",
    });
    const projectResponse = await projectFixture.createProjectViaApi(identity);
    const projectBody = (await projectResponse.json()) as {
      project: { id: string; name: string };
    };

    const created = await createFigmaConnection({
      organizationId,
      userId: auth.user.localUserId,
      displayName: "Figma unbound",
      apiKeyId: apiKey.id,
    });

    const response = await client.api.integrations.figma.session.$get(undefined, {
      headers: {
        "X-Hyperlocalise-Connection-Token": created.connectionToken,
      },
    });

    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      session: {
        projects: Array<{ id: string; name: string }>;
      };
    };
    expect(body.session.projects.map((project) => project.id)).toContain(projectBody.project.id);
  });

  it("collects a page file without creating a job", async () => {
    const identity = apiKeyFixture.createWorkosIdentityWithRole("admin");
    await apiKeyFixture.authHeadersFor(identity);
    const auth = globalThis.__testApiAuthContext!;
    const organizationId = auth.organization.localOrganizationId;

    const { apiKey } = await apiKeyFixture.createOwnedApiKey(identity, {
      name: "Figma collect key",
    });
    const projectResponse = await projectFixture.createProjectViaApi(identity);
    const projectBody = (await projectResponse.json()) as { project: { id: string } };

    const created = await createFigmaConnection({
      organizationId,
      userId: auth.user.localUserId,
      displayName: "Figma collect",
      apiKeyId: apiKey.id,
    });

    mocks.collectFigmaPageMock.mockResolvedValue({
      projectId: projectBody.project.id,
      sourceFileId: "file_collected",
      sourcePath: "figma/files/file-key/page-id.json",
      segmentCount: 3,
    });

    const response = await client.api.integrations.figma.collect.$post(
      {
        json: {
          projectId: projectBody.project.id,
          fileKey: "file-key",
          pageId: "page-id",
          segments: [sampleSegment],
        },
      },
      {
        headers: {
          "X-Hyperlocalise-Connection-Token": created.connectionToken,
        },
      },
    );

    expect(response.status).toBe(201);
    await expect(response.json()).resolves.toEqual({
      projectId: projectBody.project.id,
      sourceFileId: "file_collected",
      sourcePath: "figma/files/file-key/page-id.json",
      segmentCount: 3,
    });
    expect(mocks.collectFigmaPageMock).toHaveBeenCalledWith(
      expect.objectContaining({
        apiKeyId: apiKey.id,
        fileKey: "file-key",
        pageId: "page-id",
      }),
    );
    expect(mocks.startFigmaLocalizationMock).not.toHaveBeenCalled();
  });

  it("passes string context, limits, labels and keep-approved through collect", async () => {
    const identity = apiKeyFixture.createWorkosIdentityWithRole("admin");
    await apiKeyFixture.authHeadersFor(identity);
    const auth = globalThis.__testApiAuthContext!;
    const { apiKey } = await apiKeyFixture.createOwnedApiKey(identity, {
      name: "Figma collect metadata key",
    });
    const projectResponse = await projectFixture.createProjectViaApi(identity);
    const projectBody = (await projectResponse.json()) as { project: { id: string } };
    const created = await createFigmaConnection({
      organizationId: auth.organization.localOrganizationId,
      userId: auth.user.localUserId,
      displayName: "Figma collect metadata",
      apiKeyId: apiKey.id,
    });
    mocks.collectFigmaPageMock.mockResolvedValue({
      projectId: projectBody.project.id,
      sourceFileId: "file_collected",
      sourcePath: "figma/files/file-key/page-id.json",
      segmentCount: 1,
    });
    const headers = { "X-Hyperlocalise-Connection-Token": created.connectionToken };
    const segment = { ...sampleSegment, context: "Checkout › Payment", maxLength: 24 };

    const response = await client.api.integrations.figma.collect.$post(
      {
        json: {
          projectId: projectBody.project.id,
          fileKey: "file-key",
          pageId: "page-id",
          segments: [segment],
          tags: ["checkout", "release-12"],
          keepApprovedTranslations: true,
        },
      },
      { headers },
    );

    expect(response.status).toBe(201);
    expect(mocks.collectFigmaPageMock).toHaveBeenCalledWith(
      expect.objectContaining({
        segments: [expect.objectContaining({ context: "Checkout › Payment", maxLength: 24 })],
        tags: ["checkout", "release-12"],
        keepApprovedTranslations: true,
      }),
    );

    const invalid = await client.api.integrations.figma.collect.$post(
      {
        json: {
          projectId: projectBody.project.id,
          fileKey: "file-key",
          pageId: "page-id",
          segments: [sampleSegment],
          tags: ["not a label!"],
        },
      },
      { headers },
    );
    expect(invalid.status).toBe(400);
  });

  it("lists locale status from collected pages and jobs", async () => {
    const identity = apiKeyFixture.createWorkosIdentityWithRole("admin");
    await apiKeyFixture.authHeadersFor(identity);
    const auth = globalThis.__testApiAuthContext!;
    const organizationId = auth.organization.localOrganizationId;

    const { apiKey } = await apiKeyFixture.createOwnedApiKey(identity, {
      name: "Figma locales key",
    });
    const projectResponse = await projectFixture.createProjectViaApi(identity);
    const projectBody = (await projectResponse.json()) as { project: { id: string } };

    const created = await createFigmaConnection({
      organizationId,
      userId: auth.user.localUserId,
      displayName: "Figma locales",
      apiKeyId: apiKey.id,
    });

    mocks.listFigmaPageLocaleStatusesMock.mockResolvedValue({
      locales: [
        {
          locale: "en",
          isSource: true,
          pages: [{ pageId: "page-id", status: "succeeded" }],
        },
      ],
      pages: [
        {
          pageId: "page-id",
          sourcePath: "figma/files/file-key/page-id.json",
          sourceFileId: "file_collected",
          segmentCount: 3,
        },
      ],
    });

    const response = await client.api.integrations.figma.locales.$get(
      {
        query: {
          fileKey: "file-key",
          pageIds: "page-id",
          projectId: projectBody.project.id,
        },
      },
      {
        headers: {
          "X-Hyperlocalise-Connection-Token": created.connectionToken,
        },
      },
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      locales: expect.any(Array),
      pages: expect.any(Array),
    });
    expect(mocks.listFigmaPageLocaleStatusesMock).toHaveBeenCalledWith(
      expect.objectContaining({
        fileKey: "file-key",
        pageIds: ["page-id"],
      }),
    );
  });

  it("creates a job when the connection token is valid and projectId is supplied", async () => {
    const identity = apiKeyFixture.createWorkosIdentityWithRole("admin");
    await apiKeyFixture.authHeadersFor(identity);
    const auth = globalThis.__testApiAuthContext!;
    const organizationId = auth.organization.localOrganizationId;

    const { apiKey } = await apiKeyFixture.createOwnedApiKey(identity, {
      name: "Figma jobs key",
    });
    const projectResponse = await projectFixture.createProjectViaApi(identity);
    const projectBody = (await projectResponse.json()) as { project: { id: string } };

    const created = await createFigmaConnection({
      organizationId,
      userId: auth.user.localUserId,
      displayName: "Figma jobs",
      apiKeyId: apiKey.id,
    });

    mocks.getAccessibleFigmaProjectMock.mockResolvedValue({
      id: projectBody.project.id,
      name: "Test project",
      source: "native",
      sourceLocale: "en-US",
      targetLocales: ["fr-FR", "de-DE"],
    });

    mocks.startFigmaLocalizationMock.mockResolvedValue({
      jobId: "job_created",
      generated: false,
      projectId: projectBody.project.id,
      sourcePath: "figma/file-key/page-id.json",
    });

    const response = await client.api.integrations.figma.jobs.$post(
      {
        json: {
          projectId: projectBody.project.id,
          fileKey: "file-key",
          pageId: "page-id",
          targetLocales: ["fr-FR"],
          generate: false,
          segments: [sampleSegment],
        },
      },
      {
        headers: {
          "X-Hyperlocalise-Connection-Token": created.connectionToken,
        },
      },
    );

    expect(response.status).toBe(201);
    await expect(response.json()).resolves.toEqual({
      job: {
        jobId: "job_created",
        generated: false,
        projectId: projectBody.project.id,
        sourcePath: "figma/file-key/page-id.json",
      },
    });
    expect(mocks.startFigmaLocalizationMock).toHaveBeenCalledWith(
      expect.objectContaining({
        generate: false,
        projectId: projectBody.project.id,
        fileKey: "file-key",
        pageId: "page-id",
      }),
    );
  });

  it("generates a new-locale job from the collected page when segments are omitted", async () => {
    const identity = apiKeyFixture.createWorkosIdentityWithRole("admin");
    await apiKeyFixture.authHeadersFor(identity);
    const auth = globalThis.__testApiAuthContext!;
    const organizationId = auth.organization.localOrganizationId;

    const { apiKey } = await apiKeyFixture.createOwnedApiKey(identity, {
      name: "Figma generate key",
    });
    const projectResponse = await projectFixture.createProjectViaApi(identity);
    const projectBody = (await projectResponse.json()) as { project: { id: string } };

    const created = await createFigmaConnection({
      organizationId,
      userId: auth.user.localUserId,
      displayName: "Figma generate",
      apiKeyId: apiKey.id,
    });

    mocks.getAccessibleFigmaProjectMock.mockResolvedValue({
      id: projectBody.project.id,
      name: "Test project",
      source: "native",
      sourceLocale: "en-US",
      targetLocales: ["fr-FR", "de-DE"],
    });

    mocks.generateFigmaLocaleJobsMock.mockResolvedValue({
      jobId: "job_generated",
      generated: true,
      projectId: projectBody.project.id,
      sourcePath: "figma/files/file-key/page-id.json",
    });

    const response = await client.api.integrations.figma.jobs.$post(
      {
        json: {
          projectId: projectBody.project.id,
          fileKey: "file-key",
          pageId: "page-id",
          targetLocales: ["vi"],
          generate: true,
        },
      },
      {
        headers: {
          "X-Hyperlocalise-Connection-Token": created.connectionToken,
        },
      },
    );

    expect(response.status).toBe(201);
    await expect(response.json()).resolves.toEqual({
      job: {
        jobId: "job_generated",
        generated: true,
        projectId: projectBody.project.id,
        sourcePath: "figma/files/file-key/page-id.json",
      },
    });
    expect(mocks.startFigmaLocalizationMock).not.toHaveBeenCalled();
    expect(mocks.generateFigmaLocaleJobsMock).toHaveBeenCalledWith(
      expect.objectContaining({
        projectId: projectBody.project.id,
        fileKey: "file-key",
        pageId: "page-id",
        targetLocales: ["vi"],
      }),
    );
  });

  it("rejects job creation without projectId", async () => {
    const identity = apiKeyFixture.createWorkosIdentityWithRole("admin");
    await apiKeyFixture.authHeadersFor(identity);
    const auth = globalThis.__testApiAuthContext!;
    const organizationId = auth.organization.localOrganizationId;

    const { apiKey } = await apiKeyFixture.createOwnedApiKey(identity, {
      name: "Figma unbound jobs key",
    });

    const created = await createFigmaConnection({
      organizationId,
      userId: auth.user.localUserId,
      displayName: "Figma unbound jobs",
      apiKeyId: apiKey.id,
    });

    const response = await client.api.integrations.figma.jobs.$post(
      {
        json: {
          fileKey: "file-key",
          pageId: "page-id",
          generate: true,
          segments: [sampleSegment],
        } as never,
      },
      {
        headers: {
          "X-Hyperlocalise-Connection-Token": created.connectionToken,
        },
      },
    );

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({ error: "invalid_figma_job_payload" });
  });

  it("pulls translations for a project", async () => {
    const identity = apiKeyFixture.createWorkosIdentityWithRole("admin");
    await apiKeyFixture.authHeadersFor(identity);
    const auth = globalThis.__testApiAuthContext!;
    const organizationId = auth.organization.localOrganizationId;

    const { apiKey } = await apiKeyFixture.createOwnedApiKey(identity, {
      name: "Figma pull key",
    });
    const projectResponse = await projectFixture.createProjectViaApi(identity);
    const projectBody = (await projectResponse.json()) as { project: { id: string } };

    const created = await createFigmaConnection({
      organizationId,
      userId: auth.user.localUserId,
      displayName: "Figma pull",
      apiKeyId: apiKey.id,
    });

    mocks.pullFigmaPageLocaleContentMock.mockResolvedValue({
      kind: "job",
      translations: {
        jobId: "job_pull",
        status: "completed",
        translationsByLocale: { "fr-FR": { [sampleSegment.key]: "Bonjour" } },
      },
    });

    const response = await client.api.integrations.figma.translations.$get(
      {
        query: {
          projectId: projectBody.project.id,
          fileKey: "file-key",
          pageId: "page-id",
        },
      },
      {
        headers: {
          "X-Hyperlocalise-Connection-Token": created.connectionToken,
        },
      },
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      translations: {
        jobId: "job_pull",
        status: "completed",
        translationsByLocale: { "fr-FR": { [sampleSegment.key]: "Bonjour" } },
      },
    });
  });

  it("pulls source page content when locale matches project source", async () => {
    const identity = apiKeyFixture.createWorkosIdentityWithRole("admin");
    await apiKeyFixture.authHeadersFor(identity);
    const auth = globalThis.__testApiAuthContext!;
    const organizationId = auth.organization.localOrganizationId;

    const { apiKey } = await apiKeyFixture.createOwnedApiKey(identity, {
      name: "Figma source pull key",
    });
    const projectResponse = await projectFixture.createProjectViaApi(identity);
    const projectBody = (await projectResponse.json()) as { project: { id: string } };

    const created = await createFigmaConnection({
      organizationId,
      userId: auth.user.localUserId,
      displayName: "Figma source pull",
      apiKeyId: apiKey.id,
    });

    mocks.pullFigmaPageLocaleContentMock.mockResolvedValue({
      kind: "source",
      sourcePage: {
        locale: "en-US",
        sourcePath: "figma/files/file-key/page-1.json",
        needsReupload: false,
        entries: [{ key: sampleSegment.key, source: "Hello", knownTexts: ["Hola"] }],
      },
    });

    const response = await client.api.integrations.figma.translations.$get(
      {
        query: {
          projectId: projectBody.project.id,
          fileKey: "file-key",
          pageId: "page-id",
          locale: "en-US",
        },
      },
      {
        headers: {
          "X-Hyperlocalise-Connection-Token": created.connectionToken,
        },
      },
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      sourcePage: {
        locale: "en-US",
        sourcePath: "figma/files/file-key/page-1.json",
        needsReupload: false,
        entries: [{ key: sampleSegment.key, source: "Hello", knownTexts: ["Hola"] }],
      },
    });
  });

  it("updates lastUsedAt on the Figma connection after a successful request", async () => {
    const identity = apiKeyFixture.createWorkosIdentityWithRole("admin");
    await apiKeyFixture.authHeadersFor(identity);
    const auth = globalThis.__testApiAuthContext!;
    const organizationId = auth.organization.localOrganizationId;

    const { apiKey } = await apiKeyFixture.createOwnedApiKey(identity, {
      name: "Figma usage key",
    });
    await projectFixture.createProjectViaApi(identity);

    const created = await createFigmaConnection({
      organizationId,
      userId: auth.user.localUserId,
      displayName: "Figma usage",
      apiKeyId: apiKey.id,
    });

    const [untouched] = await db
      .select({ lastUsedAt: schema.figmaConnections.lastUsedAt })
      .from(schema.figmaConnections)
      .where(eq(schema.figmaConnections.id, created.connection.id));
    expect(untouched?.lastUsedAt).toBeNull();

    await client.api.integrations.figma.session.$get(undefined, {
      headers: {
        "X-Hyperlocalise-Connection-Token": created.connectionToken,
      },
    });

    const [touched] = await db
      .select({ lastUsedAt: schema.figmaConnections.lastUsedAt })
      .from(schema.figmaConnections)
      .where(eq(schema.figmaConnections.id, created.connection.id));
    expect(touched?.lastUsedAt).toBeInstanceOf(Date);
  });

  it("rejects disabled connections", async () => {
    const identity = apiKeyFixture.createWorkosIdentityWithRole("admin");
    const headers = await apiKeyFixture.authHeadersFor(identity);
    const auth = globalThis.__testApiAuthContext!;
    const organizationId = auth.organization.localOrganizationId;
    const organizationSlug = identity.organization.slug ?? "missing-slug";

    const { apiKey } = await apiKeyFixture.createOwnedApiKey(identity, {
      name: "Figma disabled key",
    });
    await projectFixture.createProjectViaApi(identity);

    const created = await createFigmaConnection({
      organizationId,
      userId: auth.user.localUserId,
      displayName: "Figma disabled",
      apiKeyId: apiKey.id,
    });

    const disableResponse = await client.api.orgs[":organizationSlug"]["figma-connections"][
      ":connectionId"
    ].$patch(
      {
        param: { organizationSlug, connectionId: created.connection.id },
        json: { enabled: false },
      },
      { headers },
    );
    expect(disableResponse.status).toBe(200);

    const response = await client.api.integrations.figma.session.$get(undefined, {
      headers: {
        "X-Hyperlocalise-Connection-Token": created.connectionToken,
      },
    });
    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toMatchObject({ error: "figma_connection_disabled" });
  });

  describe("design context", () => {
    const keyId = "6f1c1f9e-8a7b-4c39-9d1f-3a8f2b1c0d11";

    async function createConnection(name: string) {
      const identity = apiKeyFixture.createWorkosIdentityWithRole("admin");
      await apiKeyFixture.authHeadersFor(identity);
      const auth = globalThis.__testApiAuthContext!;
      const { apiKey } = await apiKeyFixture.createOwnedApiKey(identity, { name });
      const projectResponse = await projectFixture.createProjectViaApi(identity);
      const projectBody = (await projectResponse.json()) as { project: { id: string } };
      const created = await createFigmaConnection({
        organizationId: auth.organization.localOrganizationId,
        userId: auth.user.localUserId,
        displayName: name,
        apiKeyId: apiKey.id,
      });
      return {
        projectId: projectBody.project.id,
        headers: { "X-Hyperlocalise-Connection-Token": created.connectionToken },
      };
    }

    it("matches Figma text layers to project keys", async () => {
      const { projectId, headers } = await createConnection("Figma match");
      const match = {
        nodeId: "1:2",
        matchedBy: "source_text",
        key: {
          id: keyId,
          key: "checkout.title",
          sourcePath: "en.json",
          sourceText: "Checkout",
          maxLength: 20,
        },
        candidates: [],
      };
      mocks.matchFigmaTextsToKeysMock.mockResolvedValue([match]);

      const response = await client.api.integrations.figma.keys.match.$post(
        { json: { projectId, texts: [{ nodeId: "1:2", text: "Checkout", layerName: "Title" }] } },
        { headers },
      );

      expect(response.status).toBe(200);
      await expect(response.json()).resolves.toEqual({ matches: [match] });
      expect(mocks.matchFigmaTextsToKeysMock).toHaveBeenCalledWith(
        expect.objectContaining({
          projectId,
          texts: [{ nodeId: "1:2", text: "Checkout", layerName: "Title" }],
        }),
      );
    });

    it("searches keys and returns key translations", async () => {
      const { projectId, headers } = await createConnection("Figma search");
      mocks.searchFigmaProjectKeysMock.mockResolvedValue([]);
      mocks.getFigmaKeyTranslationsMock.mockResolvedValue([
        { keyId, text: "Paiement", status: "approved", maxLength: 10, sourceText: "Checkout" },
      ]);

      const search = await client.api.integrations.figma.keys.search.$get(
        { query: { projectId, q: "checkout" } },
        { headers },
      );
      expect(search.status).toBe(200);
      await expect(search.json()).resolves.toEqual({ keys: [] });

      const translations = await client.api.integrations.figma.keys.translations.$post(
        { json: { projectId, locale: "fr-FR", keyIds: [keyId] } },
        { headers },
      );
      expect(translations.status).toBe(200);
      await expect(translations.json()).resolves.toMatchObject({
        translations: [{ keyId, text: "Paiement" }],
      });
    });

    it("syncs a frame as visual context", async () => {
      const { projectId, headers } = await createConnection("Figma sync");
      mocks.syncFigmaFrameVisualContextMock.mockResolvedValue({
        screenshotId: "shot-1",
        boundCount: 1,
        skippedCount: 0,
        replacedFrame: false,
      });

      const response = await client.api.integrations.figma["visual-context"].$post(
        {
          json: {
            projectId,
            fileKey: "FILE",
            nodeId: "1:2",
            name: "Checkout",
            figmaUrl: "https://www.figma.com/design/FILE/App?node-id=1-2",
            contentType: "image/png",
            imageBase64: "iVBORw0KGgo=",
            bindings: [
              { translationKeyId: keyId, marker: { left: 10, top: 10, width: 20, height: 5 } },
            ],
          },
        },
        { headers },
      );

      expect(response.status).toBe(201);
      await expect(response.json()).resolves.toEqual({
        visualContext: {
          screenshotId: "shot-1",
          boundCount: 1,
          skippedCount: 0,
          replacedFrame: false,
        },
      });
      expect(mocks.syncFigmaFrameVisualContextMock).toHaveBeenCalledWith(
        expect.objectContaining({ projectId, contentType: "image/png", nodeId: "1:2" }),
      );
    });

    it("rejects frame sync with a non-Figma link or an out-of-frame marker", async () => {
      const { projectId, headers } = await createConnection("Figma sync invalid");
      const base = {
        projectId,
        fileKey: "FILE",
        nodeId: "1:2",
        contentType: "image/png" as const,
        imageBase64: "iVBORw0KGgo=",
      };

      const badUrl = await client.api.integrations.figma["visual-context"].$post(
        {
          json: {
            ...base,
            figmaUrl: "https://evil.example/design",
            bindings: [{ translationKeyId: keyId, marker: null }],
          },
        },
        { headers },
      );
      expect(badUrl.status).toBe(400);

      const badMarker = await client.api.integrations.figma["visual-context"].$post(
        {
          json: {
            ...base,
            figmaUrl: "https://www.figma.com/design/FILE",
            bindings: [
              { translationKeyId: keyId, marker: { left: 90, top: 0, width: 20, height: 5 } },
            ],
          },
        },
        { headers },
      );
      expect(badMarker.status).toBe(400);
      expect(mocks.syncFigmaFrameVisualContextMock).not.toHaveBeenCalled();
    });

    it("passes go-svc key errors through to the plugin", async () => {
      const { projectId, headers } = await createConnection("Figma sync missing key");
      mocks.syncFigmaFrameVisualContextMock.mockRejectedValue(
        new GoSvcClientError({
          code: "translation_key_not_found",
          message: "One or more keys are not in this project",
          status: 404,
        }),
      );

      const response = await client.api.integrations.figma["visual-context"].$post(
        {
          json: {
            projectId,
            fileKey: "FILE",
            nodeId: "1:2",
            figmaUrl: "https://www.figma.com/design/FILE",
            contentType: "image/png",
            imageBase64: "iVBORw0KGgo=",
            bindings: [{ translationKeyId: keyId, marker: null }],
          },
        },
        { headers },
      );
      expect(response.status).toBe(404);
      await expect(response.json()).resolves.toMatchObject({ error: "translation_key_not_found" });
    });
  });
});
