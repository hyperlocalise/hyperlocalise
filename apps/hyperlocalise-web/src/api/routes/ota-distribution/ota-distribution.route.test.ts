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
import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";

import { app } from "@/api/app";
import type { WorkosAuthIdentity } from "@/api/auth/workos";
import { createProjectTestFixture } from "@/api/routes/project/project.fixture";
import type { AppType } from "@/api/typed-app";
import { db, schema } from "@/lib/database/client";
import { createMemoryOtaObjectStore } from "@/lib/ota/memory-store";
import { setHostedOtaObjectStoreForTests } from "@/lib/ota/release";

const { enqueueConfigurationActivityMock, resolveApiAuthContextFromSessionMock } = vi.hoisted(
  () => ({
    enqueueConfigurationActivityMock: vi.fn(async (_event: { eventType: string }) => undefined),
    resolveApiAuthContextFromSessionMock: vi.fn(
      (options) =>
        globalThis.__resolveTestApiAuthContextFromSession?.(options) ??
        globalThis.__testApiAuthContext ??
        null,
    ),
  }),
);

vi.mock("@/lib/activity-log/configuration-events", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/activity-log/configuration-events")>()),
  enqueueConfigurationActivity: enqueueConfigurationActivityMock,
}));

vi.mock("@/api/auth/workos-session", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/api/auth/workos-session")>();
  return { ...actual, resolveApiAuthContextFromSession: resolveApiAuthContextFromSessionMock };
});

const client = testClient<AppType>(app);
const fixture = createProjectTestFixture();
const distributionsApi =
  client.api.orgs[":organizationSlug"].projects[":projectId"]["ota-distributions"];

function param(identity: WorkosAuthIdentity, projectId: string) {
  return {
    organizationSlug: identity.organization.slug ?? "missing-slug",
    projectId,
  };
}

async function headers(identity: WorkosAuthIdentity) {
  return { headers: await fixture.authHeadersFor(identity) };
}

