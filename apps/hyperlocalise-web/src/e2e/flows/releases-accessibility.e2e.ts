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

import { createDistributionDialogMessages as createMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/releases/_components/create-distribution-dialog.messages";
import { distributionChangeDialogsMessages as changeMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/releases/_components/distribution-change-dialogs.messages";
import { distributionDetailMessages as detailMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/releases/_components/distribution-detail.messages";
import { distributionSettingsDialogMessages as settingsMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/releases/_components/distribution-settings-dialog.messages";
import { releaseDistributionsTabMessages as tabMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/releases/_components/release-distributions-tab.messages";
import { releaseReviewDialogMessages as reviewMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/releases/_components/release-review-dialog.messages";
import { releasesOverviewMessages as overviewMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/releases/_components/releases-overview.messages";
import type { AppLocale } from "@/lib/app-i18n/locales";
import { loadErrorMessages } from "@/components/ui/load-error.messages";

import { getE2ePage, loginAsAdmin, useE2eBrowser } from "../fixtures/browser";
import { errorAlerts } from "../helpers/alerts";
import { seedTranslations } from "../helpers/content-editor-fixture";
import type { EmulatorIdentity } from "../helpers/emulator-identity";
import {
  changeTranslation,
  createLiveDistribution,
  evenVariants,
  openReleases,
  openReview,
  provisionReleasesFixture,
  RELEASE_TIMEOUT_MS,
  seedExperiment,
  setAppearance,
  signInWithHyperlab,
} from "../helpers/releases-fixture";
import { uiText } from "../helpers/ui-text";

const TEST_TIMEOUT = 120_000;
const DESKTOP = { width: 1280, height: 720 };
const PHONE = { width: 375, height: 812 };
/** WCAG AA for text of a normal size. */
const MIN_CONTRAST = 4.5;
const LONG_WORD = "Donaudampfschifffahrtselektrizitätenhauptbetriebswerkbauunterbeamten".repeat(4);
const LONG_TEXT = `${"Une traduction bien plus longue que le texte source. ".repeat(12)}${LONG_WORD}`;

/** The page itself must not scroll sideways: only a table may, inside its own box. */
async function expectNoSidewaysScroll(page: Page) {
  const { content, width } = await page.evaluate(() => ({
    content: document.documentElement.scrollWidth,
    width: document.documentElement.clientWidth,
  }));
  expect(content).toBeLessThanOrEqual(width);
}

async function expectInsideWindow(page: Page, locator: Locator) {
  const box = (await locator.boundingBox())!;
  const { width, height } = page.viewportSize()!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(width);
  expect(box.y + box.height).toBeLessThanOrEqual(height);
}

/** An open dialog fits the window, does not scroll sideways, and its last button can be reached. */
async function expectDialogFits(page: Page, dialog: Locator, action: Locator) {
  // The dialog may still be growing into place.
  await dialog.evaluate((element) =>
    Promise.all(element.getAnimations({ subtree: false }).map((animation) => animation.finished)),
  );
  await expectInsideWindow(page, dialog);
  const overflow = await dialog.evaluate((element) => {
    const parts = [element, ...element.querySelectorAll<HTMLElement>(".overflow-y-auto")];
    return Math.max(...parts.map((part) => part.scrollWidth - part.clientWidth));
  });
  expect(overflow).toBeLessThanOrEqual(0);
  await action.scrollIntoViewIfNeeded();
  await expectInsideWindow(page, action);
}

/** The contrast of an element's text with the first solid background behind it. */
async function textContrast(locator: Locator) {
  return locator.evaluate((element) => {
    const context = document.createElement("canvas").getContext("2d", {
      willReadFrequently: true,
    })!;
    const paint = (colors: string[]) => {
      context.clearRect(0, 0, 1, 1);
      for (const color of colors) {
        context.fillStyle = color;
        context.fillRect(0, 0, 1, 1);
      }
      return [...context.getImageData(0, 0, 1, 1).data] as [number, number, number, number];
    };
    const layers: string[] = [];
    for (let node: Element | null = element; node; node = node.parentElement) {
      const color = getComputedStyle(node).backgroundColor;
      layers.unshift(color);
      if (paint([color])[3] === 255) {
        break;
      }
    }
    const luminance = (rgb: number[]) => {
      const [red, green, blue] = rgb.slice(0, 3).map((value) => {
        const channel = value / 255;
        return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * red! + 0.7152 * green! + 0.0722 * blue!;
    };
    const background = luminance(paint(layers));
    const text = luminance(paint([...layers, getComputedStyle(element).color]));
    return {
      background,
      ratio: (Math.max(background, text) + 0.05) / (Math.min(background, text) + 0.05),
    };
  });
}

const hasFocusInside = (locator: Locator) =>
  locator.evaluate((element) => element.contains(document.activeElement));
const isFocused = (locator: Locator) =>
  locator.evaluate((element) => element === document.activeElement);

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

      async function expectFocusReturns(trigger: Locator, title: string) {
        await trigger.focus();
        await page.keyboard.press("Enter");
        const dialog = page.getByRole("dialog", { name: title });
        await dialog.waitFor();
        await expect.poll(() => hasFocusInside(dialog)).toBe(true);
        // Focus stays in the dialog, however far a person tabs.
        for (let press = 0; press < 25; press += 1) {
          await page.keyboard.press("Tab");
        }
        expect(await hasFocusInside(dialog)).toBe(true);
        await page.keyboard.press("Escape");
        // On a button with a tooltip, the first Escape only closes the tooltip.
        await dialog.waitFor({ state: "hidden", timeout: 1_000 }).catch(async () => {
          await page.keyboard.press("Escape");
          await dialog.waitFor({ state: "hidden" });
        });
        await expect.poll(() => isFocused(trigger)).toBe(true);
      }

      await openReleases(page, project);
      await expectFocusReturns(
        page.getByRole("button", { name: uiText(tabMessages.addButton) }),
        uiText(tabMessages.dialogTitle),
      );
      await expectFocusReturns(
        page.getByRole("button", {
          name: uiText(settingsMessages.openSettingsLabel, { name: "Keyboard" }),
        }),
        uiText(settingsMessages.title),
      );
      await expectFocusReturns(
        page.getByRole("button", { name: uiText(reviewMessages.openReview), exact: true }),
        uiText(reviewMessages.title, { name: "Keyboard" }),
      );

      await openReleases(page, project, { distribution: id });
      for (const [button, title] of [
        [detailMessages.move, uiText(changeMessages.moveTitle, { name: "Keyboard" })],
        [tabMessages.rotate, uiText(changeMessages.rotateTitle)],
        [tabMessages.revoke, uiText(changeMessages.revokeTitle, { name: "Keyboard" })],
      ] as const) {
        await expectFocusReturns(
          page.getByRole("button", { name: uiText(button), exact: true }),
          title,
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

    await page.getByRole("button", { name: uiText(tabMessages.addButton) }).click();
    const create = page.getByRole("dialog", { name: uiText(tabMessages.dialogTitle) });
    await create.getByRole("button", { name: uiText(createMessages.continue) }).click();
    for (const problem of [
      createMessages.nameRequired,
      createMessages.filesRequired,
      createMessages.localesRequired,
    ]) {
      await alert(uiText(problem)).waitFor();
    }
    await create.getByRole("button", { name: uiText(tabMessages.cancel) }).click();
    await create.waitFor({ state: "hidden" });

    const saving = "**/ota-distributions/*";
    await page.route(saving, (route) =>
      route.request().method() === "PATCH" ? route.abort() : route.fallback(),
    );
    await page
      .getByRole("button", {
        name: uiText(settingsMessages.openSettingsLabel, { name: "Errors" }),
      })
      .click();
    const settings = page.getByRole("dialog", { name: uiText(settingsMessages.title) });
    const name = settings.getByRole("textbox", { name: uiText(tabMessages.nameLabel) });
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
      .getByRole("button", { name: uiText(reviewMessages.openReview), exact: true })
      .click();
    const failed = alert(uiText(reviewMessages.loadFailed));
    await failed.waitFor({ timeout: RELEASE_TIMEOUT_MS });
    await page.unroute(reviewing);
    await failed.getByRole("button", { name: uiText(loadErrorMessages.retry) }).click();
    await page
      .getByRole("list", { name: uiText(reviewMessages.summaryLabel) })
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
      content.getByRole("searchbox"),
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
    await review.getByRole("button", { name: uiText(reviewMessages.cancel) }).click();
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
      settings.getByRole("button", { name: uiText(tabMessages.cancel) }),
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
      review.getByText(uiText(reviewMessages.summaryUpdated, { count: 1 })),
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
      await review.getByRole("button", { name: uiText(reviewMessages.cancel) }).click();
      await review.waitFor({ state: "hidden" });

      // The app has no right-to-left language yet, so the test turns the page around itself.
      await openReleases(page, project);
      await page.evaluate(() => {
        document.documentElement.dir = "rtl";
      });
      const tab = (label: Parameters<typeof uiText>[0]) =>
        page.getByRole("tab", { name: uiText(label), exact: true });
      const first = (await tab(overviewMessages.tabDistributions).boundingBox())!;
      const last = (await tab(overviewMessages.tabActivity).boundingBox())!;
      expect(first.x).toBeGreaterThan(last.x);
      await expectNoSidewaysScroll(page);
      await page
        .getByRole("button", { name: uiText(reviewMessages.openReview), exact: true })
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
        await page
          .getByRole("tab", {
            name: uiText(overviewMessages.tabDistributions, undefined, "de-DE"),
            exact: true,
          })
          .waitFor();
        await expectNoSidewaysScroll(page);
      }
      await expectExperimentsFit(page, experiment, "de-DE");
    }
  });
});
