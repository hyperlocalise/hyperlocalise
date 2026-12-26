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
  cleanUpOtaLocations,
  deleteMovedOtaFiles,
  loadOtaLiveReleaseReceipt,
  moveOtaDistribution,
  publishOtaDistributionRelease,
  revokeOtaDistributionAndPurge,
  rotateOtaDistributionHash,
  setHostedOtaObjectStoreForTests,
  setOtaObjectStoreFactoryForTests,
} from "./release";
import { setOtaPublicReaderForTests } from "./public-check";
import { prepareOtaRelease } from "./release-review";
import { loadRetiredOtaLocations } from "./retired-locations";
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
  setOtaPublicReaderForTests(null);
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
    return {
      organization,
      user,
      distribution,
      previewId,
      editTranslation,
      releaseCount,
      liveReceipt,
    };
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

    it(`gives a second release within one second its own timestamp on ${where}`, async () => {
      const store = createMemoryOtaObjectStore();
      setHostedOtaObjectStoreForTests(store);
      setOtaObjectStoreFactoryForTests(() => store);
      const seeded = await seed({ custom });
      vi.useFakeTimers({ toFake: ["Date"], now: new Date() });
      try {
        const first = await publishOtaDistributionRelease({
          distributionId: seeded.distribution.id,
          actorUserId: seeded.user.id,
        });
        await seeded.editTranslation("Salut");
        const second = await publishOtaDistributionRelease({
          distributionId: seeded.distribution.id,
          actorUserId: seeded.user.id,
        });
        if (!isOk(first) || !isOk(second)) {
          throw new Error("expected two releases");
        }
        // Apps download new strings only when the timestamp changed.
        expect(second.value.receipt.timestamp).toBe(first.value.receipt.timestamp + 1);
        const manifest = await store.get(`${seeded.distribution.publicHash}/manifest.json`);
        expect(JSON.parse(manifest!.body.toString("utf8")).timestamp).toBe(
          second.value.receipt.timestamp,
        );
      } finally {
        vi.useRealTimers();
      }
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

  describe("moving to another destination", () => {
    async function addDestination(
      seeded: Awaited<ReturnType<typeof seed>>,
      name: string,
      bucket: string,
    ) {
      const created = await createCdnDestination({
        organizationId: seeded.organization.id,
        actorUserId: seeded.user.id,
        name,
        bucket,
        region: "eu-west-1",
        publicBaseUrl: `https://${bucket}.test`,
        accessKeyId: "AKIAIOSFODNN7EXAMPLE",
        secretAccessKey: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY",
        probe: async () => undefined,
      });
      if (!isOk(created)) {
        throw new Error("expected destination");
      }
      return created.value;
    }

    /** One store per bucket, with every public URL serving its own bucket. */
    function buckets() {
      const stores = new Map<string, ReturnType<typeof createMemoryOtaObjectStore>>();
      const storeOf = (bucket: string) => {
        const known = stores.get(bucket) ?? createMemoryOtaObjectStore();
        stores.set(bucket, known);
        return known;
      };
      setHostedOtaObjectStoreForTests(storeOf("hosted"));
      setOtaObjectStoreFactoryForTests((location) => storeOf(location.bucket));
      setOtaPublicReaderForTests(async (url) => {
        const { hostname, pathname } = new URL(url);
        const stored = await storeOf(hostname.replace(/\.test$/, "")).get(pathname.slice(1));
        return stored?.body ?? null;
      });
      return storeOf;
    }

    async function publishedSeed(options: { custom?: boolean } = {}) {
      const seeded = await seed(options);
      const ids = { distributionId: seeded.distribution.id, actorUserId: seeded.user.id };
      expect(isOk(await publishOtaDistributionRelease(ids))).toBe(true);
      return { seeded, ids, hash: seeded.distribution.publicHash };
    }

    async function currentDestination(distributionId: string) {
      const [row] = await db
        .select({ destinationId: schema.otaDistributions.destinationId })
        .from(schema.otaDistributions)
        .where(eq(schema.otaDistributions.id, distributionId));
      return row?.destinationId;
    }

    it("moves hosted to S3 under the same hash and keeps the old copy", async () => {
      const storeOf = buckets();
      const { seeded, ids, hash } = await publishedSeed();
      const target = await addDestination(seeded, "Acme", "acme-one");
      // Approved after the release: a move copies what is live, not this.
      await seeded.editTranslation("Salut");

      const moved = await moveOtaDistribution({ ...ids, destinationId: target.id });
      if (!isOk(moved)) {
        throw new Error(`expected a move, got ${moved.error.code}`);
      }
      expect(moved.value.receipt).toMatchObject({
        publicHash: hash,
        manifestUrl: `https://acme-one.test/${hash}/manifest.json`,
        destination: { kind: "custom", name: "Acme" },
      });
      expect(moved.value.previousManifestUrl).toBe(
        `${hostedOtaPublicBaseUrl()}/${hash}/manifest.json`,
      );
      const content = await storeOf("acme-one").get(`${hash}/content/fr-FR/messages.json`);
      expect(JSON.parse(content!.body.toString("utf8"))).toEqual({ greeting: "Bonjour" });
      expect(await storeOf("hosted").get(`${hash}/manifest.json`)).not.toBeNull();
      const retired = await loadRetiredOtaLocations([ids.distributionId]);
      expect(retired).toMatchObject([{ hosted: true, reason: "moved", cleanedAt: null }]);

      // The hosted address answers for any live hash, so its files cannot be retired on their own.
      expect(
        await deleteMovedOtaFiles({
          distributionId: ids.distributionId,
          locationId: retired[0]!.id,
        }),
      ).toMatchObject({ ok: false, error: { code: "location_still_served" } });

      // Moving back makes the old address current again instead of leaving it marked as retired.
      expect(isOk(await moveOtaDistribution({ ...ids, destinationId: null }))).toBe(true);
      expect(await loadRetiredOtaLocations([ids.distributionId])).toMatchObject([
        { hosted: false, destinationName: "Acme", reason: "moved" },
      ]);
    });

    it("moves S3 to S3, then deletes the old copy on request", async () => {
      const storeOf = buckets();
      const { seeded, ids, hash } = await publishedSeed({ custom: true });
      const target = await addDestination(seeded, "Second", "acme-two");
      expect(isOk(await moveOtaDistribution({ ...ids, destinationId: target.id }))).toBe(true);
      expect(await storeOf("acme-ota-prod").get(`${hash}/manifest.json`)).not.toBeNull();

      const [old] = await loadRetiredOtaLocations([ids.distributionId]);
      const deletion = { distributionId: ids.distributionId, locationId: old!.id };
      expect(isOk(await deleteMovedOtaFiles(deletion))).toBe(true);
      expect(await storeOf("acme-ota-prod").get(`${hash}/manifest.json`)).toBeNull();
      expect(await storeOf("acme-two").get(`${hash}/manifest.json`)).not.toBeNull();
    });

    it("stays put when the new public URL does not serve the files", async () => {
      const storeOf = buckets();
      const { seeded, ids, hash } = await publishedSeed();
      const target = await addDestination(seeded, "Acme", "acme-one");
      setOtaPublicReaderForTests(async () => null);

      expect(await moveOtaDistribution({ ...ids, destinationId: target.id })).toMatchObject({
        ok: false,
        error: {
          code: "move_public_url_unverified",
          manifestUrl: `https://acme-one.test/${hash}/manifest.json`,
        },
      });
      expect(await currentDestination(ids.distributionId)).toBeNull();
      expect((await seeded.liveReceipt())?.destination).toEqual({ kind: "hosted" });
      expect(storeOf("acme-one").snapshot().size).toBe(0);
      expect(await loadRetiredOtaLocations([ids.distributionId])).toEqual([]);
    });

    it("cleans up a copy that stops part way", async () => {
      const storeOf = buckets();
      const { seeded, ids } = await publishedSeed();
      const target = await addDestination(seeded, "Acme", "acme-one");
      setOtaObjectStoreFactoryForTests(() => ({
        ...storeOf("acme-one"),
        async put(input) {
          if (input.key.endsWith("manifest.json")) {
            throw new Error("SlowDown");
          }
          return storeOf("acme-one").put(input);
        },
      }));
      expect(await moveOtaDistribution({ ...ids, destinationId: target.id })).toMatchObject({
        ok: false,
        error: { code: "move_copy_failed" },
      });
      expect(await currentDestination(ids.distributionId)).toBeNull();
      expect(storeOf("acme-one").snapshot().size).toBe(0);
    });

    for (const failure of ["write", "public check"] as const) {
      it(`puts the kept copy back when moving back to it fails at the ${failure}`, async () => {
        const storeOf = buckets();
        const { seeded, ids, hash } = await publishedSeed({ custom: true });
        const original = seeded.distribution.destinationId;
        const kept = storeOf("acme-ota-prod");
        const before = new Map(kept.snapshot());
        const target = await addDestination(seeded, "Second", "acme-two");
        expect(isOk(await moveOtaDistribution({ ...ids, destinationId: target.id }))).toBe(true);
        await seeded.editTranslation("Salut");
        expect(isOk(await publishOtaDistributionRelease(ids))).toBe(true);

        let failures = 0;
        if (failure === "write") {
          setOtaObjectStoreFactoryForTests((location) => ({
            ...storeOf(location.bucket),
            async put(input) {
              // The content is already replaced when the manifest fails, once.
              if (input.key.endsWith("manifest.json") && failures === 0) {
                failures += 1;
                throw new Error("SlowDown");
              }
              return storeOf(location.bucket).put(input);
            },
          }));
        } else {
          setOtaPublicReaderForTests(async () => null);
        }
        expect(await moveOtaDistribution({ ...ids, destinationId: original })).toMatchObject({
          ok: false,
          error: { code: failure === "write" ? "move_copy_failed" : "move_public_url_unverified" },
        });
        expect(await currentDestination(ids.distributionId)).toBe(target.id);
        expect(new Map(kept.snapshot())).toEqual(before);
        const live = await storeOf("acme-two").get(`${hash}/content/fr-FR/messages.json`);
        expect(JSON.parse(live!.body.toString("utf8"))).toEqual({ greeting: "Salut" });
      });
    }

    it("never deletes live files when two destinations share a bucket", async () => {
      const storeOf = buckets();
      const { seeded, ids, hash } = await publishedSeed({ custom: true });
      const alias = await addDestination(seeded, "Alias", "acme-ota-prod");
      setOtaPublicReaderForTests(async () => null);
      expect(await moveOtaDistribution({ ...ids, destinationId: alias.id })).toMatchObject({
        ok: false,
      });
      expect(await storeOf("acme-ota-prod").get(`${hash}/manifest.json`)).not.toBeNull();
    });

    it("restores the old copy when a publish fails after the distribution moved away", async () => {
      const storeOf = buckets();
      const { seeded, ids, hash } = await publishedSeed({ custom: true });
      const target = await addDestination(seeded, "Second", "acme-two");
      await seeded.editTranslation("Salut");
      vi.spyOn(otaDistributionWriter, "release").mockImplementationOnce(async (input) => {
        const lost = await input
          .db!.execute(sql`select pg_terminate_backend(pg_backend_pid())`)
          .then(() => null)
          .catch((error: unknown) => error);
        expect(isOk(await moveOtaDistribution({ ...ids, destinationId: target.id }))).toBe(true);
        throw lost;
      });
      await expect(publishOtaDistributionRelease(ids)).rejects.toThrow();
      for (const bucket of ["acme-ota-prod", "acme-two"]) {
        const stored = await storeOf(bucket).get(`${hash}/content/fr-FR/messages.json`);
        expect(JSON.parse(stored!.body.toString("utf8"))).toEqual({ greeting: "Bonjour" });
      }
    });

    it("refuses a move without a release or to where it already is", async () => {
      buckets();
      const seeded = await seed();
      const ids = { distributionId: seeded.distribution.id, actorUserId: seeded.user.id };
      expect(await moveOtaDistribution({ ...ids, destinationId: null })).toMatchObject({
        error: { code: "destination_unchanged" },
      });
      const target = await addDestination(seeded, "Acme", "acme-one");
      expect(await moveOtaDistribution({ ...ids, destinationId: target.id })).toMatchObject({
        error: { code: "nothing_released" },
      });
    });
  });

  describe("cleaning up after a rotation or revoke", () => {
    /** A store whose deletes fail until `allow` is called. */
    function stickyStore() {
      const store = createMemoryOtaObjectStore();
      let blocked = true;
      const sticky: OtaObjectStore = {
        ...store,
        async deletePrefix(prefix) {
          if (blocked) {
            throw new Error("AccessDenied");
          }
          return store.deletePrefix(prefix);
        },
      };
      return { store, sticky, allow: () => (blocked = false) };
    }

    it("reports files a rotation could not delete, then deletes them on retry", async () => {
      const { store, sticky, allow } = stickyStore();
      setHostedOtaObjectStoreForTests(sticky);
      const seeded = await seed();
      const ids = { distributionId: seeded.distribution.id, actorUserId: seeded.user.id };
      expect(isOk(await publishOtaDistributionRelease(ids))).toBe(true);

      const oldHash = seeded.distribution.publicHash;
      const rotated = await rotateOtaDistributionHash({ ...ids, expectedHash: oldHash });
      if (!isOk(rotated)) {
        throw new Error("expected a rotation");
      }
      expect(rotated.value.cleanup).toBe("incomplete");
      expect((await seeded.liveReceipt())?.publicHash).toBe(rotated.value.distribution.publicHash);
      // The same confirmation sent twice must not rotate the new hash away.
      expect(await rotateOtaDistributionHash({ ...ids, expectedHash: oldHash })).toMatchObject({
        ok: false,
        error: { code: "live_release_changed" },
      });

      allow();
      expect(await cleanUpOtaLocations(ids.distributionId)).toBe("done");
      expect(await store.get(`${oldHash}/manifest.json`)).toBeNull();
      expect(
        await store.get(`${rotated.value.distribution.publicHash}/manifest.json`),
      ).not.toBeNull();
      expect(await cleanUpOtaLocations(ids.distributionId)).toBe("not_needed");
    });

    it("revokes even when the bucket cannot be reached", async () => {
      const { store, sticky, allow } = stickyStore();
      setOtaObjectStoreFactoryForTests(() => sticky);
      const seeded = await seed({ custom: true });
      const ids = { distributionId: seeded.distribution.id, actorUserId: seeded.user.id };
      expect(isOk(await publishOtaDistributionRelease(ids))).toBe(true);
      expect(await revokeOtaDistributionAndPurge(ids)).toMatchObject({
        ok: true,
        value: { cleanup: "incomplete", alreadyRevoked: false },
      });
      expect(await seeded.liveReceipt()).toBeNull();
      expect(await moveOtaDistribution({ ...ids, destinationId: null })).toMatchObject({
        error: { code: "revoked" },
      });
      allow();
      expect(await revokeOtaDistributionAndPurge(ids)).toMatchObject({
        value: { cleanup: "done", alreadyRevoked: true },
      });
      const { publicHash } = seeded.distribution;
      expect(await store.get(`${publicHash}/manifest.json`)).toBeNull();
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
