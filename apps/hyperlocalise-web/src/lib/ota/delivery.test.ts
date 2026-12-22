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
import { afterEach, beforeAll, describe, expect, it } from "vite-plus/test";

import { createApp } from "@/api/app";
import { createProjectTestFixture } from "@/api/routes/project/project.fixture";
import { db, schema } from "@/lib/database/client";
import type { OtaManifestSnapshot } from "@/lib/database/schema/ota";
import { isOk, type Result } from "@/lib/primitives/result/results";

import {
  deleteOtaLocaleAlias,
  loadOtaDelivery,
  saveOtaLocaleAlias,
  setOtaLocaleDisplayName,
} from "./delivery";
import { createCdnDestination } from "./destinations";
import { createMemoryOtaObjectStore } from "./memory-store";
import {
  moveOtaDistribution,
  publishOtaDistributionRelease,
  setHostedOtaObjectStoreForTests,
  setOtaLocaleAvailability,
  setOtaObjectStoreFactoryForTests,
} from "./release";
import { setOtaPublicReaderForTests } from "./public-check";
import { compareOtaReleaseWithPrevious } from "./release-history";
import { prepareOtaRelease } from "./release-review";
import { otaDistributionWriter } from "./writer";

const fixture = createProjectTestFixture();
const LOCALES = ["fr-FR", "de-DE"];

function value<T, E>(result: Result<T, E>): T {
  if (!isOk(result)) {
    throw new Error(`expected ok: ${JSON.stringify(result)}`);
  }
  return result.value;
}

async function seed() {
  const { organization, user, project } = await fixture.createStoredProjectFixture();
  await db
    .update(schema.projects)
    .set({ targetLocales: LOCALES, localeCodeMapping: { "de-DE": "de_AT" } })
    .where(eq(schema.projects.id, project.id));
  const scope = { organizationId: organization.id, projectId: project.id };
  const [file] = await db
    .insert(schema.repositorySourceFiles)
    .values({ ...scope, sourcePath: "messages.json" })
    .returning();
  const [key] = await db
    .insert(schema.projectTranslationKeys)
    .values({
      ...scope,
      repositorySourceFileId: file!.id,
      key: "greeting",
      sourceText: "Hello",
      normalizedSourceText: "hello",
    })
    .returning();
  await db.insert(schema.projectTranslations).values(
    LOCALES.map((targetLocale) => ({
      ...scope,
      translationKeyId: key!.id,
      targetLocale,
      text: `Hello ${targetLocale}`,
      status: "approved" as const,
      provenance: "manual" as const,
    })),
  );
  const { id } = value(
    await otaDistributionWriter.create({
      projectId: project.id,
      name: "Web",
      fileIds: [file!.id],
      locales: LOCALES,
      format: "json",
      actorUserId: user.id,
    }),
  );
  const actor = { distributionId: id, actorUserId: user.id };
  const row = async () => {
    const [found] = await db
      .select()
      .from(schema.otaDistributions)
      .where(eq(schema.otaDistributions.id, id));
    return found!;
  };
  return { actor, row };
}

beforeAll(async () => {
  await db.$client.query("select 1");
});

afterEach(async () => {
  setHostedOtaObjectStoreForTests(null);
  setOtaObjectStoreFactoryForTests(null);
  setOtaPublicReaderForTests(null);
  await fixture.cleanup();
});

