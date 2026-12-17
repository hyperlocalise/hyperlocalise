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
import { eq } from "drizzle-orm";
import type { Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { downloadTranslationsDialogMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/files/_components/download-translations-dialog.messages";
import { projectFileTreeContextMenuMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/files/_components/project-file-tree-context-menu.messages";
import { projectSettingsPageContentMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/settings/_components/project-settings-page-content.messages";
import { projectTargetLocaleRemovalDialogMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/settings/_components/project-target-locale-removal-dialog.messages";
import { db, schema } from "@/lib/database/client";
import { formatLocaleOptionLabel } from "@/lib/i18n/locale-display-names.messages";

import { organizationPath } from "../constants";
import {
  getE2ePage,
  loginAsAdmin,
  openPage,
  useE2eBrowser,
  waitForSettledPage,
} from "../fixtures/browser";
import {
  editorRow,
  openContentEditor,
  readTranslations,
  seedTranslations,
} from "../helpers/content-editor-fixture";
import {
  provisionNativeProjectFixture,
  type NativeProjectFixture,
} from "../helpers/issue-sheet-fixture";
import {
  chooseFileAction,
  downloadApprovedTranslations,
  openFilesPage,
  uploadFileInBrowser,
} from "../helpers/project-files";
import { BACKGROUND_WORK } from "../helpers/public-api";
import { uiText } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 300_000;
const UI_TIMEOUT_MS = 30_000;
/** Time for a save to reach the database after the click. */
const SAVED = { timeout: 15_000, interval: 250 };

const SOURCE_FILE_NAME = "cart.json";
const SOURCE = {
  title: "Your cart",
  open: "Open the cart",
  help: "Need a hand?",
};
/** One translation in each state, because a language must come back with its review work. */
const FRENCH = {
  title: { text: "Votre panier", status: "approved" },
  open: { text: "Ouvrir le panier", status: "draft" },
  help: { text: "Besoin d'aide ?", status: "needs_review" },
} as const;
const GERMAN = {
  title: { text: "Ihr Warenkorb", status: "approved" },
} as const;

async function readTargetLocales(projectId: string) {
  const [project] = await db
    .select({ targetLocales: schema.projects.targetLocales })
    .from(schema.projects)
    .where(eq(schema.projects.id, projectId));
  return project?.targetLocales;
}

/** Opens a project's locale settings and clicks a target language, which adds or removes it. */
async function toggleTargetLocale(page: Page, project: NativeProjectFixture, locale: string) {
  await openPage(
    page,
    organizationPath(
      project.organizationSlug,
      `/projects/${project.projectId}/settings?section=locales`,
    ),
    "page-project-settings",
  );
  // The button does nothing before the page hydrates.
  await waitForSettledPage(page);
  await page
    .getByRole("button", {
      name: formatLocaleOptionLabel({ formatMessage: (message) => uiText(message) }, locale),
      exact: true,
    })
    .click({ timeout: UI_TIMEOUT_MS });
}

/** The button that saves the locale settings. */
function saveLocalesButton(page: Page) {
  return page.getByRole("button", {
    name: uiText(projectSettingsPageContentMessages.saveLocalesSettings),
    exact: true,
  });
}

/** Waits for the message that the locales are saved. Until then, leaving the page asks first. */
async function waitForLocalesSaved(page: Page) {
  await page
    .locator("[data-sonner-toast]")
    .filter({ hasText: uiText(projectSettingsPageContentMessages.localesSaved) })
    .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
}

describe("project languages", () => {
  useE2eBrowser();

  it(
    "keeps the translations of a removed language and brings them back with it",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const identity = await loginAsAdmin(page);
      // Two languages, because a project cannot be left without one.
      const project = await provisionNativeProjectFixture(identity, "Languages E2E", {
        targetLocales: ["de-DE", "fr-FR"],
      });
      const { projectId } = project;

      await uploadFileInBrowser(page, project, {
        name: SOURCE_FILE_NAME,
        mimeType: "application/json",
        content: `${JSON.stringify(SOURCE, null, 2)}\n`,
      });
      await vi.waitFor(async () => {
        const keys = await db
          .select({ key: schema.projectTranslationKeys.key })
          .from(schema.projectTranslationKeys)
          .where(eq(schema.projectTranslationKeys.projectId, projectId));
        expect(keys.map(({ key }) => key).sort()).toEqual(Object.keys(SOURCE).sort());
      }, BACKGROUND_WORK);
      await seedTranslations(project, "fr-FR", FRENCH);
      await seedTranslations(project, "de-DE", GERMAN);

      const expectTranslationsKept = async () => {
        expect(await readTranslations(projectId, "fr-FR")).toEqual(FRENCH);
        expect(await readTranslations(projectId, "de-DE")).toEqual(GERMAN);
      };

      await toggleTargetLocale(page, project, "fr-FR");
      await saveLocalesButton(page).click();
      const confirm = page.getByRole("alertdialog", {
        name: uiText(projectTargetLocaleRemovalDialogMessages.title, { count: 1 }),
      });
      await confirm
        .getByRole("button", {
          name: uiText(projectTargetLocaleRemovalDialogMessages.cancel),
          exact: true,
        })
        .click({ timeout: UI_TIMEOUT_MS });
      await confirm.waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
      // The change still waits to be saved.
      expect(await saveLocalesButton(page).isEnabled()).toBe(true);
      expect(await readTargetLocales(projectId)).toEqual(["de-DE", "fr-FR"]);

      await saveLocalesButton(page).click();
      await confirm
        .getByRole("button", {
          name: uiText(projectTargetLocaleRemovalDialogMessages.confirm),
          exact: true,
        })
        .click({ timeout: UI_TIMEOUT_MS });
      await vi.waitFor(async () => {
        expect(await readTargetLocales(projectId)).toEqual(["de-DE"]);
      }, SAVED);
      await waitForLocalesSaved(page);
      await expectTranslationsKept();

      await openFilesPage(page, project, SOURCE_FILE_NAME);
      await chooseFileAction(page, SOURCE_FILE_NAME, projectFileTreeContextMenuMessages.download);
      const downloadDialog = page.getByRole("dialog", {
        name: uiText(downloadTranslationsDialogMessages.title),
      });
      await downloadDialog
        .getByRole("radio", { name: "de-DE", exact: true })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      expect(await downloadDialog.getByRole("radio", { name: "fr-FR", exact: true }).count()).toBe(
        0,
      );

      await toggleTargetLocale(page, project, "fr-FR");
      // Only removing a language asks first, so this click saves.
      await saveLocalesButton(page).click();
      await vi.waitFor(async () => {
        expect(await readTargetLocales(projectId)).toEqual(["de-DE", "fr-FR"]);
      }, SAVED);
      await waitForLocalesSaved(page);
      await expectTranslationsKept();

      await openContentEditor(page, project, SOURCE_FILE_NAME);
      for (const key of ["title", "open", "help"] as const) {
        await editorRow(page, SOURCE[key])
          .filter({ hasText: FRENCH[key].text })
          .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      }

      await openFilesPage(page, project, SOURCE_FILE_NAME);
      const download = await downloadApprovedTranslations(page, SOURCE_FILE_NAME, "fr-FR");
      // Only the approved translation, so each one also came back with its status.
      expect(JSON.parse(download.content.toString("utf8"))).toEqual({
        ...SOURCE,
        title: FRENCH.title.text,
      });
    },
    TEST_TIMEOUT_MS,
  );
});
