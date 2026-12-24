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
 * HL-1495: publishing translations to apps from a project's Releases page. Every test reads the
 * public address too, because what apps get is the point of the page.
 */
import { randomUUID } from "node:crypto";

import { describe, expect, it } from "vite-plus/test";

import { createDistributionDialogMessages as createMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/releases/_components/create-distribution-dialog.messages";
import { distributionChangeDialogsMessages as changeMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/releases/_components/distribution-change-dialogs.messages";
import { distributionDetailMessages as detailMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/releases/_components/distribution-detail.messages";
import { distributionSettingsDialogMessages as settingsMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/releases/_components/distribution-settings-dialog.messages";
import { releaseDistributionsTabMessages as tabMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/releases/_components/release-distributions-tab.messages";
import { releaseReviewDialogMessages as reviewMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/releases/_components/release-review-dialog.messages";

import {
  getE2ePage,
  loginAsAdmin,
  openDialog,
  useE2eBrowser,
  waitForSettledPage,
} from "../fixtures/browser";
import { errorAlerts } from "../helpers/alerts";
import { seedTranslations } from "../helpers/content-editor-fixture";
import {
  changeTranslation,
  createBucket,
  createDistribution,
  createLiveDistribution,
  openReleases,
  openReview,
  provisionReleasesFixture,
  publicStatus,
  readLiveStrings,
  readPublicJson,
  RELEASE_TIMEOUT_MS,
  seedDestination,
  SOURCE_PATH,
} from "../helpers/releases-fixture";
import { languageNameText, languageOptionText, uiPattern, uiText } from "../helpers/ui-text";

const TEST_TIMEOUT = 120_000;

function newBucketName() {
  return `e2e-ota-${randomUUID().slice(0, 12)}`;
}

describe("Releases: publishing", () => {
  useE2eBrowser();

  // @journey deliver.release
  it(
    "publishes a first release with working receipt links, then shows what lost approval removes",
    { timeout: TEST_TIMEOUT },
    async () => {
      const page = getE2ePage();
      const identity = await loginAsAdmin(page);
      const project = await provisionReleasesFixture(identity);

      await openReleases(page, project);
      const create = await openDialog(
        page,
        page.getByRole("button", { name: uiText(tabMessages.addButton) }),
        uiText(tabMessages.dialogTitle),
      );
      await create.getByRole("textbox", { name: uiText(tabMessages.nameLabel) }).fill("Mobile app");
      await create.getByRole("checkbox", { name: SOURCE_PATH }).click();
      await create.getByRole("checkbox", { name: languageOptionText("fr-FR") }).click();
      await create.getByRole("button", { name: uiText(createMessages.continue) }).click();
      await create.getByRole("button", { name: uiText(createMessages.create) }).click();
      await create.waitFor({ state: "hidden", timeout: RELEASE_TIMEOUT_MS });
      await page.getByText(uiText(detailMessages.unreleasedTitle)).waitFor();

      const first = await openReview(page, "Mobile app", { isFirst: true });
      await first.getByText(uiText(reviewMessages.firstRelease)).waitFor();
      await first.getByText(uiText(reviewMessages.summaryAdded, { count: 2 })).waitFor();
      await first
        .getByRole("button", { name: uiText(reviewMessages.publish, { count: 2 }) })
        .click();

      const receipt = page.getByTestId("release-receipt");
      await receipt
        .getByText(uiText(reviewMessages.publishedTitle, { sequence: 1 }))
        .waitFor({ timeout: RELEASE_TIMEOUT_MS });
      // The stack has no CDN to clear, and the receipt has to say so.
      await receipt.getByText(uiText(reviewMessages.cacheWarningTitle)).waitFor();
      const manifestUrl = (await receipt.getByText(/\/manifest\.json$/).textContent())!.trim();
      await readPublicJson(manifestUrl);
      const exampleUrl = await receipt
        .getByRole("link", { name: uiText(reviewMessages.openExample) })
        .getAttribute("href");
      // "save" is not approved, so apps must not get it.
      expect(await readPublicJson(exampleUrl!)).toEqual({
        greeting: "Bonjour",
        farewell: "Au revoir",
      });
      await first.getByRole("button", { name: uiText(reviewMessages.done) }).click();
      await first.waitFor({ state: "hidden" });

      // Publishing loads the review once more. A change made before that answer would be missed.
      await waitForSettledPage(page);
      await changeTranslation(project, "farewell", { status: "needs_review" });
      const second = await openReview(page, "Mobile app");
      await second.getByText(uiPattern(reviewMessages.comparedWithLive, { sequence: 1 })).waitFor();
      await second.getByText(uiText(reviewMessages.summaryRemoved, { count: 1 })).waitFor();
      await second.getByText(uiText(reviewMessages.summaryLostApproval, { count: 1 })).waitFor();
      await second
        .getByRole("button", { name: uiText(reviewMessages.filterRemoved), exact: true })
        .click();
      const removed = second.getByRole("listitem").filter({ hasText: "farewell" });
      await removed.getByText("Au revoir").waitFor();
      await removed.getByText(uiPattern(reviewMessages.reasonLostApproval)).waitFor();
      expect(await readLiveStrings(manifestUrl)).toHaveProperty("farewell");

      await second
        .getByRole("button", { name: uiText(reviewMessages.publish, { count: 1 }) })
        .click();
      await receipt
        .getByText(uiText(reviewMessages.publishedTitle, { sequence: 2 }))
        .waitFor({ timeout: RELEASE_TIMEOUT_MS });
      expect(await readLiveStrings(manifestUrl)).toEqual({ greeting: "Bonjour" });
    },
  );

  // @journey deliver.release.stale
  it(
    "refuses to publish a review that went stale, and publishes the updated one",
    { timeout: TEST_TIMEOUT },
    async () => {
      const page = getE2ePage();
      const identity = await loginAsAdmin(page);
      const project = await provisionReleasesFixture(identity);
      const { id, manifestUrl } = await createLiveDistribution(page, project, { name: "Stale" });

      await changeTranslation(project, "greeting", { text: "Salut" });
      await openReleases(page, project, { distribution: id });
      const review = await openReview(page, "Stale");
      await review.getByText("Salut", { exact: true }).waitFor();
      // Someone approves another change while this review is open.
      await changeTranslation(project, "farewell", { text: "À bientôt" });
      const publish = review.getByRole("button", {
        name: uiText(reviewMessages.publish, { count: 2 }),
      });
      await publish.click();

      await errorAlerts(page)
        .filter({ hasText: uiText(reviewMessages.staleTitle) })
        .waitFor({ timeout: RELEASE_TIMEOUT_MS });
      await review.getByText("À bientôt", { exact: true }).waitFor();
      expect(await readLiveStrings(manifestUrl)).toEqual({
        greeting: "Bonjour",
        farewell: "Au revoir",
      });

      await publish.click();
      await page
        .getByTestId("release-receipt")
        .getByText(uiText(reviewMessages.publishedTitle, { sequence: 2 }))
        .waitFor({ timeout: RELEASE_TIMEOUT_MS });
      expect(await readLiveStrings(manifestUrl)).toEqual({
        greeting: "Salut",
        farewell: "À bientôt",
      });
    },
  );

  // @journey deliver.release.failed
  it(
    "says nothing went live when the bucket refuses the files, and publishes on a retry",
    { timeout: TEST_TIMEOUT },
    async () => {
      const page = getE2ePage();
      const identity = await loginAsAdmin(page);
      const project = await provisionReleasesFixture(identity);
      const bucket = newBucketName();
      const destinationId = await seedDestination(project, { name: "Own bucket", bucket });
      const { id } = await createDistribution(page, project, { name: "Retry", destinationId });

      await openReleases(page, project, { distribution: id });
      const review = await openReview(page, "Retry", { isFirst: true });
      await review
        .getByRole("button", { name: uiText(reviewMessages.publish, { count: 2 }) })
        .click();
      const failure = errorAlerts(page).filter({ hasText: uiText(reviewMessages.failedTitle) });
      await failure.waitFor({ timeout: RELEASE_TIMEOUT_MS });
      await failure.getByText(uiText(reviewMessages.stillUnpublished)).waitFor();

      await createBucket(bucket);
      await review.getByRole("button", { name: uiText(reviewMessages.publishAgain) }).click();
      const receipt = page.getByTestId("release-receipt");
      await receipt
        .getByText(uiPattern(reviewMessages.publishedTitle))
        .waitFor({ timeout: RELEASE_TIMEOUT_MS });
      await receipt.getByText("Own bucket", { exact: true }).waitFor();
      await receipt.getByText(uiText(reviewMessages.cacheCustomerCdn)).waitFor();
      const manifestUrl = (await receipt.getByText(/\/manifest\.json$/).textContent())!.trim();
      expect(manifestUrl).toContain(bucket);
      expect(await readLiveStrings(manifestUrl)).toHaveProperty("greeting", "Bonjour");
    },
  );

  // @journey deliver.release.settings
  it(
    "keeps the live release when settings are saved without publishing",
    { timeout: TEST_TIMEOUT },
    async () => {
      const page = getE2ePage();
      const identity = await loginAsAdmin(page);
      const project = await provisionReleasesFixture(identity, {
        targetLocales: ["fr-FR", "de-DE"],
      });
      await seedTranslations(project, "de-DE", { greeting: { text: "Hallo", status: "approved" } });
      const { id, manifestUrl } = await createLiveDistribution(page, project, {
        name: "Edited",
        locales: ["fr-FR", "de-DE"],
      });
      const before = await readPublicJson(manifestUrl);

      await openReleases(page, project);
      const settings = await openDialog(
        page,
        page.getByRole("button", {
          name: uiText(settingsMessages.openSettingsLabel, { name: "Edited" }),
        }),
        uiText(settingsMessages.title),
      );
      await settings.getByRole("checkbox", { name: languageOptionText("de-DE") }).click();
      await settings
        .getByText(uiPattern(settingsMessages.removedLocales))
        .getByText(languageNameText("de-DE"))
        .waitFor();
      await settings.getByRole("button", { name: uiText(settingsMessages.save) }).click();
      await settings.waitFor({ state: "hidden", timeout: RELEASE_TIMEOUT_MS });
      await page
        .getByRole("row")
        .filter({ hasText: "Edited" })
        .getByText(uiText(settingsMessages.unreleasedBadge))
        .waitFor();

      expect(await readPublicJson(manifestUrl)).toEqual(before);
      expect(await readLiveStrings(manifestUrl, "de-DE")).toEqual({ greeting: "Hallo" });

      await openReleases(page, project, { distribution: id });
      const review = await openReview(page, "Edited");
      const removed = review.getByRole("listitem").filter({ hasText: "Hallo" });
      await removed.getByText(uiText(reviewMessages.reasonLocaleRemoved)).waitFor();
    },
  );
});

describe("Releases: moving a distribution", () => {
  useE2eBrowser();

  // @journey deliver.release.move
  it(
    "keeps apps on the old address when the new one cannot be checked",
    { timeout: TEST_TIMEOUT },
    async () => {
      const page = getE2ePage();
      const identity = await loginAsAdmin(page);
      const project = await provisionReleasesFixture(identity);
      const bucket = newBucketName();
      await createBucket(bucket);
      // The server only checks public HTTPS addresses, and `seedDestination` saves a local one.
      await seedDestination(project, { name: "Private bucket", bucket });
      const { id, manifestUrl } = await createLiveDistribution(page, project, { name: "Stays" });

      await openReleases(page, project, { distribution: id });
      const move = await openDialog(
        page,
        page.getByRole("button", { name: uiText(detailMessages.move), exact: true }),
        uiText(changeMessages.moveTitle, { name: "Stays" }),
      );
      await move.getByRole("radio", { name: "Private bucket" }).click();
      await move.getByRole("button", { name: uiText(changeMessages.moveConfirm) }).click();
      const failure = errorAlerts(page).filter({ hasText: uiText(changeMessages.failedTitle) });
      await failure.waitFor({ timeout: RELEASE_TIMEOUT_MS });
      await failure.getByText(manifestUrl).waitFor();

      expect(await readLiveStrings(manifestUrl)).toHaveProperty("greeting", "Bonjour");
    },
  );

  // @journey deliver.release.move
  it(
    "serves both addresses after a move, until the old files are deleted",
    { timeout: TEST_TIMEOUT },
    async () => {
      const page = getE2ePage();
      const identity = await loginAsAdmin(page);
      const project = await provisionReleasesFixture(identity);
      const bucket = newBucketName();
      await createBucket(bucket);
      const destinationId = await seedDestination(project, { name: "Old bucket", bucket });
      const { id, manifestUrl: oldUrl } = await createLiveDistribution(page, project, {
        name: "Moves",
        destinationId,
      });

      await openReleases(page, project, { distribution: id });
      const move = await openDialog(
        page,
        page.getByRole("button", { name: uiText(detailMessages.move), exact: true }),
        uiText(changeMessages.moveTitle, { name: "Moves" }),
      );
      await move.getByRole("radio", { name: uiText(tabMessages.hostedCdn) }).click();
      await move.getByRole("button", { name: uiText(changeMessages.moveConfirm) }).click();
      await move
        .getByText(uiText(changeMessages.movedTitle))
        .waitFor({ timeout: RELEASE_TIMEOUT_MS });
      const urls = await move.getByText(/\/manifest\.json$/).allTextContents();
      const newUrl = urls.find((url) => url !== oldUrl)!;
      expect(urls).toContain(oldUrl);
      await move
        .getByRole("button", { name: uiText(changeMessages.close), exact: true })
        .last()
        .click();
      await move.waitFor({ state: "hidden" });

      const live = { greeting: "Bonjour", farewell: "Au revoir" };
      expect(await readLiveStrings(newUrl)).toEqual(live);
      expect(await readLiveStrings(oldUrl)).toEqual(live);

      const address = page.getByRole("listitem").filter({ hasText: oldUrl });
      await address.getByText(uiText(detailMessages.stillServed)).waitFor();
      await address.getByRole("button", { name: uiText(detailMessages.deleteFiles) }).click();
      await page
        .getByRole("alertdialog", { name: uiText(detailMessages.deleteFilesTitle) })
        .getByRole("button", { name: uiText(detailMessages.deleteFiles) })
        .click();
      await address
        .getByText(uiText(detailMessages.cleaned))
        .waitFor({ timeout: RELEASE_TIMEOUT_MS });
      expect(await publicStatus(oldUrl)).toBe(404);
      expect(await readLiveStrings(newUrl)).toEqual(live);
    },
  );
});
