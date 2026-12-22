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
import { createCdnDestination } from "@/lib/ota/destinations";
import { createMemoryOtaObjectStore } from "@/lib/ota/memory-store";
import type {
  OtaActivityPage,
  OtaReleaseComparison,
  OtaReleaseHistoryPage,
} from "@/lib/ota/release-history";
import { setOtaPublicReaderForTests } from "@/lib/ota/public-check";
import {
  setHostedOtaObjectStoreForTests,
  setOtaObjectStoreFactoryForTests,
} from "@/lib/ota/release";

const { enqueueConfigurationActivityMock, hyperlabFlagMock, resolveApiAuthContextFromSessionMock } =
  vi.hoisted(() => ({
    hyperlabFlagMock: vi.fn(async () => true),
    enqueueConfigurationActivityMock: vi.fn(async (_event: { eventType: string }) => undefined),
    resolveApiAuthContextFromSessionMock: vi.fn(
      (options) =>
        globalThis.__resolveTestApiAuthContextFromSession?.(options) ??
        globalThis.__testApiAuthContext ??
        null,
    ),
  }));

vi.mock("@/lib/flags/workspace-flags", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/flags/workspace-flags")>()),
  workspaceHyperlabFlag: { run: hyperlabFlagMock },
}));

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

function releasedEvents() {
  return enqueueConfigurationActivityMock.mock.calls.filter(
    ([event]) => event.eventType === "ota_distribution_released",
  ).length;
}

function param(identity: WorkosAuthIdentity, projectId: string) {
  return {
    organizationSlug: identity.organization.slug ?? "missing-slug",
    projectId,
  };
}

async function headers(identity: WorkosAuthIdentity) {
  return { headers: await fixture.authHeadersFor(identity) };
}

/** One key with an approved French translation, so a release of `fileId` has content. */
async function seedApprovedString(input: {
  organizationId: string;
  projectId: string;
  fileId: string;
  key?: string;
  sourceText?: string;
  text?: string;
}) {
  const [key] = await db
    .insert(schema.projectTranslationKeys)
    .values({
      organizationId: input.organizationId,
      projectId: input.projectId,
      repositorySourceFileId: input.fileId,
      key: input.key ?? "greeting",
      sourceText: input.sourceText ?? "Hello",
      normalizedSourceText: (input.sourceText ?? "Hello").toLowerCase(),
    })
    .returning();
  if (!key) {
    throw new Error("expected key");
  }
  const [translation] = await db
    .insert(schema.projectTranslations)
    .values({
      organizationId: input.organizationId,
      projectId: input.projectId,
      translationKeyId: key.id,
      targetLocale: "fr-FR",
      text: input.text ?? "Bonjour",
      status: "approved",
      provenance: "manual",
    })
    .returning();
  if (!translation) {
    throw new Error("expected translation");
  }
  return { key, translation };
}