describe("setOtaLocaleAvailability", () => {
  it("changes only the live manifest, and a later release keeps the locale off", async () => {
    const { actor, row } = await seed();
    const store = createMemoryOtaObjectStore();
    setHostedOtaObjectStoreForTests(store);
    const first = value(await publishOtaDistributionRelease(actor));
    const { publicHash } = await row();
    const readManifest = async () =>
      JSON.parse(
        (await store.get(`${publicHash}/manifest.json`))!.body.toString("utf8"),
      ) as OtaManifestSnapshot;
    const before = await readManifest();

    const off = value(
      await setOtaLocaleAvailability({ ...actor, locale: "de-DE", enabled: false }),
    );
    expect(off).toMatchObject({ appliedToLiveRelease: true, changed: true });
    expect(await readManifest()).toEqual({ ...before, languages: ["fr-FR"] });
    expect(await store.get(`${publicHash}/content/de-DE/messages.json`)).not.toBeNull();
    // The content did not change, so there is nothing to release.
    expect(value(await prepareOtaRelease(await row())).review.blockers).toEqual(["no_changes"]);

    // Turning off the only locale left would leave apps with none.
    expect(
      await setOtaLocaleAvailability({ ...actor, locale: "fr-FR", enabled: false }),
    ).toMatchObject({ error: { code: "last_enabled_locale" } });
    expect(
      await setOtaLocaleAvailability({ ...actor, locale: "it-IT", enabled: false }),
    ).toMatchObject({ error: { code: "locale_not_found" } });
    expect(
      value(await setOtaLocaleAvailability({ ...actor, locale: "de-DE", enabled: false })).changed,
    ).toBe(false);

    await db
      .update(schema.projectTranslations)
      .set({ text: "Salut" })
      .where(eq(schema.projectTranslations.targetLocale, "fr-FR"));
    const second = value(await publishOtaDistributionRelease(actor));
    expect(second.release.manifest.languages).toEqual(["fr-FR"]);
    expect((await readManifest()).languages).toEqual(["fr-FR"]);
    // History must not read a locale that is off as one that was removed.
    const comparison = await compareOtaReleaseWithPrevious(await row(), second.release.id);
    expect(comparison?.diff?.totals).toEqual({ added: 0, updated: 1, removed: 0 });
    expect(first.release.id).not.toBe(second.release.id);

    value(await setOtaLocaleAvailability({ ...actor, locale: "de-DE", enabled: true }));
    expect((await readManifest()).languages).toEqual(LOCALES);
  });

  it("keeps the previous setting and files when the manifest cannot be written", async () => {
    const { actor, row } = await seed();
    const store = createMemoryOtaObjectStore();
    setHostedOtaObjectStoreForTests(store);
    value(await publishOtaDistributionRelease(actor));
    const { publicHash } = await row();
    const live = await store.get(`${publicHash}/manifest.json`);

    let failures = 1;
    setHostedOtaObjectStoreForTests({
      ...store,
      put: async (object) => {
        if (failures > 0) {
          failures -= 1;
          throw new Error("storage is down");
        }
        await store.put(object);
      },
    });
    expect(
      await setOtaLocaleAvailability({ ...actor, locale: "de-DE", enabled: false }),
    ).toMatchObject({ error: { code: "availability_not_applied" } });
    expect((await row()).disabledLocales).toEqual([]);
    const restored = await store.get(`${publicHash}/manifest.json`);
    expect(JSON.parse(restored!.body.toString())).toEqual(JSON.parse(live!.body.toString()));
  });

  it("leaves the old hosted address as it was when the distribution moved", async () => {
    const { actor, row } = await seed();
    setHostedOtaObjectStoreForTests(createMemoryOtaObjectStore());
    const bucket = createMemoryOtaObjectStore();
    setOtaObjectStoreFactoryForTests(() => bucket);
    setOtaPublicReaderForTests(
      async (url) => (await bucket.get(new URL(url).pathname.slice(1)))?.body ?? null,
    );
    value(await publishOtaDistributionRelease(actor));
    const { publicHash, organizationId } = await row();
    const hosted = async (path: string) => {
      const response = await createApp().request(`http://localhost/api/ota/${publicHash}/${path}`);
      return response.json();
    };
    const before = await hosted("manifest.json");

    const destination = value(
      await createCdnDestination({
        organizationId,
        actorUserId: actor.actorUserId,
        name: "Own bucket",
        bucket: "own-bucket",
        region: "eu-west-1",
        publicBaseUrl: "https://own-bucket.test",
        accessKeyId: "AKIAIOSFODNN7EXAMPLE",
        secretAccessKey: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY",
        probe: async () => undefined,
      }),
    );
    value(await moveOtaDistribution({ ...actor, destinationId: destination.id }));
    value(await setOtaLocaleAvailability({ ...actor, locale: "de-DE", enabled: false }));
    const moved = await bucket.get(`${publicHash}/manifest.json`);
    expect(JSON.parse(moved!.body.toString()).languages).toEqual(["fr-FR"]);
    expect(await hosted("manifest.json")).toEqual(before);

    // A later release goes to the new address only, files included.
    await db
      .update(schema.projectTranslations)
      .set({ text: "Salut" })
      .where(eq(schema.projectTranslations.targetLocale, "fr-FR"));
    value(await publishOtaDistributionRelease(actor));
    expect(await hosted("manifest.json")).toEqual(before);
    expect(await hosted("content/fr-FR/messages.json")).toEqual({ greeting: "Hello fr-FR" });

    // Moving back makes the hosted address current again.
    value(await moveOtaDistribution({ ...actor, destinationId: null }));
    expect(await hosted("content/fr-FR/messages.json")).toEqual({ greeting: "Salut" });
    expect(await hosted("manifest.json")).toMatchObject({ languages: ["fr-FR"] });
  });

  it("can release a new locale order, also while a locale is off", async () => {
    const { actor, row } = await seed();
    setHostedOtaObjectStoreForTests(createMemoryOtaObjectStore());
    value(await publishOtaDistributionRelease(actor));
    value(await setOtaLocaleAvailability({ ...actor, locale: "de-DE", enabled: false }));
    expect(value(await prepareOtaRelease(await row())).review.blockers).toEqual(["no_changes"]);

    value(await otaDistributionWriter.update({ ...actor, locales: ["de-DE", "fr-FR"] }));
    expect(value(await prepareOtaRelease(await row())).review.blockers).toEqual([]);
    // Turning it on again follows the live release's order, not the one saved since.
    value(await setOtaLocaleAvailability({ ...actor, locale: "de-DE", enabled: true }));
    expect((await loadOtaDelivery(await row())).live?.languages).toEqual(["fr-FR", "de-DE"]);
    const released = value(await publishOtaDistributionRelease(actor));
    expect(released.release.manifest.languages).toEqual(["de-DE", "fr-FR"]);
  });

  it("saves the setting for the first release", async () => {
    const { actor } = await seed();
    setHostedOtaObjectStoreForTests(createMemoryOtaObjectStore());
    expect(
      value(await setOtaLocaleAvailability({ ...actor, locale: "de-DE", enabled: false })),
    ).toMatchObject({ appliedToLiveRelease: false, cachePurge: null });
    const published = value(await publishOtaDistributionRelease(actor));
    expect(published.release.manifest.languages).toEqual(["fr-FR"]);
  });
});

