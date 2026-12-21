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

import { eq, sql } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";

import { createProjectTestFixture } from "@/api/routes/project/project.fixture";
import { db, schema } from "@/lib/database/client";
import { isOk } from "@/lib/primitives/result/results";

import { createMemoryOtaObjectStore } from "./memory-store";
import { createCdnDestination } from "./destinations";
import {
  loadOtaLiveReleaseReceipt,
  publishOtaDistributionRelease,
  revokeOtaDistributionAndPurge,
  rotateOtaDistributionHash,
  setHostedOtaObjectStoreForTests,
  setOtaObjectStoreFactoryForTests,
} from "./release";
import { prepareOtaRelease } from "./release-review";
import type { OtaObjectStore } from "./store";
import { hostedOtaPublicBaseUrl } from "./urls";
import { otaDistributionWriter } from "./writer";

const fixture = createProjectTestFixture();

beforeAll(async () => {
  await db.$client.query("select 1");
});

afterEach(async () => {
  vi.restoreAllMocks();
  setHostedOtaObjectStoreForTests(null);
  setOtaObjectStoreFactoryForTests(null);
  await fixture.cleanup();
});

describe("publishOtaDistributionRelease", () => {
  it("writes a snapshot under the public hash, then 404s after revoke", async () => {
    const { organization, user, project } = await fixture.createStoredProjectFixture();
    const store = createMemoryOtaObjectStore();
    setHostedOtaObjectStoreForTests(store);

    const [file] = await db
      .insert(schema.repositorySourceFiles)
      .values({
        organizationId: organization.id,
        projectId: project.id,
        sourcePath: "messages.json",
      })
      .returning();
    if (!file) {
      throw new Error("expected source file");
    }

    const [key] = await db
      .insert(schema.projectTranslationKeys)
      .values({
        organizationId: organization.id,
        projectId: project.id,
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
      organizationId: organization.id,
      projectId: project.id,
      translationKeyId: key.id,
      targetLocale: "fr-FR",
      text: "Bonjour",
      status: "approved",
      provenance: "manual",
    });

    const created = await otaDistributionWriter.create({
      projectId: project.id,
      name: "Web",
      fileIds: [file.id],
      locales: ["fr-FR"],
      format: "json",
      actorUserId: user.id,
    });
    expect(isOk(created)).toBe(true);
    if (!isOk(created)) {
      return;
    }

    const published = await publishOtaDistributionRelease({
      distributionId: created.value.id,
      actorUserId: user.id,
    });
    expect(isOk(published)).toBe(true);
    if (!isOk(published)) {
      return;
    }

    const manifest = await store.get(`${created.value.publicHash}/manifest.json`);
    expect(manifest).not.toBeNull();
    const parsed = JSON.parse(manifest!.body.toString("utf8")) as {
      timestamp: number;
      files: string[];
    };
    expect(parsed.files).toEqual(["/messages.json"]);
    expect(published.value.release.manifest.timestamp).toBe(parsed.timestamp);
    // Tests run without OTA_CLOUDFRONT_DISTRIBUTION_ID, so the hosted cache is not purged and
    // the caller hears about it.
    expect(published.value.cachePurge).toBe("not_configured");

    const content = await store.get(`${created.value.publicHash}/content/fr-FR/messages.json`);
    expect(JSON.parse(content!.body.toString("utf8"))).toEqual({ greeting: "Bonjour" });

    const rotated = await rotateOtaDistributionHash({
      distributionId: created.value.id,
      actorUserId: user.id,
    });
    expect(isOk(rotated)).toBe(true);
    if (isOk(rotated)) {
      expect(await store.get(`${created.value.publicHash}/manifest.json`)).toBeNull();
      expect(
        await store.get(`${rotated.value.distribution.publicHash}/manifest.json`),
      ).not.toBeNull();
    }

    await db
      .update(schema.projectTranslations)
      .set({ text: "Salut" })
      .where(eq(schema.projectTranslations.translationKeyId, key.id));

    const rotatedAgain = await rotateOtaDistributionHash({
      distributionId: created.value.id,
      actorUserId: user.id,
    });
    expect(isOk(rotatedAgain)).toBe(true);
    if (!isOk(rotatedAgain)) {
      return;
    }
    const frozenManifest = await store.get(
      `${rotatedAgain.value.distribution.publicHash}/manifest.json`,
    );
    expect(JSON.parse(frozenManifest!.body.toString("utf8")).timestamp).toBe(parsed.timestamp);
    const frozenContent = await store.get(
      `${rotatedAgain.value.distribution.publicHash}/content/fr-FR/messages.json`,
    );
    expect(JSON.parse(frozenContent!.body.toString("utf8"))).toEqual({ greeting: "Bonjour" });
    if (isOk(rotated)) {
      expect(await store.get(`${rotated.value.distribution.publicHash}/manifest.json`)).toBeNull();
    }

    const revoked = await revokeOtaDistributionAndPurge({
      distributionId: created.value.id,
      actorUserId: user.id,
    });
    expect(isOk(revoked)).toBe(true);
    expect(
      await store.get(`${rotatedAgain.value.distribution.publicHash}/manifest.json`),
    ).toBeNull();
  });

  it("writes custom-destination releases to that bucket URL, not the hosted origin", async () => {
    const { organization, user, project } = await fixture.createStoredProjectFixture();
    const store = createMemoryOtaObjectStore();
    setOtaObjectStoreFactoryForTests(() => store);

    const destination = await createCdnDestination({
      organizationId: organization.id,
      actorUserId: user.id,
      name: "Acme CDN",
      bucket: "acme-ota-prod",
      region: "eu-west-1",
      publicBaseUrl: "https://cdn.acme.test",
      accessKeyId: "AKIAIOSFODNN7EXAMPLE",
      secretAccessKey: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY",
      probe: async () => undefined,
    });
    expect(isOk(destination)).toBe(true);
    if (!isOk(destination)) {
      return;
    }

    const [file] = await db
      .insert(schema.repositorySourceFiles)
      .values({
        organizationId: organization.id,
        projectId: project.id,
        sourcePath: "messages.json",
      })
      .returning();
    if (!file) {
      throw new Error("expected source file");
    }
    const [key] = await db
      .insert(schema.projectTranslationKeys)
      .values({
        organizationId: organization.id,
        projectId: project.id,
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
      organizationId: organization.id,
      projectId: project.id,
      translationKeyId: key.id,
      targetLocale: "fr-FR",
      text: "Bonjour",
      status: "approved",
      provenance: "manual",
    });

    const created = await otaDistributionWriter.create({
      projectId: project.id,
      name: "Mobile",
      fileIds: [file.id],
      locales: ["fr-FR"],
      format: "json",
      destinationId: destination.value.id,
      actorUserId: user.id,
    });
    expect(isOk(created)).toBe(true);
    if (!isOk(created)) {
      return;
    }

    const published = await publishOtaDistributionRelease({
      distributionId: created.value.id,
      actorUserId: user.id,
    });
    expect(isOk(published)).toBe(true);
    if (!isOk(published)) {
      return;
    }
    expect(published.value.manifestUrl).toBe(
      `https://cdn.acme.test/${created.value.publicHash}/manifest.json`,
    );
    expect(published.value.cachePurge).toBe("customer_cdn");
    expect(await store.get(`${created.value.publicHash}/manifest.json`)).not.toBeNull();
  });
});