describe("otaDistributionRoutes", () => {
  beforeAll(async () => {
    await db.$client.query("select 1");
  });

  afterEach(async () => {
    setHostedOtaObjectStoreForTests(null);
    vi.clearAllMocks();
    await fixture.cleanup();
  });

  it("creates, releases, and revokes a hosted distribution", async () => {
    const identity = fixture.createWorkosIdentityWithRole("admin");
    const projectResponse = await fixture.createProjectViaApi(identity);
    const projectBody = (await projectResponse.json()) as {
      project: { id: string; organizationId: string };
    };
    const projectId = projectBody.project.id;
    const organizationId = projectBody.project.organizationId;
    const auth = await headers(identity);
    const routeParam = param(identity, projectId);

    const [file] = await db
      .insert(schema.repositorySourceFiles)
      .values({
        organizationId,
        projectId,
        sourcePath: "messages.json",
      })
      .returning();
    if (!file) {
      throw new Error("expected source file");
    }
    const [key] = await db
      .insert(schema.projectTranslationKeys)
      .values({
        organizationId,
        projectId,
        repositorySourceFileId: file.id,
        key: "greeting",
        sourceText: "Hello",
        normalizedSourceText: "hello",
      })
      .returning();
    if (!key) {
      throw new Error("expected key");
    }
    await db.insert(schema.projectTranslations).values({
      organizationId,
      projectId,
      translationKeyId: key.id,
      targetLocale: "fr-FR",
      text: "Bonjour",
      status: "approved",
      provenance: "manual",
    });

    const created = await distributionsApi.$post(
      {
        param: routeParam,
        json: {
          name: "Web",
          fileIds: [file.id],
          locales: ["fr-FR"],
          format: "json",
        },
      },
      auth,
    );
    expect(created.status).toBe(201);
    const createdBody = (await created.json()) as {
      distribution: {
        id: string;
        publicHash: string;
        destinationName: string | null;
        manifestUrl: string | null;
      };
    };
    expect(createdBody.distribution.destinationName).toBe("Hyperlocalise CDN");
    expect(createdBody.distribution.manifestUrl).toBeNull();

    const listed = await distributionsApi.$get({ param: routeParam }, auth);
    expect(listed.status).toBe(200);
    const listBody = (await listed.json()) as { distributions: Array<{ id: string }> };
    expect(listBody.distributions).toHaveLength(1);

    const store = createMemoryOtaObjectStore();
    setHostedOtaObjectStoreForTests(store);

    const released = await distributionsApi[":distributionId"].release.$post(
      { param: { ...routeParam, distributionId: createdBody.distribution.id } },
      auth,
    );
    expect(released.status).toBe(201);
    expect(await store.get(`${createdBody.distribution.publicHash}/manifest.json`)).not.toBeNull();

    const listedAfterRelease = await distributionsApi.$get({ param: routeParam }, auth);
    const listedAfterReleaseBody = (await listedAfterRelease.json()) as {
      distributions: Array<{ manifestUrl: string | null }>;
    };
    expect(listedAfterReleaseBody.distributions[0]?.manifestUrl).toBe(
      `https://ota.test/${createdBody.distribution.publicHash}/manifest.json`,
    );

    const publicManifest = await app.request(
      `http://localhost/api/ota/${createdBody.distribution.publicHash}/manifest.json`,
    );
    expect(publicManifest.status).toBe(200);

    const revoked = await distributionsApi[":distributionId"].revoke.$post(
      { param: { ...routeParam, distributionId: createdBody.distribution.id } },
      auth,
    );
    expect(revoked.status).toBe(200);
    expect(enqueueConfigurationActivityMock.mock.calls.map(([event]) => event.eventType)).toEqual(
      expect.arrayContaining([
        "ota_distribution_created",
        "ota_distribution_released",
        "ota_distribution_revoked",
      ]),
    );
    const missing = await app.request(
      `http://localhost/api/ota/${createdBody.distribution.publicHash}/manifest.json`,
    );
    expect(missing.status).toBe(404);
  });

  it("releases and serves from Postgres when hosted object storage is not configured", async () => {
    const identity = fixture.createWorkosIdentityWithRole("admin");
    const projectResponse = await fixture.createProjectViaApi(identity);
    const projectBody = (await projectResponse.json()) as {
      project: { id: string; organizationId: string };
    };
    const projectId = projectBody.project.id;
    const organizationId = projectBody.project.organizationId;
    const auth = await headers(identity);

    const [file] = await db
      .insert(schema.repositorySourceFiles)
      .values({
        organizationId,
        projectId,
        sourcePath: "messages.json",
      })
      .returning();
    if (!file) {
      throw new Error("expected source file");
    }

    const created = await distributionsApi.$post(
      {
        param: param(identity, projectId),
        json: {
          name: "Web",
          fileIds: [file.id],
          locales: ["fr-FR"],
          format: "json",
        },
      },
      auth,
    );
    expect(created.status).toBe(201);
    const createdBody = (await created.json()) as {
      distribution: { id: string; publicHash: string };
    };

    const released = await distributionsApi[":distributionId"].release.$post(
      {
        param: {
          ...param(identity, projectId),
          distributionId: createdBody.distribution.id,
        },
      },
      auth,
    );
    expect(released.status).toBe(201);

    const publicManifest = await app.request(
      `http://localhost/api/ota/${createdBody.distribution.publicHash}/manifest.json`,
    );
    expect(publicManifest.status).toBe(200);
    const manifest = (await publicManifest.json()) as { schema_version: number };
    expect(manifest.schema_version).toBe(1);
  });

  it("does not rotate or revoke a distribution that belongs to another project", async () => {
    const identity = fixture.createWorkosIdentityWithRole("developer");
    const auth = await headers(identity);
    const ownedProjectResponse = await fixture.createProjectViaApi(identity);
    const otherProjectResponse = await fixture.createProjectViaApi(identity, {
      name: "Other native project",
    });
    const ownedProject = (await ownedProjectResponse.json()) as {
      project: { id: string; organizationId: string };
    };
    const otherProject = (await otherProjectResponse.json()) as {
      project: { id: string; organizationId: string };
    };

    const [file] = await db
      .insert(schema.repositorySourceFiles)
      .values({
        organizationId: otherProject.project.organizationId,
        projectId: otherProject.project.id,
        sourcePath: "messages.json",
      })
      .returning();
    if (!file) {
      throw new Error("expected source file");
    }

    const created = await distributionsApi.$post(
      {
        param: param(identity, otherProject.project.id),
        json: {
          name: "Mobile",
          fileIds: [file.id],
          locales: ["fr-FR"],
          format: "json",
        },
      },
      auth,
    );
    expect(created.status).toBe(201);
    const createdBody = (await created.json()) as {
      distribution: { id: string; publicHash: string; revokedAt: string | null };
    };

    const foreignParam = {
      ...param(identity, ownedProject.project.id),
      distributionId: createdBody.distribution.id,
    };
    const rotated = await distributionsApi[":distributionId"].rotate.$post(
      { param: foreignParam },
      auth,
    );
    expect(rotated.status).toBe(404);

    const revoked = await distributionsApi[":distributionId"].revoke.$post(
      { param: foreignParam },
      auth,
    );
    expect(revoked.status).toBe(404);

    const listed = await distributionsApi.$get(
      { param: param(identity, otherProject.project.id) },
      auth,
    );
    expect(listed.status).toBe(200);
    const listBody = (await listed.json()) as {
      distributions: Array<{ id: string; publicHash: string; revokedAt: string | null }>;
    };
    expect(listBody.distributions).toEqual([
      expect.objectContaining({
        id: createdBody.distribution.id,
        publicHash: createdBody.distribution.publicHash,
        revokedAt: null,
      }),
    ]);
  });
  it("saves edited settings without publishing or changing the live snapshot", async () => {
    const identity = fixture.createWorkosIdentityWithRole("admin");
    const projectResponse = await fixture.createProjectViaApi(identity);
    const projectBody = (await projectResponse.json()) as {
      project: { id: string; organizationId: string };
    };
    const projectId = projectBody.project.id;
    const organizationId = projectBody.project.organizationId;
    const auth = await headers(identity);
    const routeParam = param(identity, projectId);

    const files = await db
      .insert(schema.repositorySourceFiles)
      .values([
        { organizationId, projectId, sourcePath: "messages.json" },
        { organizationId, projectId, sourcePath: "checkout.json" },
      ])
      .returning();
    const [messagesFile, checkoutFile] = files;
    if (!messagesFile || !checkoutFile) {
      throw new Error("expected source files");
    }

    const created = await distributionsApi.$post(
      {
        param: routeParam,
        json: { name: "Web", fileIds: [messagesFile.id], locales: ["fr-FR"], format: "json" },
      },
      auth,
    );
    expect(created.status).toBe(201);
    const { distribution } = (await created.json()) as {
      distribution: { id: string; publicHash: string; unreleasedChanges: string[] };
    };
    expect(distribution.unreleasedChanges).toEqual([]);
    const distributionParam = { ...routeParam, distributionId: distribution.id };

    const store = createMemoryOtaObjectStore();
    setHostedOtaObjectStoreForTests(store);
    const released = await distributionsApi[":distributionId"].release.$post(
      { param: distributionParam },
      auth,
    );
    expect(released.status).toBe(201);
    const manifestKey = `${distribution.publicHash}/manifest.json`;
    const liveManifest = await store.get(manifestKey);
    expect(liveManifest).not.toBeNull();
    const releasesBefore = await db
      .select()
      .from(schema.otaReleases)
      .where(eq(schema.otaReleases.distributionId, distribution.id));
    expect(releasesBefore).toHaveLength(1);

    const patched = await distributionsApi[":distributionId"].$patch(
      {
        param: distributionParam,
        json: {
          name: "Web app",
          format: "android_xml",
          fileIds: [messagesFile.id, checkoutFile.id],
          locales: ["fr-FR", "de-DE"],
        },
      },
      auth,
    );
    expect(patched.status).toBe(200);
    const patchedBody = (await patched.json()) as {
      distribution: {
        name: string;
        format: string;
        unreleasedChanges: string[];
        latestRelease: {
          published: { format: string; locales: string[]; files: string[] };
        } | null;
      };
    };
    expect(patchedBody.distribution.name).toBe("Web app");
    expect(patchedBody.distribution.format).toBe("android_xml");
    expect(patchedBody.distribution.unreleasedChanges).toEqual(["format", "locales", "files"]);
    expect(patchedBody.distribution.latestRelease?.published).toEqual({
      format: "json",
      locales: ["fr-FR"],
      files: ["/messages.json"],
    });

    // Editing publishes nothing: same release rows, same objects at the live hash.
    const releasesAfter = await db
      .select()
      .from(schema.otaReleases)
      .where(eq(schema.otaReleases.distributionId, distribution.id));
    expect(releasesAfter).toEqual(releasesBefore);
    expect(await store.get(manifestKey)).toEqual(liveManifest);
    const publicManifest = await app.request(`http://localhost/api/ota/${manifestKey}`);
    expect(publicManifest.status).toBe(200);
    expect(await publicManifest.json()).toMatchObject({
      format: "json",
      languages: ["fr-FR"],
      files: ["/messages.json"],
    });

    const listed = await distributionsApi.$get({ param: routeParam }, auth);
    const listBody = (await listed.json()) as {
      distributions: Array<{ id: string; unreleasedChanges: string[] }>;
    };
    expect(listBody.distributions[0]?.unreleasedChanges).toEqual(["format", "locales", "files"]);

    const renamedOnly = await distributionsApi[":distributionId"].$patch(
      {
        param: distributionParam,
        json: { format: "json", fileIds: [messagesFile.id], locales: ["fr-FR"] },
      },
      auth,
    );
    const renamedOnlyBody = (await renamedOnly.json()) as {
      distribution: { unreleasedChanges: string[] };
    };
    expect(renamedOnlyBody.distribution.unreleasedChanges).toEqual([]);
  });

  it("refuses to move a live distribution to another destination in settings", async () => {
    const identity = fixture.createWorkosIdentityWithRole("admin");
    const projectResponse = await fixture.createProjectViaApi(identity);
    const projectBody = (await projectResponse.json()) as {
      project: { id: string; organizationId: string };
    };
    const projectId = projectBody.project.id;
    const organizationId = projectBody.project.organizationId;
    const auth = await headers(identity);
    const routeParam = param(identity, projectId);

    const [file] = await db
      .insert(schema.repositorySourceFiles)
      .values({ organizationId, projectId, sourcePath: "messages.json" })
      .returning();
    if (!file) {
      throw new Error("expected source file");
    }
    const created = await distributionsApi.$post(
      {
        param: routeParam,
        json: { name: "Web", fileIds: [file.id], locales: ["fr-FR"], format: "json" },
      },
      auth,
    );
    const { distribution } = (await created.json()) as { distribution: { id: string } };
    const distributionParam = { ...routeParam, distributionId: distribution.id };

    setHostedOtaObjectStoreForTests(createMemoryOtaObjectStore());
    const released = await distributionsApi[":distributionId"].release.$post(
      { param: distributionParam },
      auth,
    );
    expect(released.status).toBe(201);

    const moved = await distributionsApi[":distributionId"].$patch(
      {
        param: distributionParam,
        json: { destinationId: "00000000-0000-4000-8000-000000000000" },
      },
      auth,
    );
    expect(moved.status).toBe(409);
    expect(await moved.json()).toMatchObject({ error: "destination_change_requires_migration" });

    const unchanged = await distributionsApi[":distributionId"].$patch(
      { param: distributionParam, json: { destinationId: null } },
      auth,
    );
    expect(unchanged.status).toBe(200);
  });
});