describe("language mapping", () => {
  it("waits for a release, wins over the export code, and skips a locale that is off", async () => {
    const { actor, row } = await seed();
    setHostedOtaObjectStoreForTests(createMemoryOtaObjectStore());
    value(await publishOtaDistributionRelease(actor));

    value(await saveOtaLocaleAlias({ ...actor, alias: "de-AT", target: "fr-FR" }));
    const pending = await loadOtaDelivery(await row());
    expect(pending.live?.languageMapping).toEqual({ de_AT: "de-DE" });
    expect(pending.mappings).toEqual([
      {
        alias: "de-AT",
        target: "fr-FR",
        status: "pending",
        isTargetEnabled: true,
        overridesExportCode: { code: "de_AT", locale: "de-DE" },
      },
    ]);
    expect(await saveOtaLocaleAlias({ ...actor, alias: "DE_at", target: "fr-FR" })).toMatchObject({
      error: { code: "duplicate_alias", alias: "de-AT" },
    });

    const published = value(await publishOtaDistributionRelease(actor));
    expect(published.release.manifest.language_mapping).toEqual({
      "de-AT": "fr-FR",
      de_AT: "fr-FR",
    });
    value(await setOtaLocaleAvailability({ ...actor, locale: "fr-FR", enabled: false }));
    expect((await loadOtaDelivery(await row())).mappings).toMatchObject([
      { status: "live", isTargetEnabled: false },
    ]);

    value(await deleteOtaLocaleAlias({ ...actor, alias: "de-AT" }));
    const removed = await loadOtaDelivery(await row());
    // The export code takes over again, so the live rule changes instead of going away.
    expect(removed.next.languageMapping).toEqual({ de_AT: "de-DE" });
    expect(removed.exportCodes).toEqual([{ code: "de_AT", locale: "de-DE" }]);
  });

  it("refuses a release when a rule is saved while its files are staged", async () => {
    const { actor, row } = await seed();
    const store = createMemoryOtaObjectStore();
    let isSaved = false;
    setHostedOtaObjectStoreForTests({
      ...store,
      put: async (object) => {
        if (!isSaved) {
          isSaved = true;
          value(await saveOtaLocaleAlias({ ...actor, alias: "nl", target: "de-DE" }));
        }
        await store.put(object);
      },
    });
    const { previewId } = value(await prepareOtaRelease(await row())).review;
    const refused = await publishOtaDistributionRelease({ ...actor, expectedPreviewId: previewId });
    // The new id is the review that has the rule, so publishing it works.
    const next = value(await prepareOtaRelease(await row())).review.previewId;
    expect(next).not.toBe(previewId);
    expect(refused).toMatchObject({ error: { code: "preview_stale", previewId: next } });
    expect(await store.get(`${(await row()).publicHash}/manifest.json`)).toBeNull();
    const published = value(
      await publishOtaDistributionRelease({ ...actor, expectedPreviewId: next }),
    );
    expect(published.release.manifest.language_mapping).toMatchObject({ nl: "de-DE" });
  });

  it("does not report a save that changes nothing", async () => {
    const { actor } = await seed();
    const rule = { ...actor, alias: "nl", target: "de-DE" };
    expect(value(await saveOtaLocaleAlias(rule)).changed).toBe(true);
    expect(value(await saveOtaLocaleAlias({ ...rule, replaces: "nl" })).changed).toBe(false);
    const name = { ...actor, locale: "de-DE", displayName: "Deutsch" };
    expect(value(await setOtaLocaleDisplayName(name)).changed).toBe(true);
    expect(value(await setOtaLocaleDisplayName(name)).changed).toBe(false);
  });

  it("blocks a release while a rule points to a removed locale", async () => {
    const { actor, row } = await seed();
    setHostedOtaObjectStoreForTests(createMemoryOtaObjectStore());
    value(await saveOtaLocaleAlias({ ...actor, alias: "nl", target: "de-DE" }));
    value(await otaDistributionWriter.update({ ...actor, locales: ["fr-FR"] }));
    expect((await loadOtaDelivery(await row())).mappings[0]?.status).toBe("unmatched");
    expect(await publishOtaDistributionRelease(actor)).toMatchObject({
      error: { code: "mapping_target_removed" },
    });
  });
});
