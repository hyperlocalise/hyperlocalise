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
/**
 * HL-1277: what an app gets from over-the-air releases with the JavaScript SDK (`apps/ota-js`). The
 * other Releases flows read the public files themselves; here the SDK reads them, with its own
 * rules for when to look again, what to keep and which language to use.
 */
import { eq } from "drizzle-orm";
import type { Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { distributionChangeDialogsMessages as changeMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/releases/_components/distribution-change-dialogs.messages";
import { distributionDeliveryMessages as deliveryMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/releases/_components/distribution-delivery.messages";
import { distributionDetailMessages as detailMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/releases/_components/distribution-detail.messages";
import { releaseDistributionsTabMessages as tabMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/releases/_components/release-distributions-tab.messages";
import { releaseReviewDialogMessages as reviewMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/releases/_components/release-review-dialog.messages";
import { db, schema } from "@/lib/database/client";
import { getLocaleLabel } from "@/lib/i18n/locales";

import { MIN_POLL_INTERVAL_MS } from "../../../../ota-js/src/index";
import { getE2ePage, loginAsAdmin, openDialog, useE2eBrowser } from "../fixtures/browser";
import {
  approveTranslation,
  editorRow,
  openContentEditor,
  readTranslations,
  SAVED,
  seedTranslations,
  typeTranslation,
} from "../helpers/content-editor-fixture";
import { createDevice, startOtaApp } from "../helpers/ota-app";
import {
  changeTranslation,
  createLiveDistribution,
  openReleases,
  openReview,
  provisionReleasesFixture,
  publishDistribution,
  RELEASE_TIMEOUT_MS,
  SOURCE_PATH,
} from "../helpers/releases-fixture";
import { uiText } from "../helpers/ui-text";

const TEST_TIMEOUT = 150_000;
const LIVE = { greeting: "Bonjour", farewell: "Au revoir" };
/** Shipped inside the app. `save` is never approved, so no release has it. */
const BUNDLED_FRENCH = { greeting: "Bonjour (app)", save: "Enregistrer (app)" };

/** The public hash on a distribution's open page, as someone copies it into their app. */
async function readPublicHash(page: Page) {
  const hash = await page
    .getByTestId("distribution-detail")
    .getByRole("region", { name: uiText(detailMessages.publicAccess) })
    .getByText(/^[0-9a-f]{32}$/)
    .textContent();
  return hash!.trim();
}

describe("An app with the JavaScript SDK", () => {
  useE2eBrowser();

  // @journey deliver.app
  it(
    "shows an edit only after the next release, and stops once the distribution is revoked",
    { timeout: TEST_TIMEOUT },
    async () => {
      const page = getE2ePage();
      const identity = await loginAsAdmin(page);
      const project = await provisionReleasesFixture(identity);
      const { id, manifestUrl } = await createLiveDistribution(page, project, { name: "Web app" });
      await openReleases(page, project, { distribution: id });
      const release = { manifestUrl, hash: await readPublicHash(page) };

      const device = createDevice();
      const app = startOtaApp(release, { device, bundled: { "fr-FR": BUNDLED_FRENCH } });
      const firstMessages = { ...LIVE, save: BUNDLED_FRENCH.save };
      expect(await app.ota.getMessages("fr-FR")).toEqual(firstMessages);
      expect(await startOtaApp(release).ota.getMessages("fr-FR")).toEqual(LIVE);

      await openContentEditor(page, project, SOURCE_PATH);
      const greeting = editorRow(page, "Hello");
      await typeTranslation(page, greeting, "Salut");
      await approveTranslation(greeting);
      await vi.waitFor(async () => {
        expect(await readTranslations(project.projectId)).toMatchObject({
          greeting: { text: "Salut", status: "approved" },
        });
      }, SAVED);

      // Approved, but not released: neither an open app nor a new one has it.
      expect(await app.ota.refresh()).toBe(false);
      expect(await app.ota.getMessages("fr-FR")).toEqual(firstMessages);
      expect(await startOtaApp(release).ota.getMessages("fr-FR")).toEqual(LIVE);

      await openReleases(page, project, { distribution: id });
      const review = await openReview(page, "Web app");
      await review.getByText("Salut", { exact: true }).waitFor();
      await review
        .getByRole("button", { name: uiText(reviewMessages.publish, { count: 2 }) })
        .click();
      await page
        .getByTestId("release-receipt")
        .getByText(uiText(reviewMessages.publishedTitle, { sequence: 2 }))
        .waitFor({ timeout: RELEASE_TIMEOUT_MS });
      await review.getByRole("button", { name: uiText(reviewMessages.done) }).click();
      await review.waitFor({ state: "hidden" });

      const { timestamp: previousTimestamp } = await app.ota.getManifest();
      expect(app.changes).toEqual([]);
      expect(await app.ota.refresh()).toBe(true);
      const { timestamp } = await app.ota.getManifest();
      expect(timestamp).toBeGreaterThan(previousTimestamp);
      expect(app.changes).toEqual([{ timestamp, previousTimestamp }]);
      expect(await app.ota.getMessages("fr-FR")).toEqual({ ...firstMessages, greeting: "Salut" });
      expect(app.errors).toEqual([]);

      const revoke = await openDialog(
        page,
        page.getByRole("button", { name: uiText(tabMessages.revoke), exact: true }),
        uiText(changeMessages.revokeTitle, { name: "Web app" }),
      );
      await revoke.getByRole("button", { name: uiText(changeMessages.revokeConfirm) }).click();
      await page
        .getByRole("alertdialog", { name: uiText(changeMessages.revokedTitle) })
        .waitFor({ timeout: RELEASE_TIMEOUT_MS });
      const [saved] = await db
        .select({ revokedAt: schema.otaDistributions.revokedAt })
        .from(schema.otaDistributions)
        .where(eq(schema.otaDistributions.id, id));
      expect(saved!.revokedAt).not.toBeNull();

      // The app drops the release it kept, and goes back to the strings it was shipped with.
      expect(device.items.size).toBeGreaterThan(0);
      await expect(app.ota.refresh()).rejects.toMatchObject({ code: "not_found", status: 404 });
      expect(device.items.size).toBe(0);
      expect(await app.ota.getMessages("fr-FR")).toEqual(BUNDLED_FRENCH);
      await expect(startOtaApp(release).ota.getMessages("fr-FR")).rejects.toMatchObject({
        code: "not_found",
      });
    },
  );

  // @journey deliver.app.offline
  it(
    "finds a release by itself after 15 minutes, and keeps the last one while offline",
    { timeout: TEST_TIMEOUT },
    async () => {
      const page = getE2ePage();
      const identity = await loginAsAdmin(page);
      const project = await provisionReleasesFixture(identity);
      const { id, manifestUrl } = await createLiveDistribution(page, project, { name: "Offline" });
      await openReleases(page, project, { distribution: id });
      const release = { manifestUrl, hash: await readPublicHash(page) };

      const device = createDevice();
      const app = startOtaApp(release, { device });
      expect(await app.ota.getMessages("fr-FR")).toEqual(LIVE);
      const firstLoad = ["/manifest.json", "/content/fr-FR/app.json"];
      expect(app.requests).toEqual(firstLoad);

      await changeTranslation(project, "greeting", { text: "Salut" });
      await publishDistribution(page, project, id);
      expect(await app.ota.getMessages("fr-FR")).toEqual(LIVE);
      expect(app.requests).toEqual(firstLoad);
      app.wait(MIN_POLL_INTERVAL_MS);
      expect(await app.ota.getMessages("fr-FR")).toEqual({ ...LIVE, greeting: "Salut" });
      expect(app.requests).toEqual([...firstLoad, ...firstLoad]);
      expect(app.changes).toHaveLength(1);

      // Someone opens the app again without a connection, after one more release.
      await changeTranslation(project, "greeting", { text: "Coucou" });
      await publishDistribution(page, project, id);
      const reopened = startOtaApp(release, {
        device,
        isOnline: false,
        startsAfterMs: 3 * MIN_POLL_INTERVAL_MS,
      });
      expect(await reopened.ota.getMessages("fr-FR")).toEqual({ ...LIVE, greeting: "Salut" });
      expect(reopened.errors).toContain("network_error");
      expect(reopened.requests).toEqual([]);

      reopened.goOnline();
      expect(await reopened.ota.refresh()).toBe(true);
      expect(await reopened.ota.getMessages("fr-FR")).toEqual({ ...LIVE, greeting: "Coucou" });
    },
  );

  // @journey deliver.app.address
  it(
    "gets nothing at the old hash after a rotation, and the same release at the new one",
    { timeout: TEST_TIMEOUT },
    async () => {
      const page = getE2ePage();
      const identity = await loginAsAdmin(page);
      const project = await provisionReleasesFixture(identity);
      const { id, manifestUrl } = await createLiveDistribution(page, project, { name: "Rotated" });
      await openReleases(page, project, { distribution: id });
      const oldRelease = { manifestUrl, hash: await readPublicHash(page) };
      const oldApp = startOtaApp(oldRelease, { bundled: { "fr-FR": BUNDLED_FRENCH } });
      expect(await oldApp.ota.getMessages("fr-FR")).toMatchObject(LIVE);
      const { timestamp } = await oldApp.ota.getManifest();

      const rotate = await openDialog(
        page,
        page.getByRole("button", { name: uiText(tabMessages.rotate), exact: true }),
        uiText(changeMessages.rotateTitle),
      );
      await rotate.getByRole("button", { name: uiText(tabMessages.rotate), exact: true }).click();
      const rotated = page.getByRole("alertdialog", { name: uiText(changeMessages.rotatedTitle) });
      await rotated.waitFor({ timeout: RELEASE_TIMEOUT_MS });
      const newHash = (await rotated.getByText(/^[0-9a-f]{32}$/).textContent())!.trim();
      const newManifestUrl = (await rotated.getByText(/\/manifest\.json$/).textContent())!.trim();
      expect(newHash).not.toBe(oldRelease.hash);

      await expect(oldApp.ota.refresh()).rejects.toMatchObject({ code: "not_found" });
      expect(await oldApp.ota.getMessages("fr-FR")).toEqual(BUNDLED_FRENCH);
      const newApp = startOtaApp({ manifestUrl: newManifestUrl, hash: newHash });
      expect(await newApp.ota.getMessages("fr-FR")).toEqual(LIVE);
      expect(await newApp.ota.getManifest()).toMatchObject({ timestamp });
    },
  );

  // @journey deliver.app.language
  it(
    "loads the closest language, and stops loading one that is turned off without a release",
    { timeout: TEST_TIMEOUT },
    async () => {
      const page = getE2ePage();
      const identity = await loginAsAdmin(page);
      const project = await provisionReleasesFixture(identity, {
        targetLocales: ["fr-FR", "de-DE"],
      });
      await seedTranslations(project, "de-DE", { greeting: { text: "Hallo", status: "approved" } });
      const { id, manifestUrl } = await createLiveDistribution(page, project, {
        name: "Languages",
        locales: ["fr-FR", "de-DE"],
      });
      await openReleases(page, project, { distribution: id });
      const release = { manifestUrl, hash: await readPublicHash(page) };
      const bundledGerman = { greeting: "Hallo (app)" };
      const app = startOtaApp(release, { bundled: { "de-DE": bundledGerman } });
      expect(await app.ota.getMessages("fr-CA")).toEqual(LIVE);
      expect(await app.ota.getMessages("de")).toEqual({ greeting: "Hallo" });

      await openReleases(page, project, { distribution: id, view: "delivery" });
      const language = getLocaleLabel("de-DE");
      const german = page.getByRole("switch", {
        name: uiText(deliveryMessages.switchLabel, { language }),
        exact: true,
      });
      const turnOff = await openDialog(
        page,
        german,
        uiText(deliveryMessages.disableTitle, { language }),
      );
      await turnOff
        .getByRole("button", { name: uiText(deliveryMessages.disableConfirm, { language }) })
        .click();
      await vi.waitFor(
        async () => {
          // The release is the same one, so the SDK does not announce a change.
          expect(await app.ota.refresh()).toBe(false);
          expect(await app.ota.getLocales()).toEqual(["fr-FR"]);
        },
        { timeout: RELEASE_TIMEOUT_MS, interval: 500 },
      );
      expect(await app.ota.getMessages("de")).toEqual(bundledGerman);
      expect(app.errors).toEqual(["unknown_locale"]);
      expect(await app.ota.getMessages("fr-CA")).toEqual(LIVE);

      // Playwright waits until the switch is no longer busy with the first change.
      await german.click();
      await vi.waitFor(
        async () => {
          await app.ota.refresh();
          expect(await app.ota.getLocales()).toEqual(["fr-FR", "de-DE"]);
        },
        { timeout: RELEASE_TIMEOUT_MS, interval: 500 },
      );
      expect(await app.ota.getMessages("de")).toEqual({ greeting: "Hallo" });
      expect(app.changes).toEqual([]);
    },
  );
});