describe("otaDistributionRoutes", () => {
  beforeAll(async () => {
    await db.$client.query("select 1");
  });

  afterEach(async () => {
    setHostedOtaObjectStoreForTests(null);
    setOtaObjectStoreFactoryForTests(null);
    setOtaPublicReaderForTests(null);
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
      { param: { ...routeParam, distributionId: createdBody.distribution.id }, json: {} },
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

    const integration = await distributionsApi[":distributionId"].integration.$get(
      { param: { ...routeParam, distributionId: createdBody.distribution.id } },
      auth,
    );
    const base = `https://ota.test/${createdBody.distribution.publicHash}`;
    expect(await integration.json()).toMatchObject({
      integration: {
        baseUrl: "https://ota.test",
        hosted: true,
        manifestUrl: `${base}/manifest.json`,
        sequence: 1,
        format: "json",
        locales: [
          {
            locale: "fr-FR",
            files: [
              {
                path: "/content/fr-FR/messages.json",
                url: `${base}/content/fr-FR/messages.json`,
              },
            ],
          },
        ],
      },
    });

    const publicManifest = await app.request(
      `http://localhost/api/ota/${createdBody.distribution.publicHash}/manifest.json`,
    );
    expect(publicManifest.status).toBe(200);

    const revoked = await distributionsApi[":distributionId"].revoke.$post(
      { param: { ...routeParam, distributionId: createdBody.distribution.id } },
      auth,
    );
    expect(revoked.status).toBe(200);
    const revokedIntegration = await distributionsApi[":distributionId"].integration.$get(
      { param: { ...routeParam, distributionId: createdBody.distribution.id } },
      auth,
    );
    expect(await revokedIntegration.json()).toEqual({ integration: null });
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
    await seedApprovedString({ organizationId, projectId, fileId: file.id });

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
        json: {},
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
      { param: foreignParam, json: {} },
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
    await seedApprovedString({ organizationId, projectId, fileId: messagesFile.id });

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
      { param: distributionParam, json: {} },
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

    // A rule for a locale that is not live yet is part of the next release too.
    const rule = { param: distributionParam, json: { alias: "de-AT", target: "de-DE" } };
    const mapping = distributionsApi[":distributionId"]["language-mapping"];
    expect((await mapping.$post(rule, auth)).status).toBe(200);
    const mapped = await distributionsApi.$get({ param: routeParam }, auth);
    expect(await mapped.json()).toMatchObject({
      distributions: [{ unreleasedChanges: ["format", "locales", "files", "languageMapping"] }],
    });
    await mapping[":alias"].$delete({ param: { ...distributionParam, alias: "de-AT" } }, auth);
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

  it("saves delivery settings and refuses people who can only view the project", async () => {
    const identity = fixture.createWorkosIdentityWithRole("admin");
    const projectResponse = await fixture.createProjectViaApi(identity);
    const { project } = (await projectResponse.json()) as {
      project: { id: string; organizationId: string };
    };
    const auth = await headers(identity);
    const routeParam = param(identity, project.id);
    const [file] = await db
      .insert(schema.repositorySourceFiles)
      .values({
        organizationId: project.organizationId,
        projectId: project.id,
        sourcePath: "messages.json",
      })
      .returning();
    const created = await distributionsApi.$post(
      {
        param: routeParam,
        json: { name: "Web", fileIds: [file!.id], locales: ["fr-FR"], format: "json" },
      },
      auth,
    );
    const { distribution } = (await created.json()) as { distribution: { id: string } };
    const target = { ...routeParam, distributionId: distribution.id };
    const api = distributionsApi[":distributionId"];

    const saved = await api["language-mapping"].$post(
      { param: target, json: { alias: "fr-CA", target: "fr-FR" } },
      auth,
    );
    expect(saved.status).toBe(200);
    expect(await saved.json()).toMatchObject({
      delivery: { live: null, mappings: [{ alias: "fr-CA", status: "pending" }] },
    });
    const duplicate = await api["language-mapping"].$post(
      { param: target, json: { alias: "FR_ca", target: "fr-FR" } },
      auth,
    );
    expect(duplicate.status).toBe(409);
    expect(await duplicate.json()).toMatchObject({ error: "duplicate_alias" });

    const named = await api.locales[":locale"].$patch(
      { param: { ...target, locale: "fr-FR" }, json: { displayName: "Français" } },
      auth,
    );
    expect(named.status).toBe(200);
    // Saving the same name or rule again is not an edit.
    const logged = enqueueConfigurationActivityMock.mock.calls.length;
    await api.locales[":locale"].$patch(
      { param: { ...target, locale: "fr-FR" }, json: { displayName: "Français" } },
      auth,
    );
    const unchanged = await api["language-mapping"].$post(
      { param: target, json: { alias: "fr-CA", target: "fr-FR", replaces: "fr-CA" } },
      auth,
    );
    expect(unchanged.status).toBe(200);
    expect(enqueueConfigurationActivityMock.mock.calls).toHaveLength(logged);
    const last = await api.locales[":locale"].$patch(
      { param: { ...target, locale: "fr-FR" }, json: { enabled: false } },
      auth,
    );
    expect(await last.json()).toMatchObject({ error: "last_enabled_locale" });

    const reader = {
      ...fixture.createWorkosIdentityWithRole("member"),
      organization: identity.organization,
    };
    const readerAuth = await headers(reader);
    const [stored] = await db
      .select({ teamId: schema.projects.teamId })
      .from(schema.projects)
      .where(eq(schema.projects.id, project.id));
    await db.insert(schema.teamMemberships).values({
      teamId: stored!.teamId!,
      userId: await fixture.getLocalUserId(reader.user.workosUserId),
      role: "member",
    });
    const readable = await api.delivery.$get({ param: target }, readerAuth);
    expect(readable.status).toBe(200);
    const refused = await api["language-mapping"][":alias"].$delete(
      { param: { ...target, alias: "fr-CA" } },
      readerAuth,
    );
    expect(refused.status).toBe(403);
    const removed = await api["language-mapping"][":alias"].$delete(
      { param: { ...target, alias: "fr-CA" } },
      auth,
    );
    expect(await removed.json()).toMatchObject({
      delivery: { mappings: [], locales: [{ locale: "fr-FR", displayName: "Français" }] },
    });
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
    await seedApprovedString({ organizationId, projectId, fileId: file.id });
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
      { param: distributionParam, json: {} },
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
  it("reviews the release against the live snapshot and guards destructive publishes", async () => {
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
        { organizationId, projectId, sourcePath: "empty.json" },
      ])
      .returning();
    const [file, emptyFile] = files;
    if (!file || !emptyFile) {
      throw new Error("expected source files");
    }
    const greeting = await seedApprovedString({ organizationId, projectId, fileId: file.id });
    const cta = await seedApprovedString({
      organizationId,
      projectId,
      fileId: file.id,
      key: "cta",
      sourceText: "Buy",
      text: "Acheter",
    });
    const draft = await seedApprovedString({
      organizationId,
      projectId,
      fileId: file.id,
      key: "farewell",
      sourceText: "Bye",
      text: "Au revoir",
    });
    await db
      .update(schema.projectTranslations)
      .set({ status: "draft" })
      .where(eq(schema.projectTranslations.id, draft.translation.id));

    type Review = {
      previewId: string;
      baseline: { sequence: number } | null;
      totals: {
        publishedEntries: number;
        added: number;
        updated: number;
        removed: number;
        lostApproval: number;
        excludedNeverPublished: number;
      };
      changes: Array<{
        key: string;
        change: string;
        before: string | null;
        after: string | null;
        removalReason: string | null;
      }>;
      exclusions: Array<{ key: string; reason: string }>;
      blockers: string[];
    };
    async function review(distributionId: string): Promise<Review> {
      const response = await distributionsApi[":distributionId"].review.$get(
        { param: { ...routeParam, distributionId } },
        auth,
      );
      expect(response.status).toBe(200);
      return ((await response.json()) as { review: Review }).review;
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

    // First release: empty baseline, everything approved is added, the draft is excluded.
    const first = await review(distribution.id);
    expect(first.baseline).toBeNull();
    expect(first.blockers).toEqual([]);
    expect(first.totals).toMatchObject({ publishedEntries: 2, added: 2, removed: 0 });
    expect(first.exclusions).toEqual([
      expect.objectContaining({ key: "farewell", reason: "not_approved" }),
    ]);
    expect(await review(distribution.id)).toMatchObject({ previewId: first.previewId });

    const liveBefore = await distributionsApi[":distributionId"]["live-release"].$get(
      { param: distributionParam },
      auth,
    );
    expect(await liveBefore.json()).toEqual({ liveRelease: null });

    const released = await distributionsApi[":distributionId"].release.$post(
      { param: distributionParam, json: { previewId: first.previewId } },
      auth,
    );
    expect(released.status).toBe(201);
    const releasedBody = (await released.json()) as {
      alreadyPublished: boolean;
      receipt: { sequence: number; previewId: string; destination: unknown };
    };
    expect(releasedBody).toMatchObject({
      alreadyPublished: false,
      receipt: { sequence: 1, previewId: first.previewId, destination: { kind: "hosted" } },
    });
    expect(releasedEvents()).toBe(1);

    // Sending the same review again (a second click, a retry after a timeout) returns the live
    // release instead of publishing twice or failing with `no_changes`.
    const repeated = await distributionsApi[":distributionId"].release.$post(
      { param: distributionParam, json: { previewId: first.previewId } },
      auth,
    );
    expect(repeated.status).toBe(200);
    expect(await repeated.json()).toMatchObject({
      alreadyPublished: true,
      cachePurge: null,
      receipt: { sequence: 1, previewId: first.previewId },
    });
    expect(releasedEvents()).toBe(1);
    const liveAfter = await distributionsApi[":distributionId"]["live-release"].$get(
      { param: distributionParam },
      auth,
    );
    expect(await liveAfter.json()).toMatchObject({
      liveRelease: { sequence: 1, previewId: first.previewId },
    });

    const unchanged = await review(distribution.id);
    expect(unchanged.blockers).toEqual(["no_changes"]);
    const again = await distributionsApi[":distributionId"].release.$post(
      { param: distributionParam, json: {} },
      auth,
    );
    expect(again.status).toBe(409);
    expect(await again.json()).toMatchObject({ error: "no_changes" });

    await db
      .update(schema.projectTranslations)
      .set({ text: "Salut" })
      .where(eq(schema.projectTranslations.id, greeting.translation.id));
    // The reviewer opens this comparison, then `cta` loses approval before they publish.
    const pending = await review(distribution.id);
    await db
      .update(schema.projectTranslations)
      .set({ status: "needs_review" })
      .where(eq(schema.projectTranslations.id, cta.translation.id));

    const second = await review(distribution.id);
    expect(second.baseline?.sequence).toBe(1);
    expect(second.blockers).toEqual([]);
    expect(second.totals).toMatchObject({ updated: 1, removed: 1, lostApproval: 1 });
    expect(second.changes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          key: "greeting",
          change: "updated",
          before: "Bonjour",
          after: "Salut",
        }),
        expect.objectContaining({ key: "cta", change: "removed", removalReason: "lost_approval" }),
      ]),
    );

    // A retry of the live review still gets its release, though the draft has moved on.
    const retry = await distributionsApi[":distributionId"].release.$post(
      { param: distributionParam, json: { previewId: first.previewId } },
      auth,
    );
    expect(retry.status).toBe(200);
    expect(await retry.json()).toMatchObject({ alreadyPublished: true, receipt: { sequence: 1 } });

    // The reviewer saw the pending preview; content has moved on since.
    const stale = await distributionsApi[":distributionId"].release.$post(
      { param: distributionParam, json: { previewId: pending.previewId } },
      auth,
    );
    expect(stale.status).toBe(409);
    expect(await stale.json()).toMatchObject({
      error: "preview_stale",
      details: { previewId: second.previewId },
    });
    const current = await distributionsApi[":distributionId"].release.$post(
      { param: distributionParam, json: { previewId: second.previewId } },
      auth,
    );
    expect(current.status).toBe(201);

    // Every string lost approval while the reviewer looked at a pending edit: stale wins, so the
    // dialog reloads.
    await db
      .update(schema.projectTranslations)
      .set({ text: "Coucou" })
      .where(eq(schema.projectTranslations.id, greeting.translation.id));
    const reviewed = await review(distribution.id);
    expect(reviewed.blockers).toEqual([]);
    await db
      .update(schema.projectTranslations)
      .set({ status: "needs_review" })
      .where(eq(schema.projectTranslations.translationKeyId, greeting.key.id));
    const emptiedWhileOpen = await distributionsApi[":distributionId"].release.$post(
      { param: distributionParam, json: { previewId: reviewed.previewId } },
      auth,
    );
    expect(emptiedWhileOpen.status).toBe(409);
    expect(await emptiedWhileOpen.json()).toMatchObject({ error: "preview_stale" });
    expect((await review(distribution.id)).blockers).toEqual(["empty_release"]);

    // A release with nothing approved anywhere is refused.
    const emptyCreated = await distributionsApi.$post(
      {
        param: routeParam,
        json: { name: "Empty", fileIds: [emptyFile.id], locales: ["fr-FR"], format: "json" },
      },
      auth,
    );
    const emptyDistribution = (await emptyCreated.json()) as { distribution: { id: string } };
    expect((await review(emptyDistribution.distribution.id)).blockers).toEqual(["empty_release"]);
    const empty = await distributionsApi[":distributionId"].release.$post(
      { param: { ...routeParam, distributionId: emptyDistribution.distribution.id }, json: {} },
      auth,
    );
    expect(empty.status).toBe(409);
    expect(await empty.json()).toMatchObject({ error: "empty_release" });
  });

  it("moves a live distribution, rotates it once, and keeps a revoked one readable", async () => {
    const identity = fixture.createWorkosIdentityWithRole("admin");
    const projectResponse = await fixture.createProjectViaApi(identity);
    const { project } = (await projectResponse.json()) as {
      project: { id: string; organizationId: string };
    };
    const auth = await headers(identity);
    const routeParam = param(identity, project.id);
    const [file] = await db
      .insert(schema.repositorySourceFiles)
      .values({
        organizationId: project.organizationId,
        projectId: project.id,
        sourcePath: "messages.json",
      })
      .returning();
    const { key } = await seedApprovedString({
      organizationId: project.organizationId,
      projectId: project.id,
      fileId: file!.id,
    });
    const [member] = await db
      .select({ userId: schema.organizationMemberships.userId })
      .from(schema.organizationMemberships)
      .where(eq(schema.organizationMemberships.organizationId, project.organizationId));
    const destination = await createCdnDestination({
      organizationId: project.organizationId,
      actorUserId: member!.userId,
      name: "Own bucket",
      bucket: "own-bucket",
      region: "eu-west-1",
      publicBaseUrl: "https://cdn.test",
      accessKeyId: "AKIAIOSFODNN7EXAMPLE",
      secretAccessKey: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY",
      probe: async () => undefined,
    });
    if (!destination.ok) {
      throw new Error("expected destination");
    }
    const hosted = createMemoryOtaObjectStore();
    const custom = createMemoryOtaObjectStore();
    setHostedOtaObjectStoreForTests(hosted);
    setOtaObjectStoreFactoryForTests(() => custom);
    let servesPublicly = false;
    setOtaPublicReaderForTests(async (url) =>
      servesPublicly ? ((await custom.get(new URL(url).pathname.slice(1)))?.body ?? null) : null,
    );

    const create = async (name: string) => {
      const response = await distributionsApi.$post(
        {
          param: routeParam,
          json: { name, fileIds: [file!.id], locales: ["fr-FR"], format: "json" },
        },
        auth,
      );
      return ((await response.json()) as { distribution: { id: string; publicHash: string } })
        .distribution;
    };
    const release = (distributionId: string) =>
      distributionsApi[":distributionId"].release.$post(
        { param: { ...routeParam, distributionId }, json: {} },
        auth,
      );
    const first = await create("Control");
    const second = await create("Variant");
    const target = { ...routeParam, distributionId: first.id };
    expect((await release(first.id)).status).toBe(201);
    await db
      .update(schema.projectTranslations)
      .set({ text: "Salut" })
      .where(eq(schema.projectTranslations.translationKeyId, key.id));
    expect((await release(second.id)).status).toBe(201);

    const compared = await distributionsApi[":distributionId"].compare[":otherDistributionId"].$get(
      { param: { ...target, otherDistributionId: second.id } },
      auth,
    );
    expect(await compared.json()).toMatchObject({
      comparison: {
        differences: [{ locale: "fr-FR", key: "greeting", base: "Bonjour", other: "Salut" }],
      },
    });

    // A bucket that is written but not public changes nothing for apps.
    const move = () =>
      distributionsApi[":distributionId"].move.$post(
        { param: target, json: { destinationId: destination.value.id } },
        auth,
      );
    const refused = await move();
    expect(refused.status).toBe(409);
    expect(await refused.json()).toMatchObject({ error: "move_public_url_unverified" });
    servesPublicly = true;
    const moved = await move();
    expect(moved.status).toBe(200);
    expect(await moved.json()).toMatchObject({
      receipt: { manifestUrl: `https://cdn.test/${first.publicHash}/manifest.json` },
    });

    const impact = await distributionsApi[":distributionId"].impact.$get({ param: target }, auth);
    expect(await impact.json()).toMatchObject({
      impact: { live: { receipt: { publicHash: first.publicHash } }, experiments: [] },
    });

    const rotate = () =>
      distributionsApi[":distributionId"].rotate.$post(
        { param: target, json: { expectedHash: first.publicHash } },
        auth,
      );
    expect((await rotate()).status).toBe(200);
    const repeated = await rotate();
    expect(repeated.status).toBe(409);
    expect(await repeated.json()).toMatchObject({ error: "hash_already_rotated" });

    expect(
      (await distributionsApi[":distributionId"].revoke.$post({ param: target }, auth)).ok,
    ).toBe(true);
    const listed = (await (await distributionsApi.$get({ param: routeParam }, auth)).json()) as {
      distributions: { id: string; revokedAt: string | null; latestRelease: unknown }[];
    };
    const revoked = listed.distributions.find((item) => item.id === first.id);
    expect(revoked?.revokedAt).not.toBeNull();
    expect(revoked?.latestRelease).not.toBeNull();
    for (const response of [await move(), await rotate(), await release(first.id)]) {
      expect(response.status).toBe(409);
      expect(await response.json()).toMatchObject({ error: "revoked" });
    }
    const live = await distributionsApi[":distributionId"]["live-release"].$get(
      { param: target },
      auth,
    );
    expect(await live.json()).toEqual({ liveRelease: null });
    expect(
      (await distributionsApi[":distributionId"].cleanup.$post({ param: target }, auth)).status,
    ).toBe(200);
  });

  it("hides another project's distribution and unknown old addresses", async () => {
    const admin = fixture.createWorkosIdentityWithRole("admin");
    const first = (await (await fixture.createProjectViaApi(admin)).json()) as {
      project: { id: string; organizationId: string };
    };
    const second = (await (await fixture.createProjectViaApi(admin)).json()) as {
      project: { id: string };
    };
    const [row] = await db
      .insert(schema.otaDistributions)
      .values({
        organizationId: first.project.organizationId,
        projectId: first.project.id,
        name: "Web",
        publicHash: "c".repeat(32),
        format: "json",
      })
      .returning();
    const elsewhere = { ...param(admin, second.project.id), distributionId: row!.id };
    const auth = await headers(admin);
    const item = distributionsApi[":distributionId"];
    for (const response of [
      await item.impact.$get({ param: elsewhere }, auth),
      await item.move.$post({ param: elsewhere, json: { destinationId: null } }, auth),
      await item.cleanup.$post({ param: elsewhere }, auth),
    ]) {
      expect(response.status).toBe(404);
    }
    const missing = await item.locations[":locationId"].$delete(
      {
        param: {
          ...param(admin, first.project.id),
          distributionId: row!.id,
          locationId: "00000000-0000-4000-8000-000000000000",
        },
      },
      auth,
    );
    expect(missing.status).toBe(404);
  });

  it("lets members who can't release read the review but not publish it", async () => {
    const admin = fixture.createWorkosIdentityWithRole("admin");
    const projectResponse = await fixture.createProjectViaApi(admin);
    const projectBody = (await projectResponse.json()) as {
      project: { id: string; organizationId: string };
    };
    const projectId = projectBody.project.id;
    const organizationId = projectBody.project.organizationId;
    const routeParam = param(admin, projectId);

    const [file] = await db
      .insert(schema.repositorySourceFiles)
      .values({ organizationId, projectId, sourcePath: "messages.json" })
      .returning();
    if (!file) {
      throw new Error("expected source file");
    }
    await seedApprovedString({ organizationId, projectId, fileId: file.id });
    const created = await distributionsApi.$post(
      {
        param: routeParam,
        json: { name: "Web", fileIds: [file.id], locales: ["fr-FR"], format: "json" },
      },
      await headers(admin),
    );
    const { distribution } = (await created.json()) as { distribution: { id: string } };
    const distributionParam = { ...routeParam, distributionId: distribution.id };

    const reader = {
      ...fixture.createWorkosIdentityWithRole("member"),
      organization: admin.organization,
    };
    const readerAuth = await headers(reader);
    // Members see native projects through their team.
    const [project] = await db
      .select({ teamId: schema.projects.teamId })
      .from(schema.projects)
      .where(eq(schema.projects.id, projectId));
    if (!project?.teamId) {
      throw new Error("expected a team-scoped project");
    }
    await db.insert(schema.teamMemberships).values({
      teamId: project.teamId,
      userId: await fixture.getLocalUserId(reader.user.workosUserId),
      role: "member",
    });
    const reviewed = await distributionsApi[":distributionId"].review.$get(
      { param: distributionParam },
      readerAuth,
    );
    expect(reviewed.status).toBe(200);
    expect(await reviewed.json()).toMatchObject({ review: { totals: { added: 1 } } });

    setHostedOtaObjectStoreForTests(createMemoryOtaObjectStore());
    const released = await distributionsApi[":distributionId"].release.$post(
      { param: distributionParam, json: {} },
      readerAuth,
    );
    expect(released.status).toBe(403);
  });

  describe("history and activity", () => {
    async function setup() {
      const admin = fixture.createWorkosIdentityWithRole("admin");
      const { project } = (await (await fixture.createProjectViaApi(admin)).json()) as {
        project: { id: string; organizationId: string };
      };
      const [file] = await db
        .insert(schema.repositorySourceFiles)
        .values({
          organizationId: project.organizationId,
          projectId: project.id,
          sourcePath: "messages.json",
        })
        .returning();
      const seeded = await seedApprovedString({
        organizationId: project.organizationId,
        projectId: project.id,
        fileId: file!.id,
      });
      setHostedOtaObjectStoreForTests(createMemoryOtaObjectStore());
      const auth = await headers(admin);
      const projectParam = param(admin, project.id);
      const created = await distributionsApi.$post(
        {
          param: projectParam,
          json: { name: "Web", fileIds: [file!.id], locales: ["fr-FR"], format: "json" },
        },
        auth,
      );
      const { distribution } = (await created.json()) as { distribution: { id: string } };
      const target = { ...projectParam, distributionId: distribution.id };
      const item = distributionsApi[":distributionId"];
      async function release(text: string) {
        await db
          .update(schema.projectTranslations)
          .set({ text })
          .where(eq(schema.projectTranslations.id, seeded.translation.id));
        const response = await item.release.$post({ param: target, json: {} }, auth);
        expect(response.status).toBe(201);
      }
      async function history(query: Record<string, unknown> = {}) {
        const response = await item.releases.$get(
          { param: target, query: { limit: "20", ...query } },
          auth,
        );
        expect(response.status).toBe(200);
        return (await response.json()) as OtaReleaseHistoryPage;
      }
      async function compare(releaseId: string) {
        const response = await item.releases[":releaseId"].comparison.$get(
          { param: { ...target, releaseId } },
          auth,
        );
        expect(response.status).toBe(200);
        return ((await response.json()) as { comparison: OtaReleaseComparison }).comparison;
      }
      async function activity(query: Record<string, unknown> = {}, as = auth) {
        const response = await distributionsApi.activity.$get(
          { param: projectParam, query: { limit: "25", ...query } },
          as,
        );
        expect(response.status).toBe(200);
        return (await response.json()) as OtaActivityPage & { experimentsIncluded: boolean };
      }
      const userId = await fixture.getLocalUserId(admin.user.workosUserId);
      return {
        admin,
        auth,
        project,
        projectParam,
        target,
        item,
        userId,
        release,
        history,
        compare,
        activity,
      };
    }

    const kinds = (page: OtaActivityPage) =>
      page.activity.map((entry) =>
        entry.category === "publishing"
          ? `release ${entry.release.sequence}`
          : entry.category === "distributions"
            ? entry.kind
            : entry.eventType,
      );

    it("pages through releases and compares each with the one before it", async () => {
      const { target, item, auth, userId, release, history, compare } = await setup();
      expect(await history()).toEqual({
        releases: [],
        total: 0,
        nextCursor: null,
        publishers: [],
      });

      await release("Bonjour");
      await release("Salut");
      await release("Coucou");
      const first = await history({ limit: "2" });
      expect(first).toMatchObject({ total: 3, nextCursor: 2, publishers: [{ id: userId }] });
      expect(first.releases.map(({ sequence, isLive }) => [sequence, isLive])).toEqual([
        [3, true],
        [2, false],
      ]);
      expect(first.releases[0]).toMatchObject({
        publishedBy: { id: userId },
        changes: { added: 0, updated: 1, removed: 0, localesChanged: 1, localesTotal: 1 },
      });
      // Lists stay small however big the releases are.
      expect(first.releases[0]).not.toHaveProperty("contents");
      expect(first.releases[0]).not.toHaveProperty("manifest");
      const older = await history({ limit: "2", cursor: first.nextCursor });
      expect(older).toMatchObject({ total: 3, nextCursor: null, releases: [{ sequence: 1 }] });

      expect((await history({ publishedBy: crypto.randomUUID() })).total).toBe(0);
      expect((await history({ to: "2020-01-01T00:00:00Z" })).total).toBe(0);
      expect((await history({ from: "2020-01-01T00:00:00Z" })).total).toBe(3);

      const [, second] = first.releases;
      expect(await compare(second!.id)).toMatchObject({
        status: "ready",
        release: { sequence: 2, isLive: false },
        previous: { sequence: 1 },
        diff: {
          totals: { added: 0, updated: 1, removed: 0 },
          changes: [{ key: "greeting", locale: "fr-FR", before: "Bonjour", after: "Salut" }],
        },
      });
      const initial = older.releases[0]!;
      expect(await compare(initial.id)).toMatchObject({
        previous: null,
        diff: { changes: [{ change: "added", before: null, after: "Bonjour" }] },
      });

      await db
        .update(schema.otaReleases)
        .set({ contents: {} })
        .where(eq(schema.otaReleases.id, initial.id));
      expect(await compare(second!.id)).toMatchObject({
        status: "content_missing",
        missingSequences: [1],
        diff: null,
      });

      await item.revoke.$post({ param: target }, auth);
      expect((await history()).releases.some((entry) => entry.isLive)).toBe(false);
    });

    it("keeps history to its own project, distribution and valid queries", async () => {
      const { admin, auth, target, item, release, history } = await setup();
      await release("Bonjour");
      const releaseId = (await history()).releases[0]!.id;
      const other = (await (await fixture.createProjectViaApi(admin)).json()) as {
        project: { id: string };
      };
      const elsewhere = { ...target, projectId: other.project.id };
      const missing = { ...target, releaseId: crypto.randomUUID() };
      for (const response of [
        await item.releases.$get({ param: elsewhere, query: { limit: "20" } }, auth),
        await item.releases[":releaseId"].comparison.$get(
          { param: { ...elsewhere, releaseId } },
          auth,
        ),
        await item.releases[":releaseId"].comparison.$get({ param: missing }, auth),
      ]) {
        expect(response.status).toBe(404);
      }
      const empty = await distributionsApi.activity.$get(
        { param: param(admin, other.project.id), query: { limit: "25" } },
        auth,
      );
      expect(await empty.json()).toMatchObject({ activity: [], nextCursor: null, people: [] });
      for (const query of [{ limit: "500" }, { limit: "25", cursor: "nonsense" }]) {
        const response = await distributionsApi.activity.$get(
          { param: param(admin, target.projectId), query },
          auth,
        );
        expect(response.status).toBe(400);
      }

      // A member of the workspace who is not on the project's team.
      const outsider = {
        ...fixture.createWorkosIdentityWithRole("member"),
        organization: admin.organization,
      };
      const outsiderAuth = await headers(outsider);
      const projectParam = param(admin, target.projectId);
      const list = await distributionsApi.$get({ param: projectParam }, outsiderAuth);
      expect(list.status).toBeGreaterThanOrEqual(403);
      for (const response of [
        await distributionsApi.activity.$get(
          { param: projectParam, query: { limit: "25" } },
          outsiderAuth,
        ),
        await item.releases.$get({ param: target, query: { limit: "20" } }, outsiderAuth),
        await item.releases[":releaseId"].comparison.$get(
          { param: { ...target, releaseId } },
          outsiderAuth,
        ),
      ]) {
        expect(response.status).toBe(list.status);
      }
    });

    it("records each change once and pages the feed without gaps or repeats", async () => {
      const { auth, target, item, userId, release, activity } = await setup();
      await release("Bonjour");
      for (const name of ["Web app", "Web app"]) {
        const saved = await item.$patch({ param: target, json: { name } }, auth);
        expect(saved.status).toBe(200);
      }
      const [row] = await db
        .select({ hash: schema.otaDistributions.publicHash })
        .from(schema.otaDistributions)
        .where(eq(schema.otaDistributions.id, target.distributionId));
      await item.rotate.$post({ param: target, json: { expectedHash: row!.hash } }, auth);
      await release("Salut");
      await item.revoke.$post({ param: target }, auth);

      const everything = await activity();
      // Saving the same name twice is one change.
      expect(kinds(everything)).toEqual([
        "revoked",
        "release 2",
        "rotated",
        "updated",
        "release 1",
        "created",
      ]);
      expect(everything.activity.every((entry) => entry.actor?.id === userId)).toBe(true);
      expect(everything.activity[3]).toMatchObject({ details: { changedFields: ["name"] } });
      expect(everything.people).toMatchObject([{ id: userId }]);

      const paged: string[] = [];
      let cursor: string | null = null;
      do {
        const page: OtaActivityPage = await activity({
          limit: "2",
          ...(cursor ? { cursor } : {}),
        });
        paged.push(...page.activity.map((entry) => entry.id));
        cursor = page.nextCursor;
      } while (cursor);
      expect(paged).toEqual(everything.activity.map((entry) => entry.id));

      expect(kinds(await activity({ category: "publishing" }))).toEqual(["release 2", "release 1"]);
      expect(kinds(await activity({ actor: crypto.randomUUID() }))).toEqual([]);
      expect(kinds(await activity({ distributionId: crypto.randomUUID() }))).toEqual([]);

      // The history stays when the member who made it leaves.
      await db
        .update(schema.otaDistributionEvents)
        .set({ actorUserId: null })
        .where(eq(schema.otaDistributionEvents.distributionId, target.distributionId));
      expect((await activity({ category: "distributions" })).activity[0]?.actor).toBeNull();
    });

    it("adds experiment activity only for members who can read the activity log", async () => {
      const { admin, project, target, userId, activity } = await setup();
      const { organizationId } = project;
      const [experiment, unrelated] = await db
        .insert(schema.experiments)
        .values(
          ["Checkout copy", "Elsewhere"].map((name) => ({
            organizationId,
            name,
            seed: 1,
            endAt: new Date("2030-01-01T00:00:00Z"),
          })),
        )
        .returning();
      const [variant] = await db
        .insert(schema.experimentVariants)
        .values({ experimentId: experiment!.id, key: "treatment" })
        .returning();
      await db.insert(schema.otaExperimentBindings).values({
        organizationId,
        variantId: variant!.id,
        distributionId: target.distributionId,
      });
      await db.insert(schema.organizationActivityEvents).values(
        [experiment!, unrelated!].map(({ id }) => ({
          organizationId,
          actorKind: "user" as const,
          actorUserId: userId,
          eventType: "hyperlab_experiment_status_changed" as const,
          targetKind: "hyperlab_experiment" as const,
          targetId: id,
          payload: { previousStatus: "draft", status: "active" },
        })),
      );

      const visible = await activity({ category: "experiments" });
      expect(visible.experimentsIncluded).toBe(true);
      expect(visible.activity).toMatchObject([
        { experiment: { id: experiment!.id, name: "Checkout copy" }, status: "active" },
      ]);
      expect(kinds(await activity({ category: "experiments", limit: "1" }))).toHaveLength(1);

      hyperlabFlagMock.mockResolvedValueOnce(false);
      expect(await activity({ category: "experiments" })).toMatchObject({
        activity: [],
        experimentsIncluded: false,
      });

      const reader = {
        ...fixture.createWorkosIdentityWithRole("member"),
        organization: admin.organization,
      };
      const readerAuth = await headers(reader);
      const [row] = await db
        .select({ teamId: schema.projects.teamId })
        .from(schema.projects)
        .where(eq(schema.projects.id, project.id));
      await db.insert(schema.teamMemberships).values({
        teamId: row!.teamId!,
        userId: await fixture.getLocalUserId(reader.user.workosUserId),
        role: "member",
      });
      const limited = await activity({}, readerAuth);
      expect(limited.experimentsIncluded).toBe(false);
      expect(kinds(limited)).toEqual(["created"]);
    });
  });
});
