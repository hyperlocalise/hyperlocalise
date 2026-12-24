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
import type { Locator, Page } from "playwright";
import type { MessageDescriptor } from "react-intl";
import { describe, expect, it, vi } from "vite-plus/test";

import { importTranslationsDialogMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/files/_components/import-translations-dialog.messages";
import { projectFilesPageContentMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/files/_components/project-files-page-content.messages";
import { translationImportProtectionOptionsMessages } from "@/packages/importing-translations/translation-import-protection-options.messages";
import { translationImportStatusToggleMessages } from "@/packages/importing-translations/translation-import-status-toggle.messages";
import { db, schema } from "@/lib/database/client";
import type { OrganizationMembershipRole } from "@/lib/database/types";
import { ensureDefaultWorkspaceTeamMembership } from "@/lib/teams/default-workspace-team";

import { getE2ePage, loginWithRole, useE2eBrowser } from "../fixtures/browser";
import {
  provisionEditorFixture,
  readTranslations,
  seedSourceFile,
  seedTranslations,
  type SeededString,
} from "../helpers/content-editor-fixture";
import {
  provisionNativeProjectFixture,
  type NativeProjectFixture,
} from "../helpers/issue-sheet-fixture";
import {
  openFilesPage,
  pickUploadFileInBrowser,
  uploadButton,
  uploadPickedFile,
} from "../helpers/project-files";
import { BACKGROUND_WORK } from "../helpers/public-api";
import { escapeRegExp, languageNameText, uiPattern, uiText } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 240_000;
const PROJECT_LOCALES = ["fr-FR", "de-DE"];

type PickedFile = { name: string; mimeType: string; content: string };
type Unit = { source: string; target?: string };

/** An XLIFF 1.2 file with one unit per key. */
function xliffFile(
  units: Record<string, Unit>,
  { source = "en-US", target = "fr-FR" }: { source?: string; target?: string } = {},
): PickedFile {
  const body = Object.entries(units).map(
    ([key, unit]) =>
      `      <trans-unit id="${key}">
        <source>${unit.source}</source>
        ${unit.target === undefined ? "" : `<target>${unit.target}</target>`}
      </trans-unit>`,
  );
  return {
    name: "checkout.xliff",
    mimeType: "application/xliff+xml",
    content: `<?xml version="1.0" encoding="UTF-8"?>
<xliff version="1.2" xmlns="urn:oasis:names:tc:xliff:document:1.2">
  <file original="checkout" datatype="plaintext" source-language="${source}" target-language="${target}">
    <body>
${body.join("\n")}
    </body>
  </file>
</xliff>
`,
  };
}

/** An Apple String Catalog whose strings hold these texts by locale. */
function catalogFile(
  strings: Record<string, Record<string, string>>,
  sourceLanguage = "en-US",
): PickedFile {
  const entries = Object.entries(strings).map(([key, texts]) => [
    key,
    {
      extractionState: "manual",
      localizations: Object.fromEntries(
        Object.entries(texts).map(([locale, value]) => [
          locale,
          { stringUnit: { state: "translated", value } },
        ]),
      ),
    },
  ]);
  return {
    name: "Localizable.xcstrings",
    mimeType: "application/json",
    content: JSON.stringify(
      { sourceLanguage, strings: Object.fromEntries(entries), version: "1.0" },
      null,
      2,
    ),
  };
}

function jsonFile(name: string, content: Record<string, string> | string): PickedFile {
  return {
    name,
    mimeType: "application/json",
    content: typeof content === "string" ? content : JSON.stringify(content, null, 2),
  };
}

/** The source text of every string in a project, by key. */
async function readSourceTexts(projectId: string) {
  const rows = await db
    .select({
      key: schema.projectTranslationKeys.key,
      sourceText: schema.projectTranslationKeys.sourceText,
    })
    .from(schema.projectTranslationKeys)
    .where(eq(schema.projectTranslationKeys.projectId, projectId));
  return Object.fromEntries(rows.map(({ key, sourceText }) => [key, sourceText]));
}

/** Waits until the uploaded source file has been read into these strings. */
async function waitForSourceTexts(projectId: string, expected: Record<string, string>) {
  await vi.waitFor(async () => {
    expect(await readSourceTexts(projectId)).toEqual(expected);
  }, BACKGROUND_WORK);
}

/** Every language with a translation in a project, wanted or not. */
async function readTranslatedLocales(projectId: string) {
  const rows = await db
    .selectDistinct({ locale: schema.projectTranslations.targetLocale })
    .from(schema.projectTranslations)
    .where(eq(schema.projectTranslations.projectId, projectId));
  return rows.map(({ locale }) => locale).sort();
}

/** Waits for the import dialog to say how the imports ended and returns it. */
async function waitForResult(page: Page, title: MessageDescriptor) {
  const dialog = page.getByRole("dialog", { name: uiText(title) });
  await dialog.waitFor({ state: "visible", timeout: BACKGROUND_WORK.timeout });
  return dialog;
}

/** The import options only people who can approve see. */
function approverOptions(scope: Page | Locator) {
  return [
    scope.getByRole("button", {
      name: uiText(translationImportStatusToggleMessages.approveChanged),
    }),
    scope.getByRole("button", { name: uiText(translationImportStatusToggleMessages.approveAll) }),
    scope.getByRole("checkbox", {
      name: uiText(translationImportProtectionOptionsMessages.overwriteApproved),
    }),
  ];
}

/** Checks that only review is offered, as to someone who cannot approve. */
async function expectReviewOnly(scope: Page | Locator) {
  await scope
    .getByText(uiText(translationImportProtectionOptionsMessages.reviewOnly))
    .waitFor({ state: "visible" });
  for (const option of approverOptions(scope)) {
    expect(await option.count()).toBe(0);
  }
}

async function login(role: OrganizationMembershipRole) {
  const page = getE2ePage();
  await page.context().clearCookies();
  return { page, identity: await loginWithRole(page, role) };
}

describe("uploading a file that already holds translations", () => {
  useE2eBrowser();

  const CHECKOUT = {
    pay: { source: "Pay now", target: "Payer maintenant" },
    back: { source: "Go back", target: "Retour" },
    // Not translated yet.
    help: { source: "Get help" },
  };
  const CHECKOUT_SOURCES = { pay: "Pay now", back: "Go back", help: "Get help" };

  const CATALOG = {
    greeting: { "en-US": "Hello", "fr-FR": "Bonjour", "de-DE": "Hallo" },
    farewell: { "en-US": "Goodbye", "fr-FR": "Au revoir", "de-DE": "Tschüss" },
  };
  const CATALOG_SOURCES = { greeting: "Hello", farewell: "Goodbye" };

  /** Signs in with this role and makes an empty project. */
  async function provisionProject(
    role: OrganizationMembershipRole = "admin",
    targetLocales = PROJECT_LOCALES,
  ) {
    const { page, identity } = await login(role);
    const project = await provisionNativeProjectFixture(identity, "Bilingual upload E2E", {
      targetLocales,
    });
    // Only people in the project's team see it, admins aside.
    await ensureDefaultWorkspaceTeamMembership(project);
    return { page, project };
  }

  function alsoImportXliff(page: Page, locale = "fr-FR") {
    return page.getByRole("checkbox", {
      name: uiText(projectFilesPageContentMessages.bilingualAlsoImport, {
        locale: languageNameText(locale),
      }),
    });
  }

  function alsoImportCatalog(page: Page, locales: readonly string[]) {
    return page.getByRole("checkbox", {
      name: new RegExp(
        uiText(projectFilesPageContentMessages.catalogAlsoImport, {
          locales: locales.map((locale) => escapeRegExp(languageNameText(locale))).join(".*"),
        }),
      ),
    });
  }

  // @journey offline.source
  it(
    "imports an XLIFF file's French translations with its source when asked",
    async () => {
      const { page, project } = await provisionProject();
      const file = xliffFile(CHECKOUT);
      await pickUploadFileInBrowser(page, project, file);
      await page
        .getByText(uiPattern(projectFilesPageContentMessages.bilingualBadge))
        .waitFor({ state: "visible" });
      await alsoImportXliff(page).check();

      await uploadPickedFile(page, file.name);
      await waitForResult(page, importTranslationsDialogMessages.resultsTitleDone);

      expect(await readSourceTexts(project.projectId)).toEqual(CHECKOUT_SOURCES);
      expect(await readTranslations(project.projectId, "fr-FR")).toEqual({
        pay: { text: "Payer maintenant", status: "needs_review" },
        back: { text: "Retour", status: "needs_review" },
      });
      expect(await readTranslatedLocales(project.projectId)).toEqual(["fr-FR"]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey offline.source
  it(
    "saves only the source strings of an XLIFF file when its box is not ticked",
    async () => {
      const { page, project } = await provisionProject();
      const file = xliffFile(CHECKOUT);
      await pickUploadFileInBrowser(page, project, file);
      const box = alsoImportXliff(page);
      await box.uncheck();
      // The import options are for the translations, so they leave with them.
      for (const option of approverOptions(page)) {
        await option.waitFor({ state: "hidden" });
      }

      await uploadPickedFile(page, file.name);
      await waitForSourceTexts(project.projectId, CHECKOUT_SOURCES);

      expect(await page.getByRole("dialog").count()).toBe(0);
      expect(await readTranslatedLocales(project.projectId)).toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey offline.source
  it(
    "imports both project languages of a String Catalog",
    async () => {
      const { page, project } = await provisionProject();
      const file = catalogFile(CATALOG);
      await pickUploadFileInBrowser(page, project, file);
      await page
        .getByText(
          uiText(projectFilesPageContentMessages.catalogBadge, { source: "en-US", count: 2 }),
        )
        .waitFor({ state: "visible" });
      await alsoImportCatalog(page, ["de-DE", "fr-FR"]).check();

      await uploadPickedFile(page, file.name);
      await waitForResult(page, importTranslationsDialogMessages.resultsTitleDone);

      expect(await readSourceTexts(project.projectId)).toEqual(CATALOG_SOURCES);
      expect(await readTranslations(project.projectId, "fr-FR")).toEqual({
        greeting: { text: "Bonjour", status: "needs_review" },
        farewell: { text: "Au revoir", status: "needs_review" },
      });
      expect(await readTranslations(project.projectId, "de-DE")).toEqual({
        greeting: { text: "Hallo", status: "needs_review" },
        farewell: { text: "Tschüss", status: "needs_review" },
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey offline.source.extra
  it(
    "skips a catalog language the project does not have, says so, and imports the rest",
    async () => {
      const { page, project } = await provisionProject();
      const file = catalogFile({
        greeting: { ...CATALOG.greeting, "ja-JP": "こんにちは" },
        farewell: CATALOG.farewell,
      });
      await pickUploadFileInBrowser(page, project, file);
      await page
        .getByText(
          uiText(projectFilesPageContentMessages.bilingualLocalesSkipped, {
            locales: "ja-JP",
            count: 1,
          }),
        )
        .waitFor({ state: "visible" });
      await alsoImportCatalog(page, ["de-DE", "fr-FR"]).check();

      await uploadPickedFile(page, file.name);
      await waitForResult(page, importTranslationsDialogMessages.resultsTitleDone);

      expect(await readSourceTexts(project.projectId)).toEqual(CATALOG_SOURCES);
      expect(await readTranslatedLocales(project.projectId)).toEqual(["de-DE", "fr-FR"]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey offline.source.extra
  it(
    "uploads only the source of an XLIFF file whose language the project does not have",
    async () => {
      const { page, project } = await provisionProject("admin", ["de-DE"]);
      const file = xliffFile(CHECKOUT);
      await pickUploadFileInBrowser(page, project, file);
      await page
        .getByText(
          uiText(projectFilesPageContentMessages.bilingualLocaleMissing, {
            locale: "fr-FR",
            count: 1,
          }),
        )
        .waitFor({ state: "visible" });
      expect(await alsoImportXliff(page).count()).toBe(0);

      await uploadPickedFile(page, file.name);
      await waitForSourceTexts(project.projectId, CHECKOUT_SOURCES);

      expect(await readTranslatedLocales(project.projectId)).toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey offline.source
  it.each([
    [
      "an XLIFF file",
      xliffFile({ pay: { source: "Jetzt zahlen", target: "Payer" } }, { source: "de-DE" }),
    ],
    [
      "a String Catalog",
      catalogFile({ pay: { "de-DE": "Jetzt zahlen", "fr-FR": "Payer" } }, "de-DE"),
    ],
  ])(
    "does not upload %s written in another source language, and says why",
    async (_name, file) => {
      const { page, project } = await provisionProject();
      await pickUploadFileInBrowser(page, project, file);
      await page
        .getByText(
          uiText(projectFilesPageContentMessages.bilingualWrongSource, {
            fileLocale: "de-DE",
            projectLocale: "en-US",
          }),
        )
        .waitFor({ state: "visible" });

      expect(await uploadButton(page).isDisabled()).toBe(true);
      expect(await readSourceTexts(project.projectId)).toEqual({});
      expect(await readTranslatedLocales(project.projectId)).toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );

  // A developer may upload and import but not approve.
  // @journey offline.source.review
  it(
    "sends translations to review for someone who cannot approve, and offers nothing else",
    async () => {
      const { page, project } = await provisionProject("developer");
      const file = xliffFile(CHECKOUT);
      await pickUploadFileInBrowser(page, project, file);
      await alsoImportXliff(page).check();
      await expectReviewOnly(page);

      await uploadPickedFile(page, file.name);
      await waitForResult(page, importTranslationsDialogMessages.resultsTitleDone);

      expect(await readTranslations(project.projectId, "fr-FR")).toEqual({
        pay: { text: "Payer maintenant", status: "needs_review" },
        back: { text: "Retour", status: "needs_review" },
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey offline.source.review
  it.each([
    { replace: false, pay: "Régler" },
    { replace: true, pay: "Payer maintenant" },
  ])(
    "follows the replace option for approved translations on a new upload (replace: $replace)",
    async ({ replace, pay }) => {
      const { page, project } = await provisionProject();
      const file = xliffFile(CHECKOUT);
      await pickUploadFileInBrowser(page, project, file);
      await alsoImportXliff(page).uncheck();
      await uploadPickedFile(page, file.name);
      await waitForSourceTexts(project.projectId, CHECKOUT_SOURCES);
      await seedTranslations(project, "fr-FR", { pay: { text: "Régler", status: "approved" } });

      await pickUploadFileInBrowser(page, project, file);
      await alsoImportXliff(page).check();
      await page
        .getByRole("button", {
          name: uiText(translationImportStatusToggleMessages.approveChanged),
        })
        .click();
      if (replace) {
        await page
          .getByRole("checkbox", {
            name: uiText(translationImportProtectionOptionsMessages.overwriteApproved),
          })
          .check();
      }
      await uploadPickedFile(page, file.name);
      await waitForResult(page, importTranslationsDialogMessages.resultsTitleDone);

      expect(await readTranslations(project.projectId, "fr-FR")).toEqual({
        pay: { text: pay, status: "approved" },
        back: { text: "Retour", status: "approved" },
      });
    },
    TEST_TIMEOUT_MS,
  );
});

describe("importing several translation files from the toolbar", () => {
  useE2eBrowser();

  const STRINGS: SeededString[] = [
    { key: "title", sourceText: "Welcome", text: "Bienvenue", status: "approved" },
    { key: "cta", sourceText: "Get started" },
  ];
  const FRENCH = { title: "Bienvenue à vous", cta: "Démarrer" };
  const GERMAN = { title: "Willkommen", cta: "Loslegen" };

  /** Signs in with this role and makes a project with one file of `STRINGS`. */
  async function provisionFile(
    role: OrganizationMembershipRole = "admin",
    targetLocales = PROJECT_LOCALES,
  ) {
    const { page, identity } = await login(role);
    return { page, ...(await provisionEditorFixture(identity, STRINGS, { targetLocales })) };
  }

  /** Opens the toolbar's import dialog on the Files page and adds these files to it. */
  async function openToolbarImport(
    page: Page,
    project: NativeProjectFixture,
    sourcePath: string,
    files: PickedFile[],
  ) {
    await openFilesPage(page, project, sourcePath);
    await page
      .getByRole("button", {
        name: uiText(projectFilesPageContentMessages.importTranslations),
        exact: true,
      })
      .click();
    const dialog = page.getByRole("dialog", {
      name: uiText(importTranslationsDialogMessages.title),
    });
    await dialog.waitFor({ state: "visible" });
    await dialog.locator('input[type="file"]').setInputFiles(
      files.map((file) => ({
        name: file.name,
        mimeType: file.mimeType,
        buffer: Buffer.from(file.content),
      })),
    );
    return dialog;
  }

  /** The dialog's line for one picked file, with its two choices. */
  function pickedRow(dialog: Locator, filename: string) {
    const row = dialog.getByRole("listitem").filter({ hasText: filename });
    return {
      sourceFile: row.getByRole("combobox", {
        name: uiText(importTranslationsDialogMessages.sourceFileLabel),
      }),
      locale: row.getByRole("combobox", {
        name: uiText(importTranslationsDialogMessages.targetLocaleLabel),
      }),
    };
  }

  async function expectSuggestion(
    dialog: Locator,
    filename: string,
    sourcePath: string,
    locale: string,
  ) {
    const row = pickedRow(dialog, filename);
    await row.sourceFile.filter({ hasText: sourcePath }).waitFor({ state: "visible" });
    await row.locale
      .filter({ hasText: uiText(importTranslationsDialogMessages.localeFromFile, { locale }) })
      .waitFor({ state: "visible" });
  }

  async function choose(page: Page, select: Locator, option: string) {
    await select.click();
    await page.getByRole("option", { name: option, exact: true }).click();
    await select.filter({ hasText: option }).waitFor({ state: "visible" });
  }

  async function startImport(dialog: Locator, count: number) {
    await dialog
      .getByRole("button", {
        name: uiText(importTranslationsDialogMessages.importFiles, { count }),
        exact: true,
      })
      .click();
  }

  // @journey offline.many
  it(
    "suggests the source file and language of each file and imports them all",
    async () => {
      const { page, project, file } = await provisionFile();
      const dialog = await openToolbarImport(page, project, file.sourcePath, [
        jsonFile("fr-FR.json", FRENCH),
        jsonFile("de-DE.json", GERMAN),
      ]);
      await expectSuggestion(dialog, "fr-FR.json", file.sourcePath, "fr-FR");
      await expectSuggestion(dialog, "de-DE.json", file.sourcePath, "de-DE");

      await startImport(dialog, 2);
      await waitForResult(page, importTranslationsDialogMessages.resultsTitleDone);

      expect(await readTranslations(project.projectId, "fr-FR")).toEqual({
        // Approved text stays unless the person asks to replace it.
        title: { text: "Bienvenue", status: "approved" },
        cta: { text: "Démarrer", status: "needs_review" },
      });
      expect(await readTranslations(project.projectId, "de-DE")).toEqual({
        title: { text: "Willkommen", status: "needs_review" },
        cta: { text: "Loslegen", status: "needs_review" },
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey offline.many
  it(
    "imports into the source file and language chosen over a wrong suggestion",
    async () => {
      const { page, project, file } = await provisionFile();
      const accountPath = "locales/account.json";
      await seedSourceFile(project, "locales/checkout.json", [
        { key: "name", sourceText: "Card name" },
      ]);
      const account = await seedSourceFile(project, accountPath, [
        { key: "surname", sourceText: "Last name" },
      ]);
      // Named after the wrong file and language.
      const dialog = await openToolbarImport(page, project, file.sourcePath, [
        jsonFile("checkout.fr-FR.json", { surname: "Nachname" }),
      ]);
      await expectSuggestion(dialog, "checkout.fr-FR.json", "locales/checkout.json", "fr-FR");
      const row = pickedRow(dialog, "checkout.fr-FR.json");
      await choose(page, row.sourceFile, account.sourcePath);
      await choose(page, row.locale, "de-DE");

      const before = await readTranslations(project.projectId, "fr-FR");
      await startImport(dialog, 1);
      await waitForResult(page, importTranslationsDialogMessages.resultsTitleDone);

      expect(await readTranslations(project.projectId, "de-DE")).toEqual({
        surname: { text: "Nachname", status: "needs_review" },
      });
      expect(await readTranslations(project.projectId, "fr-FR")).toEqual(before);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey offline.many.partly
  it(
    "imports the good files and says which ones failed or did not match",
    async () => {
      const { page, project, file } = await provisionFile("admin", ["fr-FR", "de-DE", "es-ES"]);
      const dialog = await openToolbarImport(page, project, file.sourcePath, [
        // Cut off in the middle.
        jsonFile("es-ES.json", '{"cta": "Empezar",'),
        // Another file's keys.
        jsonFile("de-DE.json", { other: "Andere", unknown: "Unbekannt" }),
        jsonFile("fr-FR.json", FRENCH),
      ]);
      await expectSuggestion(dialog, "fr-FR.json", file.sourcePath, "fr-FR");

      await startImport(dialog, 3);
      const results = await waitForResult(
        page,
        importTranslationsDialogMessages.resultsTitleFailed,
      );

      for (const [locale, text] of [
        ["es-ES", uiText(importTranslationsDialogMessages.failedImport)],
        ["de-DE", uiText(importTranslationsDialogMessages.unmatchedCount, { count: 2 })],
        ["fr-FR", uiText(importTranslationsDialogMessages.importedCount, { count: 1 })],
      ] as const) {
        await results
          .getByRole("listitem")
          .filter({ hasText: locale })
          .getByText(text)
          .waitFor({ state: "visible" });
      }
      expect(await readTranslations(project.projectId, "fr-FR")).toEqual({
        title: { text: "Bienvenue", status: "approved" },
        cta: { text: "Démarrer", status: "needs_review" },
      });
      expect(await readTranslatedLocales(project.projectId)).toEqual(["fr-FR"]);
      expect(await readSourceTexts(project.projectId)).toEqual({
        title: "Welcome",
        cta: "Get started",
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey offline.many
  it(
    "approves and replaces in every file when an approver asks",
    async () => {
      const { page, project, file } = await provisionFile();
      const dialog = await openToolbarImport(page, project, file.sourcePath, [
        jsonFile("fr-FR.json", FRENCH),
        jsonFile("de-DE.json", GERMAN),
      ]);
      await expectSuggestion(dialog, "de-DE.json", file.sourcePath, "de-DE");
      await dialog
        .getByRole("button", {
          name: uiText(translationImportStatusToggleMessages.approveChanged),
        })
        .click();
      await dialog
        .getByRole("checkbox", {
          name: uiText(translationImportProtectionOptionsMessages.overwriteApproved),
        })
        .check();

      await startImport(dialog, 2);
      await waitForResult(page, importTranslationsDialogMessages.resultsTitleDone);

      expect(await readTranslations(project.projectId, "fr-FR")).toEqual({
        title: { text: "Bienvenue à vous", status: "approved" },
        cta: { text: "Démarrer", status: "approved" },
      });
      expect(await readTranslations(project.projectId, "de-DE")).toEqual({
        title: { text: "Willkommen", status: "approved" },
        cta: { text: "Loslegen", status: "approved" },
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey offline.many.roles
  it(
    "never approves or replaces for someone who cannot approve",
    async () => {
      const { page, project, file } = await provisionFile("developer");
      const dialog = await openToolbarImport(page, project, file.sourcePath, [
        jsonFile("fr-FR.json", FRENCH),
        jsonFile("de-DE.json", GERMAN),
      ]);
      await expectSuggestion(dialog, "de-DE.json", file.sourcePath, "de-DE");
      await expectReviewOnly(dialog);

      await startImport(dialog, 2);
      await waitForResult(page, importTranslationsDialogMessages.resultsTitleDone);

      expect(await readTranslations(project.projectId, "fr-FR")).toEqual({
        title: { text: "Bienvenue", status: "approved" },
        cta: { text: "Démarrer", status: "needs_review" },
      });
      expect(await readTranslations(project.projectId, "de-DE")).toEqual({
        title: { text: "Willkommen", status: "needs_review" },
        cta: { text: "Loslegen", status: "needs_review" },
      });
    },
    TEST_TIMEOUT_MS,
  );
});