describe("publishing a reviewed release", () => {
  async function seed(options: { custom?: boolean } = {}) {
    const { organization, user, project } = await fixture.createStoredProjectFixture();
    let destinationId: string | null = null;
    if (options.custom) {
      const destination = await createCdnDestination({
        organizationId: organization.id,
        actorUserId: user.id,
        name: "Acme CDN",
        bucket: "acme-ota-prod",
        region: "eu-west-1",
        publicBaseUrl: "https://cdn.acme.test",
        accessKeyId: "AKIAIOSFODNN7EXAMPLE",
        secretAccessKey: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY",
        probe: async () => undefined,
      });
      if (!isOk(destination)) {
        throw new Error("expected destination");
      }
      destinationId = destination.value.id;
    }
    const [file] = await db
      .insert(schema.repositorySourceFiles)
      .values({
        organizationId: organization.id,
        projectId: project.id,
        sourcePath: "messages.json",
      })
      .returning();
    if (!file) {
      throw new Error("expected source file");
    }
    const [key] = await db
      .insert(schema.projectTranslationKeys)
      .values({
        organizationId: organization.id,
        projectId: project.id,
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
      organizationId: organization.id,
      projectId: project.id,
      translationKeyId: key.id,
      targetLocale: "fr-FR",
      text: "Bonjour",
      status: "approved",
      provenance: "manual",
    });
    const created = await otaDistributionWriter.create({
      projectId: project.id,
      name: "Web",
      fileIds: [file.id],
      locales: ["fr-FR"],
      format: "json",
      destinationId,
      actorUserId: user.id,
    });
    if (!isOk(created)) {
      throw new Error("expected distribution");
    }
    const distribution = created.value;

    async function previewId() {
      const [row] = await db
        .select()
        .from(schema.otaDistributions)
        .where(eq(schema.otaDistributions.id, distribution.id));
      const prepared = await prepareOtaRelease(row!);
      if (!isOk(prepared)) {
        throw new Error("expected review");
      }
      return prepared.value.review.previewId;
    }
    async function editTranslation(text: string) {
      await db
        .update(schema.projectTranslations)
        .set({ text })
        .where(eq(schema.projectTranslations.translationKeyId, key!.id));
    }
    async function releaseCount() {
      const rows = await db
        .select({ id: schema.otaReleases.id })
        .from(schema.otaReleases)
        .where(eq(schema.otaReleases.distributionId, distribution.id));
      return rows.length;
    }
    async function liveReceipt() {
      const [row] = await db
        .select()
        .from(schema.otaDistributions)
        .where(eq(schema.otaDistributions.id, distribution.id));
      return loadOtaLiveReleaseReceipt(row!);
    }
    return { user, distribution, previewId, editTranslation, releaseCount, liveReceipt };
  }

  function failingStore(): OtaObjectStore {
    return {
      ...createMemoryOtaObjectStore(),
      async put() {
        throw new Error("AccessDenied");
      },
    };
  }

  for (const custom of [false, true]) {
    const where = custom ? "custom storage" : "the hosted CDN";

    it(`publishes first and later releases to ${where} with a receipt`, async () => {
      const store = createMemoryOtaObjectStore();
      setHostedOtaObjectStoreForTests(store);
      setOtaObjectStoreFactoryForTests(() => store);
      const seeded = await seed({ custom });
      const baseUrl = custom ? "https://cdn.acme.test" : hostedOtaPublicBaseUrl();
      const hash = seeded.distribution.publicHash;
      expect(await seeded.liveReceipt()).toBeNull();

      const firstPreview = await seeded.previewId();
      const first = await publishOtaDistributionRelease({
        distributionId: seeded.distribution.id,
        actorUserId: seeded.user.id,
        expectedPreviewId: firstPreview,
      });
      if (!isOk(first)) {
        throw new Error(`expected a release, got ${first.error.code}`);
      }
      expect(first.value.alreadyPublished).toBe(false);
      // The upload landed; the cache refresh is reported apart from it. Tests run without a
      // CloudFront distribution, so hosted releases always carry the delayed-refresh warning.
      expect(first.value.cachePurge).toBe(custom ? "customer_cdn" : "not_configured");
      expect(first.value.receipt).toMatchObject({
        sequence: 1,
        previewId: firstPreview,
        destination: custom ? { kind: "custom", name: "Acme CDN" } : { kind: "hosted" },
        publicHash: hash,
        manifestUrl: `${baseUrl}/${hash}/manifest.json`,
        exampleContentUrl: `${baseUrl}/${hash}/content/fr-FR/messages.json`,
        timestamp: first.value.release.manifest.timestamp,
      });
      expect(await store.get(`${hash}/content/fr-FR/messages.json`)).not.toBeNull();
      expect(await seeded.liveReceipt()).toEqual(first.value.receipt);

      await seeded.editTranslation("Salut");
      const secondPreview = await seeded.previewId();
      expect(secondPreview).not.toBe(firstPreview);
      const second = await publishOtaDistributionRelease({
        distributionId: seeded.distribution.id,
        actorUserId: seeded.user.id,
        expectedPreviewId: secondPreview,
      });
      if (!isOk(second)) {
        throw new Error(`expected a release, got ${second.error.code}`);
      }
      expect(second.value.receipt).toMatchObject({ sequence: 2, previewId: secondPreview });
      const content = await store.get(`${hash}/content/fr-FR/messages.json`);
      expect(JSON.parse(content!.body.toString("utf8"))).toEqual({ greeting: "Salut" });
    });

    it(`keeps the last live release on ${where} when the upload fails`, async () => {
      const store = createMemoryOtaObjectStore();
      let target: OtaObjectStore = store;
      const proxy: OtaObjectStore = {
        put: (input) => target.put(input),
        get: (key) => target.get(key),
        listPrefix: (prefix) => target.listPrefix(prefix),
        deletePrefix: (prefix) => target.deletePrefix(prefix),
      };
      setHostedOtaObjectStoreForTests(proxy);
      setOtaObjectStoreFactoryForTests(() => proxy);
      const seeded = await seed({ custom });

      // A first release that fails leaves the distribution unpublished.
      target = failingStore();
      const failedFirst = await publishOtaDistributionRelease({
        distributionId: seeded.distribution.id,
        actorUserId: seeded.user.id,
        expectedPreviewId: await seeded.previewId(),
      });
      expect(failedFirst).toMatchObject({ ok: false, error: { code: "publish_failed" } });
      expect(await seeded.releaseCount()).toBe(0);
      expect(await seeded.liveReceipt()).toBeNull();

      target = store;
      const first = await publishOtaDistributionRelease({
        distributionId: seeded.distribution.id,
        actorUserId: seeded.user.id,
        expectedPreviewId: await seeded.previewId(),
      });
      expect(isOk(first)).toBe(true);

      // A later release that fails leaves the first one live.
      await seeded.editTranslation("Salut");
      target = failingStore();
      const failedSecond = await publishOtaDistributionRelease({
        distributionId: seeded.distribution.id,
        actorUserId: seeded.user.id,
        expectedPreviewId: await seeded.previewId(),
      });
      expect(failedSecond).toMatchObject({ ok: false, error: { code: "publish_failed" } });
      expect(await seeded.releaseCount()).toBe(1);
      expect(await seeded.liveReceipt()).toMatchObject({ sequence: 1 });
    });
  }

  it("refuses a review the content or destination moved on from", async () => {
    setHostedOtaObjectStoreForTests(createMemoryOtaObjectStore());
    setOtaObjectStoreFactoryForTests(() => createMemoryOtaObjectStore());
    const seeded = await seed();
    const reviewed = await seeded.previewId();

    await seeded.editTranslation("Salut");
    const staleContent = await publishOtaDistributionRelease({
      distributionId: seeded.distribution.id,
      actorUserId: seeded.user.id,
      expectedPreviewId: reviewed,
    });
    expect(staleContent).toMatchObject({
      ok: false,
      error: { code: "preview_stale", previewId: await seeded.previewId() },
    });

    // Same content, another destination: the reviewer approved the hosted CDN, not this bucket.
    const reviewedHosted = await seeded.previewId();
    const destination = await createCdnDestination({
      organizationId: seeded.distribution.organizationId,
      actorUserId: seeded.user.id,
      name: "Acme CDN",
      bucket: "acme-ota-prod",
      region: "eu-west-1",
      publicBaseUrl: "https://cdn.acme.test",
      accessKeyId: "AKIAIOSFODNN7EXAMPLE",
      secretAccessKey: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY",
      probe: async () => undefined,
    });
    if (!isOk(destination)) {
      throw new Error("expected destination");
    }
    const moved = await otaDistributionWriter.update({
      distributionId: seeded.distribution.id,
      actorUserId: seeded.user.id,
      destinationId: destination.value.id,
    });
    expect(isOk(moved)).toBe(true);
    const staleDestination = await publishOtaDistributionRelease({
      distributionId: seeded.distribution.id,
      actorUserId: seeded.user.id,
      expectedPreviewId: reviewedHosted,
    });
    expect(staleDestination).toMatchObject({ ok: false, error: { code: "preview_stale" } });

    // Same destination id, new bucket: the files would land somewhere the reviewer never saw.
    const reviewedBucket = await seeded.previewId();
    await db
      .update(schema.organizationCdnDestinations)
      .set({ bucket: "acme-ota-staging", publicBaseUrl: "https://staging-cdn.acme.test" })
      .where(eq(schema.organizationCdnDestinations.id, destination.value.id));
    const staleBucket = await publishOtaDistributionRelease({
      distributionId: seeded.distribution.id,
      actorUserId: seeded.user.id,
      expectedPreviewId: reviewedBucket,
    });
    expect(staleBucket).toMatchObject({ ok: false, error: { code: "preview_stale" } });
    expect(await seeded.releaseCount()).toBe(0);
  });

  it("returns the live release for a retry even after the draft moved on", async () => {
    setHostedOtaObjectStoreForTests(createMemoryOtaObjectStore());
    const seeded = await seed();
    const previewId = await seeded.previewId();
    const first = await publishOtaDistributionRelease({
      distributionId: seeded.distribution.id,
      actorUserId: seeded.user.id,
      expectedPreviewId: previewId,
    });
    expect(isOk(first)).toBe(true);

    // The answer was lost, and someone edited the draft before the reviewer retried.
    await seeded.editTranslation("Salut");
    const retried = await publishOtaDistributionRelease({
      distributionId: seeded.distribution.id,
      actorUserId: seeded.user.id,
      expectedPreviewId: previewId,
    });
    if (!isOk(retried)) {
      throw new Error(`expected the live release, got ${retried.error.code}`);
    }
    expect(retried.value).toMatchObject({ alreadyPublished: true, receipt: { sequence: 1 } });
    expect(await seeded.releaseCount()).toBe(1);
  });

  it("puts the previous files back when writing the live files stops part way", async () => {
    const store = createMemoryOtaObjectStore();
    let failLiveManifest = false;
    const flaky: OtaObjectStore = {
      ...store,
      async put(input) {
        // Staging succeeds; the live manifest, written last, fails after the content changed.
        if (
          failLiveManifest &&
          !input.key.startsWith("_staging/") &&
          input.key.endsWith("manifest.json")
        ) {
          throw new Error("SlowDown");
        }
        return store.put(input);
      },
    };
    setHostedOtaObjectStoreForTests(flaky);
    const seeded = await seed();
    const hash = seeded.distribution.publicHash;
    const first = await publishOtaDistributionRelease({
      distributionId: seeded.distribution.id,
      actorUserId: seeded.user.id,
      expectedPreviewId: await seeded.previewId(),
    });
    if (!isOk(first)) {
      throw new Error("expected a release");
    }
    const liveManifest = (await store.get(`${hash}/manifest.json`))!.body.toString("utf8");

    await seeded.editTranslation("Salut");
    failLiveManifest = true;
    const failed = await publishOtaDistributionRelease({
      distributionId: seeded.distribution.id,
      actorUserId: seeded.user.id,
      expectedPreviewId: await seeded.previewId(),
    });
    expect(failed).toMatchObject({ ok: false, error: { code: "publish_failed" } });
    expect(await seeded.releaseCount()).toBe(1);
    // The content file was overwritten, then put back; the manifest never changed.
    const content = await store.get(`${hash}/content/fr-FR/messages.json`);
    expect(JSON.parse(content!.body.toString("utf8"))).toEqual({ greeting: "Bonjour" });
    expect((await store.get(`${hash}/manifest.json`))!.body.toString("utf8")).toBe(liveManifest);
    // Nothing is left under the staging prefix.
    expect([...store.snapshot().keys()].filter((key) => key.startsWith("_staging/"))).toEqual([]);
  });

  it("never lets a publish that lost the race overwrite the files of the one that won", async () => {
    const store = createMemoryOtaObjectStore();
    let gatedPrefix: string | null = null;
    let openGate: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => (openGate = resolve));
    const gated: OtaObjectStore = {
      ...store,
      async put(input) {
        if (input.key.startsWith("_staging/")) {
          const prefix = input.key.split("/").slice(0, 2).join("/");
          gatedPrefix ??= prefix;
          if (prefix === gatedPrefix) {
            await gate;
          }
        }
        return store.put(input);
      },
    };
    setOtaObjectStoreFactoryForTests(() => gated);
    const seeded = await seed({ custom: true });
    const hash = seeded.distribution.publicHash;

    // A is reviewed and starts uploading "Bonjour", then stalls.
    const slow = publishOtaDistributionRelease({
      distributionId: seeded.distribution.id,
      actorUserId: seeded.user.id,
      expectedPreviewId: await seeded.previewId(),
    });
    await vi.waitFor(() => expect(gatedPrefix).not.toBeNull());

    // Meanwhile B publishes newer content and goes live.
    await seeded.editTranslation("Salut");
    const fast = await publishOtaDistributionRelease({
      distributionId: seeded.distribution.id,
      actorUserId: seeded.user.id,
      expectedPreviewId: await seeded.previewId(),
    });
    expect(isOk(fast)).toBe(true);

    openGate();
    expect(await slow).toMatchObject({ ok: false, error: { code: "preview_stale" } });
    expect(await seeded.releaseCount()).toBe(1);
    const content = await store.get(`${hash}/content/fr-FR/messages.json`);
    expect(JSON.parse(content!.body.toString("utf8"))).toEqual({ greeting: "Salut" });
  });

  it("lands a review once, however many times it is sent", async () => {
    setHostedOtaObjectStoreForTests(createMemoryOtaObjectStore());
    const seeded = await seed();
    const previewId = await seeded.previewId();
    const publish = () =>
      publishOtaDistributionRelease({
        distributionId: seeded.distribution.id,
        actorUserId: seeded.user.id,
        expectedPreviewId: previewId,
      });

    // A double click: both requests start before either finishes.
    const [one, two] = await Promise.all([publish(), publish()]);
    if (!isOk(one) || !isOk(two)) {
      throw new Error("expected both requests to settle on the release");
    }
    expect([one.value, two.value].filter((published) => published.alreadyPublished)).toHaveLength(
      1,
    );
    expect(one.value.receipt.releaseId).toBe(two.value.receipt.releaseId);
    expect(await seeded.releaseCount()).toBe(1);

    // A retry after a lost answer gets the same receipt, with no cache status to report.
    const retried = await publish();
    if (!isOk(retried)) {
      throw new Error(`expected the live release, got ${retried.error.code}`);
    }
    expect(retried.value).toMatchObject({ alreadyPublished: true, cachePurge: null });
    expect(retried.value.receipt.releaseId).toBe(one.value.receipt.releaseId);
    expect(await seeded.releaseCount()).toBe(1);
    // Reconciling after a timeout finds the reviewed release live.
    expect((await seeded.liveReceipt())?.previewId).toBe(previewId);
  });

  describe("when the database fails after the live files were written", () => {
    async function liveGreeting(store: OtaObjectStore, hash: string) {
      const content = await store.get(`${hash}/content/fr-FR/messages.json`);
      return content
        ? (JSON.parse(content.body.toString("utf8")) as { greeting: string }).greeting
        : null;
    }

    async function publishReviewed(seeded: Awaited<ReturnType<typeof seed>>) {
      return publishOtaDistributionRelease({
        distributionId: seeded.distribution.id,
        actorUserId: seeded.user.id,
        expectedPreviewId: await seeded.previewId(),
      });
    }

    const failures = {
      "recording the release": () => {
        vi.spyOn(otaDistributionWriter, "release").mockImplementationOnce(async (input) => {
          await input.db!.execute(sql`select 1 / 0`);
          throw new Error("unreachable");
        });
      },
      "the commit": () => {
        const transaction = db.transaction.bind(db);
        vi.spyOn(db, "transaction").mockImplementationOnce((run, config) =>
          transaction(async (tx) => {
            await run(tx);
            throw new Error("commit failed");
          }, config),
        );
      },
    };

    for (const [step, fail] of Object.entries(failures)) {
      it(`puts the files apps had back after ${step} fails`, async () => {
        const store = createMemoryOtaObjectStore();
        setHostedOtaObjectStoreForTests(store);
        const seeded = await seed();
        const hash = seeded.distribution.publicHash;

        fail();
        await expect(publishReviewed(seeded)).rejects.toThrow();
        expect(await seeded.releaseCount()).toBe(0);
        expect([...store.snapshot().keys()]).toEqual([]);

        expect(isOk(await publishReviewed(seeded))).toBe(true);
        const readManifest = async () =>
          JSON.parse((await store.get(`${hash}/manifest.json`))!.body.toString("utf8"));
        const manifest = await readManifest();

        await seeded.editTranslation("Salut");
        fail();
        await expect(publishReviewed(seeded)).rejects.toThrow();
        expect(await seeded.releaseCount()).toBe(1);
        expect(await liveGreeting(store, hash)).toBe("Bonjour");
        expect(await readManifest()).toEqual(manifest);
      });
    }

    it("leaves another publish alone when the connection, and so the lock, was lost", async () => {
      const store = createMemoryOtaObjectStore();
      setHostedOtaObjectStoreForTests(store);
      const seeded = await seed();
      expect(isOk(await publishReviewed(seeded))).toBe(true);
      await seeded.editTranslation("Salut");

      vi.spyOn(otaDistributionWriter, "release").mockImplementationOnce(async (input) => {
        const lost = await input
          .db!.execute(sql`select pg_terminate_backend(pg_backend_pid())`)
          .then(() => null)
          .catch((error: unknown) => error);
        // The lock went with the connection, so another member publishes before the cleanup.
        await seeded.editTranslation("Coucou");
        expect(isOk(await publishReviewed(seeded))).toBe(true);
        throw lost;
      });
      await expect(publishReviewed(seeded)).rejects.toThrow();

      expect(await seeded.releaseCount()).toBe(2);
      expect(await liveGreeting(store, seeded.distribution.publicHash)).toBe("Coucou");
    });

    it("keeps the new files when the commit landed and only its answer was lost", async () => {
      const store = createMemoryOtaObjectStore();
      setHostedOtaObjectStoreForTests(store);
      const seeded = await seed();
      const transaction = db.transaction.bind(db);
      vi.spyOn(db, "transaction").mockImplementationOnce(async (run, config) => {
        await transaction(run, config);
        throw new Error("connection reset");
      });

      await expect(publishReviewed(seeded)).rejects.toThrow("connection reset");
      expect(await seeded.releaseCount()).toBe(1);
      expect(await liveGreeting(store, seeded.distribution.publicHash)).toBe("Bonjour");
    });
  });

  describe("rotating the hash", () => {
    /** A store that stalls the first write or read matching `matches` until `open` is called. */
    function gatedStore(matches: (operation: "put" | "get", key: string) => boolean) {
      const store = createMemoryOtaObjectStore();
      let reached = false;
      let open: () => void = () => undefined;
      const gate = new Promise<void>((resolve) => (open = resolve));
      async function pass(operation: "put" | "get", key: string) {
        if (!reached && matches(operation, key)) {
          reached = true;
          await gate;
        }
      }
      const gated: OtaObjectStore = {
        ...store,
        async put(input) {
          await pass("put", input.key);
          return store.put(input);
        },
        async get(key) {
          await pass("get", key);
          return store.get(key);
        },
      };
      return { store, gated, open: () => open(), reached: () => reached };
    }

    /** Resolves once another connection waits for a row lock on the distribution. */
    async function waitForBlockedLock() {
      await vi.waitFor(async () => {
        const { rows } = await db.execute(sql`
          select 1 from pg_stat_activity
          where datname = current_database()
            and wait_event_type = 'Lock'
            and query ilike '%ota_distributions%'
        `);
        expect(rows.length).toBeGreaterThan(0);
      });
    }

    async function greetingAt(store: OtaObjectStore, hash: string) {
      const content = await store.get(`${hash}/content/fr-FR/messages.json`);
      return content ? JSON.parse(content.body.toString("utf8")) : null;
    }

    it("carries over a first release that was still uploading", async () => {
      const { store, gated, open, reached } = gatedStore(
        (operation, key) => operation === "put" && !key.startsWith("_staging/"),
      );
      setHostedOtaObjectStoreForTests(gated);
      const seeded = await seed();
      const ids = { distributionId: seeded.distribution.id, actorUserId: seeded.user.id };

      const publishing = publishOtaDistributionRelease(ids);
      await vi.waitFor(() => expect(reached()).toBe(true));
      const rotating = rotateOtaDistributionHash(ids);
      await waitForBlockedLock();
      open();

      expect(isOk(await publishing)).toBe(true);
      const rotated = await rotating;
      if (!isOk(rotated)) {
        throw new Error("expected a rotation");
      }
      const { publicHash } = rotated.value.distribution;
      expect(await store.get(`${publicHash}/manifest.json`)).not.toBeNull();
      expect(await greetingAt(store, publicHash)).toEqual({ greeting: "Bonjour" });
      expect(await greetingAt(store, rotated.value.previousHash)).toBeNull();
    });

    it("never copies the old release over a publish that arrives during the rotation", async () => {
      const { store, gated, open, reached } = gatedStore((operation) => operation === "get");
      setHostedOtaObjectStoreForTests(gated);
      const seeded = await seed();
      const ids = { distributionId: seeded.distribution.id, actorUserId: seeded.user.id };
      expect(isOk(await publishOtaDistributionRelease(ids))).toBe(true);
      await seeded.editTranslation("Salut");

      const rotating = rotateOtaDistributionHash(ids);
      await vi.waitFor(() => expect(reached()).toBe(true));
      const publishing = publishOtaDistributionRelease(ids);
      await waitForBlockedLock();
      open();

      const rotated = await rotating;
      if (!isOk(rotated)) {
        throw new Error("expected a rotation");
      }
      // The hash changed under the publish, so it is reviewed again and writes nothing.
      expect(await publishing).toMatchObject({ ok: false, error: { code: "preview_stale" } });
      const { publicHash } = rotated.value.distribution;
      expect(await greetingAt(store, publicHash)).toEqual({ greeting: "Bonjour" });
      expect(await greetingAt(store, rotated.value.previousHash)).toBeNull();

      expect(isOk(await publishOtaDistributionRelease(ids))).toBe(true);
      expect(await greetingAt(store, publicHash)).toEqual({ greeting: "Salut" });
    });

    it("deletes the copied files when the commit fails", async () => {
      const store = createMemoryOtaObjectStore();
      setHostedOtaObjectStoreForTests(store);
      const seeded = await seed();
      const ids = { distributionId: seeded.distribution.id, actorUserId: seeded.user.id };
      expect(isOk(await publishOtaDistributionRelease(ids))).toBe(true);
      const before = [...store.snapshot().keys()];

      const transaction = db.transaction.bind(db);
      vi.spyOn(db, "transaction").mockImplementationOnce((run, config) =>
        transaction(async (tx) => {
          await run(tx);
          expect(store.snapshot().size).toBe(before.length * 2);
          throw new Error("commit failed");
        }, config),
      );
      await expect(rotateOtaDistributionHash(ids)).rejects.toThrow("commit failed");
      expect((await seeded.liveReceipt())?.publicHash).toBe(seeded.distribution.publicHash);
      expect([...store.snapshot().keys()]).toEqual(before);
    });

    it("finishes the rotation when the commit landed and only its answer was lost", async () => {
      const store = createMemoryOtaObjectStore();
      setHostedOtaObjectStoreForTests(store);
      const seeded = await seed();
      const ids = { distributionId: seeded.distribution.id, actorUserId: seeded.user.id };
      expect(isOk(await publishOtaDistributionRelease(ids))).toBe(true);

      const transaction = db.transaction.bind(db);
      vi.spyOn(db, "transaction").mockImplementationOnce(async (run, config) => {
        await transaction(run, config);
        throw new Error("connection reset");
      });
      const rotated = await rotateOtaDistributionHash(ids);
      if (!isOk(rotated)) {
        throw new Error("expected a rotation");
      }
      const { publicHash } = rotated.value.distribution;
      expect((await seeded.liveReceipt())?.publicHash).toBe(publicHash);
      expect(await greetingAt(store, publicHash)).toEqual({ greeting: "Bonjour" });
      expect(await greetingAt(store, seeded.distribution.publicHash)).toBeNull();
    });

    it("keeps the old hash and its files when the copy fails", async () => {
      const store = createMemoryOtaObjectStore();
      setHostedOtaObjectStoreForTests(store);
      const seeded = await seed();
      const ids = { distributionId: seeded.distribution.id, actorUserId: seeded.user.id };
      expect(isOk(await publishOtaDistributionRelease(ids))).toBe(true);
      const before = [...store.snapshot().keys()];

      setHostedOtaObjectStoreForTests({
        ...store,
        async put(input) {
          if (input.key.endsWith("manifest.json")) {
            throw new Error("SlowDown");
          }
          return store.put(input);
        },
      });
      expect(await rotateOtaDistributionHash(ids)).toMatchObject({
        ok: false,
        error: { code: "publish_failed" },
      });
      expect((await seeded.liveReceipt())?.publicHash).toBe(seeded.distribution.publicHash);
      const [row] = await db
        .select({ publicHash: schema.otaDistributions.publicHash })
        .from(schema.otaDistributions)
        .where(eq(schema.otaDistributions.id, seeded.distribution.id));
      expect(row?.publicHash).toBe(seeded.distribution.publicHash);
      expect([...store.snapshot().keys()]).toEqual(before);
    });
  });
});
