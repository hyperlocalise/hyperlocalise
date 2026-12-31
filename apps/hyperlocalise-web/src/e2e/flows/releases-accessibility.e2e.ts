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
 * HL-1495: the Releases page with a keyboard, a screen reader's roles, a small screen, the dark
 * theme, right-to-left text and long translations.
 *
 * What this stack cannot show is listed in docs/contributing/e2e-testing.mdx, under Releases.
 */
import type { Locator, Page } from "playwright";
import { afterEach, describe, expect, it } from "vite-plus/test";

import type { AppLocale } from "@/lib/app-i18n/locales";
import { formDialogMessages } from "@/components/ui/form-dialog.messages";
import { loadErrorMessages } from "@/components/ui/load-error.messages";

import { getE2ePage, loginAsAdmin, useE2eBrowser } from "../fixtures/browser";
import { errorAlerts } from "../helpers/alerts";
import { seedTranslations } from "../helpers/content-editor-fixture";
import {
  DESKTOP,
  LONG_TEXT,
  LONG_WORD,
  MIN_CONTRAST,
  PHONE,
  expectDialogFits,
  expectDialogReturnsFocus,
  expectFocusReturns,
  expectInsideWindow,
  expectNoSidewaysScroll,
  textContrast,
} from "../helpers/accessibility";
import type { EmulatorIdentity } from "../helpers/emulator-identity";
import {
  changeTranslation,
  createLiveDistribution,
  evenVariants,
  distributionAction,
  distributionMenu,
  openReleases,
  openReview,
  provisionReleasesFixture,
  RELEASE_TIMEOUT_MS,
  seedExperiment,
  setAppearance,
  signInWithHyperlab,
} from "../helpers/releases-fixture";
import { uiText } from "../helpers/ui-text";
import { releasesOverviewMessages as overviewMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/releases/_components/releases-overview.messages";
import { distributionsMessages } from "@/packages/releases/browsing-distributions/distributions.messages";
import { distributionChangeDialogsMessages as changeMessages } from "@/packages/releases/changing-distributions/distribution-change-dialogs.messages";
import { releaseReviewDialogMessages as reviewMessages } from "@/packages/releases/reviewing-releases/release-review-dialog.messages";
import { createDistributionDialogMessages as createMessages } from "@/packages/releases/setting-up-distributions/create-distribution-dialog.messages";
import { distributionFieldsMessages } from "@/packages/releases/setting-up-distributions/distribution-fields.messages";
import { distributionSettingsDialogMessages as settingsMessages } from "@/packages/releases/setting-up-distributions/distribution-settings-dialog.messages";
import { distributionDetailMessages as detailMessages } from "@/packages/releases/viewing-distributions/distribution-detail.messages";

const TEST_TIMEOUT = 120_000;

/** A view of the Releases page. Its name may end with how many there are. */
function viewButton(page: Page, label: Parameters<typeof uiText>[0], locale?: AppLocale) {
  return page
    .getByTestId("page-project-releases")
    .getByRole("button", { name: uiText(label, undefined, locale) })
    .and(page.locator("[aria-pressed]"));
}

describe("Releases: keyboard and announcements", () => {
  useE2eBrowser();

  // @journey home.devices > deliver.access
  it(
    "opens each dialog from the keyboard and gives focus back to its button",
    { timeout: TEST_TIMEOUT },
    async () => {
      const page = getE2ePage();
      const identity = await loginAsAdmin(page);
      const project = await provisionReleasesFixture(identity);
      const { id } = await createLiveDistribution(page, project, { name: "Keyboard" });

      await openReleases(page, project);
      await expectFocusReturns(
        page,
        page.getByRole("button", { name: uiText(distributionsMessages.addButton) }),
        uiText(createMessages.dialogTitle),
      );
      const rowMenu = distributionMenu(page, "Keyboard", "list");
      await (await distributionAction(page, "Keyboard", detailMessages.settings, "list")).click();
      await expectDialogReturnsFocus(
        page,
        page.getByRole("dialog", { name: uiText(settingsMessages.title) }),
        rowMenu,
      );
      await expectFocusReturns(
        page,
        page.getByRole("button", { name: uiText(distributionsMessages.openReview), exact: true }),
        uiText(reviewMessages.title, { name: "Keyboard" }),
      );

      await openReleases(page, project, { distribution: id });
      for (const [button, title] of [
        [detailMessages.move, uiText(changeMessages.moveTitle, { name: "Keyboard" })],
        [changeMessages.rotate, uiText(changeMessages.rotateTitle)],
        [detailMessages.revoke, uiText(changeMessages.revokeTitle, { name: "Keyboard" })],
      ] as const) {
        await (await distributionAction(page, "Keyboard", button)).click();
        await expectDialogReturnsFocus(
          page,
          page
            .getByRole("dialog", { name: title })
            .or(page.getByRole("alertdialog", { name: title })),
          distributionMenu(page, "Keyboard"),
        );
      }
    },
  );

  // @journey deliver.access
  it("announces what is missing and what failed", { timeout: TEST_TIMEOUT }, async () => {
    const page = getE2ePage();
    const identity = await loginAsAdmin(page);
    const project = await provisionReleasesFixture(identity);
    await createLiveDistribution(page, project, { name: "Errors" });
    await openReleases(page, project);
    const alert = (text: string) => errorAlerts(page).filter({ hasText: text });

    await page.getByRole("button", { name: uiText(distributionsMessages.addButton) }).click();
    const create = page.getByRole("dialog", { name: uiText(createMessages.dialogTitle) });
    await create.getByRole("button", { name: uiText(createMessages.create) }).click();
    for (const problem of [
      createMessages.nameRequired,
      createMessages.filesRequired,
      createMessages.localesRequired,
    ]) {
      await alert(uiText(problem)).waitFor();
    }
    await create.getByRole("button", { name: uiText(changeMessages.cancel) }).click();
    await create.waitFor({ state: "hidden" });

    const saving = "**/ota-distributions/*";
    await page.route(saving, (route) =>
      route.request().method() === "PATCH" ? route.abort() : route.fallback(),
    );
    await (await distributionAction(page, "Errors", detailMessages.settings, "list")).click();
    const settings = page.getByRole("dialog", { name: uiText(settingsMessages.title) });
    const name = settings.getByRole("textbox", {
      name: uiText(distributionFieldsMessages.nameLabel),
    });
    await name.fill("Renamed");
    await settings.getByRole("button", { name: uiText(settingsMessages.save) }).click();
    await alert(uiText(settingsMessages.saveFailedTitle)).waitFor();
    expect(await name.inputValue()).toBe("Renamed");
    await page.unroute(saving);
    await settings.getByRole("button", { name: uiText(settingsMessages.save) }).click();
    await settings.waitFor({ state: "hidden", timeout: RELEASE_TIMEOUT_MS });

    const reviewing = "**/ota-distributions/*/review";
    await page.route(reviewing, (route) =>
      route.fulfill({ status: 500, contentType: "application/json", body: "{}" }),
    );
    await page
      .getByRole("button", { name: uiText(distributionsMessages.openReview), exact: true })
      .click();
    const failed = alert(uiText(reviewMessages.loadFailed));
    await failed.waitFor({ timeout: RELEASE_TIMEOUT_MS });
    await page.unroute(reviewing);
    await failed.getByRole("button", { name: uiText(loadErrorMessages.retry) }).click();
    await page
      .getByRole("radiogroup", { name: uiText(reviewMessages.changeFilterLabel) })
      .waitFor({ timeout: RELEASE_TIMEOUT_MS });
  });
});

describe("Releases: layout", () => {
  useE2eBrowser();

  afterEach(async () => {
    await getE2ePage().setViewportSize(DESKTOP);
  });

  /** A live distribution whose next release has a very long translation in it. */
  async function openLongReview(page: Page, identity: EmulatorIdentity) {
    const project = await provisionReleasesFixture(identity);
    const name = `A distribution with a long name ${LONG_WORD.slice(0, 60)}`;
    const { id } = await createLiveDistribution(page, project, { name });
    await changeTranslation(project, "greeting", { text: LONG_TEXT });
    return { project, id, name };
  }

  /** An experiment with a long name that uses this distribution and one of another project. */
  async function seedLongExperiment(
    page: Page,
    { identity, authorization }: Awaited<ReturnType<typeof signInWithHyperlab>>,
    distributionId: string,
  ) {
    const other = await provisionReleasesFixture(identity, { namePrefix: "Other" });
    const otherPack = await createLiveDistribution(page, other, { name: "Other pack" });
    const name = `An experiment with a long name ${LONG_WORD.slice(0, 60)}`;
    await seedExperiment(authorization, other.organizationSlug, {
      name,
      variants: evenVariants("long", { control: distributionId, treatment: otherPack.id }),
    });
    return name;
  }

  /** The list with this experiment fits, and only its table may scroll sideways. */
  async function expectExperimentsFit(page: Page, name: string, locale?: AppLocale) {
    const content = page.getByTestId("page-project-releases");
    await content.getByRole("link", { name, exact: true }).waitFor();
    await expectNoSidewaysScroll(page);
    for (const control of [
      // The tab's only select. Without its name: a new label has no German until the next sync.
      content.getByRole("combobox"),
      content.getByRole("link", {
        name: uiText(overviewMessages.openInHyperlab, undefined, locale),
      }),
    ]) {
      await expectInsideWindow(page, control);
    }
  }

  // @journey home.devices > deliver.access
  it("fits a phone, with long names and translations", { timeout: TEST_TIMEOUT }, async () => {
    const page = getE2ePage();
    const session = await signInWithHyperlab(page);
    const { project, id, name } = await openLongReview(page, session.identity);
    const experiment = await seedLongExperiment(page, session, id);
    await page.setViewportSize(PHONE);

    for (const tab of ["distributions", "activity"]) {
      await openReleases(page, project, { tab });
      await expectNoSidewaysScroll(page);
    }
    await openReleases(page, project, { tab: "experiments" });
    await expectExperimentsFit(page, experiment);
    const row = page.getByRole("row").filter({ hasText: experiment });
    await row.getByText(uiText(overviewMessages.usesThisProject)).waitFor();
    await row.getByText(uiText(overviewMessages.experimentSpansProjects, { count: 2 })).waitFor();
    await openReleases(page, project, { distribution: id });
    await page.getByTestId("distribution-detail").waitFor();
    await expectNoSidewaysScroll(page);

    const review = await openReview(page, name);
    await review.getByText(LONG_TEXT).waitFor();
    await expectDialogFits(
      page,
      review,
      review.getByRole("button", { name: uiText(reviewMessages.publish, { count: 2 }) }),
    );
    await review.getByRole("button", { name: uiText(formDialogMessages.cancel) }).click();
    await review.waitFor({ state: "hidden" });

    await page
      .getByTestId("distribution-detail")
      .getByRole("button", { name: uiText(detailMessages.settings), exact: true })
      .first()
      .click();
    const settings = page.getByRole("dialog", { name: uiText(settingsMessages.title) });
    await settings.waitFor();
    await expectDialogFits(
      page,
      settings,
      settings.getByRole("button", { name: uiText(changeMessages.cancel) }),
    );
  });

  // @journey home.devices > deliver.access
  it("stays readable in the dark theme", { timeout: TEST_TIMEOUT }, async () => {
    const page = getE2ePage();
    const identity = await loginAsAdmin(page);
    const project = await provisionReleasesFixture(identity);
    const { id } = await createLiveDistribution(page, project, { name: "Dark" });
    await changeTranslation(project, "greeting", { text: "Salut" });
    await setAppearance(project, { theme: "dark" });

    await openReleases(page, project, { distribution: id });
    await page.locator("html.dark").waitFor({ state: "attached" });
    const review = await openReview(page, "Dark");
    for (const text of [
      review.getByRole("heading", { name: uiText(reviewMessages.title, { name: "Dark" }) }),
      review.getByText("Salut", { exact: true }),
      review.getByText("Bonjour", { exact: true }),
      review.getByText(uiText(reviewMessages.badgeUpdated), { exact: true }).last(),
      review.getByRole("button", { name: uiText(reviewMessages.publish, { count: 2 }) }),
    ]) {
      expect((await textContrast(text)).ratio).toBeGreaterThanOrEqual(MIN_CONTRAST);
    }
    const { background } = await textContrast(review);
    expect(background).toBeLessThan(0.1);
  });

  // @journey deliver.access
  it(
    "mirrors for right-to-left, and shows Arabic from the right in any layout",
    { timeout: TEST_TIMEOUT },
    async () => {
      const page = getE2ePage();
      const identity = await loginAsAdmin(page);
      const project = await provisionReleasesFixture(identity, { targetLocales: ["ar-SA"] });
      await seedTranslations(project, "ar-SA", { greeting: { text: "مرحبا", status: "approved" } });
      const { id } = await createLiveDistribution(page, project, {
        name: "Arabic",
        locales: ["ar-SA"],
      });
      await changeTranslation(project, "greeting", { text: "أهلا وسهلا" }, "ar-SA");
      const directionOf = (locator: Locator) =>
        locator.evaluate((element) => getComputedStyle(element).direction);

      await openReleases(page, project, { distribution: id });
      const review = await openReview(page, "Arabic");
      expect(await directionOf(review)).toBe("ltr");
      expect(await directionOf(review.getByText("أهلا وسهلا", { exact: true }))).toBe("rtl");
      await review.getByRole("button", { name: uiText(formDialogMessages.cancel) }).click();
      await review.waitFor({ state: "hidden" });

      // The app has no right-to-left language yet, so the test turns the page around itself.
      await openReleases(page, project);
      await page.evaluate(() => {
        document.documentElement.dir = "rtl";
      });
      const tab = (label: Parameters<typeof uiText>[0]) => viewButton(page, label);
      const first = (await tab(overviewMessages.tabDistributions).boundingBox())!;
      const last = (await tab(overviewMessages.tabActivity).boundingBox())!;
      expect(first.x).toBeGreaterThan(last.x);
      await expectNoSidewaysScroll(page);
      await page
        .getByRole("button", { name: uiText(distributionsMessages.openReview), exact: true })
        .click();
      const mirrored = page.getByRole("dialog", {
        name: uiText(reviewMessages.title, { name: "Arabic" }),
      });
      await mirrored.getByText("أهلا وسهلا", { exact: true }).waitFor({
        timeout: RELEASE_TIMEOUT_MS,
      });
      expect(await directionOf(mirrored)).toBe("rtl");
      await expectDialogFits(
        page,
        mirrored,
        mirrored.getByRole("button", { name: uiText(reviewMessages.publish, { count: 1 }) }),
      );
    },
  );

  // @journey deliver.access
  it("has room for longer interface languages", { timeout: TEST_TIMEOUT }, async () => {
    const page = getE2ePage();
    const session = await signInWithHyperlab(page);
    const project = await provisionReleasesFixture(session.identity);
    const { id } = await createLiveDistribution(page, project, { name: "Lang" });
    const experiment = await seedLongExperiment(page, session, id);

    await setAppearance(project, { locale: "de-DE" });

    for (const viewport of [DESKTOP, PHONE]) {
      await page.setViewportSize(viewport);
      const queries: Record<string, string>[] = [{}, { distribution: id }, { tab: "experiments" }];
      for (const query of queries) {
        await openReleases(page, project, query, "de-DE");
        await (
          query.distribution
            ? page.getByTestId("distribution-detail")
            : viewButton(page, overviewMessages.tabDistributions, "de-DE")
        ).waitFor();
        await expectNoSidewaysScroll(page);
      }
      await expectExperimentsFit(page, experiment, "de-DE");
    }
  });
});
