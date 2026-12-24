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
import { describe, expect, it, vi } from "vite-plus/test";

import { projectFileMessageFormatDialogMessages as formatMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/files/_components/project-file-message-format-dialog.messages";
import { projectFileTreeContextMenuMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/files/_components/project-file-tree-context-menu.messages";
import { projectPlaceholderPatternsSettingsMessages as projectPatternMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/settings/_components/project-placeholder-patterns-settings.messages";
import { contentEditorPluralFormsMessages } from "@/components/content-editor/editor/content-editor-plural-forms.messages";
import { placeholderPatternsFieldMessages as patternMessages } from "@/components/placeholder-patterns/placeholder-patterns-field.messages";
import { db, schema } from "@/lib/database/client";
import {
  MAX_PLACEHOLDER_PATTERN_LENGTH,
  MAX_PLACEHOLDER_PATTERNS,
} from "@/lib/i18n/placeholder-patterns";

import { e2eUrl, organizationPath } from "../constants";
import { getE2ePage, loginAsAdmin, useE2eBrowser, waitForSettledPage } from "../fixtures/browser";
import {
  editorRow,
  openContentEditor,
  openRow,
  seedTranslations,
  signInMember,
  typeTranslation,
} from "../helpers/content-editor-fixture";
import { expectNoBlockingFinding, waitForBlockingFinding } from "../helpers/editor-actions";
import {
  expectSettingsChangeForbidden,
  openFileSetting,
  readFileSettings,
  readFileStrings,
  readVisibleSourceTexts,
  saveFileSetting,
  saveSettingButton,
} from "../helpers/file-settings";
import {
  provisionNativeProjectFixture,
  type NativeProjectFixture,
} from "../helpers/issue-sheet-fixture";
import {
  fileMenuItem,
  openFileMenu,
  openFilesPage,
  uploadFileInBrowser,
} from "../helpers/project-files";
import { BACKGROUND_WORK } from "../helpers/public-api";
import { uiText } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 420_000;
const UI_TIMEOUT_MS = 30_000;
const PAGE_TIMEOUT_MS = 60_000;
const TARGET_LOCALE = "fr-FR";

async function signInWithProject(name: string) {
  const page = getE2ePage();
  await page.context().clearCookies();
  const identity = await loginAsAdmin(page);
  const project = await provisionNativeProjectFixture(identity, name);
  return { page, identity, project };
}

/** Uploads a JSON file in the browser and waits for its strings. */
async function uploadStrings(
  page: Page,
  project: NativeProjectFixture,
  name: string,
  strings: Record<string, string>,
) {
  await uploadFileInBrowser(page, project, {
    name,
    mimeType: "application/json",
    content: `${JSON.stringify(strings, null, 2)}\n`,
  });
  await vi.waitFor(async () => {
    expect((await readVisibleSourceTexts(project.projectId, name)).sort()).toEqual(
      Object.values(strings).sort(),
    );
  }, BACKGROUND_WORK);
}

/** The imports of a project's files: a file that is read again changes its row, or adds one. */
async function readImports(projectId: string) {
  return db
    .select()
    .from(schema.repositorySourceFileVersions)
    .where(eq(schema.repositorySourceFileVersions.projectId, projectId))
    .orderBy(schema.repositorySourceFileVersions.id);
}

async function readProjectPatterns(projectId: string) {
  const [project] = await db
    .select({ patterns: schema.projects.placeholderPatterns })
    .from(schema.projects)
    .where(eq(schema.projects.id, projectId));
  return project!.patterns;
}

/** Chooses a file's placeholder format in its open dialog. */
async function chooseFormat(
  dialog: Locator,
  format: typeof formatMessages.formatIcu | typeof formatMessages.formatI18next,
) {
  await dialog
    .getByRole("combobox", { name: uiText(formatMessages.formatLabel), exact: true })
    .click();
  await dialog
    .page()
    .getByRole("option", { name: uiText(format), exact: true })
    .click();
}

/** The checkbox itself: its label also names the hidden input behind it. */
function useProjectCheckbox(dialog: Locator) {
  return dialog.getByRole("checkbox", {
    name: uiText(formatMessages.useProjectPatterns),
    exact: true,
  });
}

/**
 * A placeholder in the row's source text. The editor puts each one in an element of its own, so
 * no element holds exactly this text unless the editor knows it is a placeholder.
 */
function sourcePlaceholder(row: Locator, token: string) {
  return row.getByText(token, { exact: true }).first();
}

async function openProjectPatterns(page: Page, project: NativeProjectFixture) {
  await page.goto(
    e2eUrl(
      organizationPath(
        project.organizationSlug,
        `/projects/${project.projectId}/settings?section=content-editor`,
      ),
    ),
    { waitUntil: "domcontentloaded", timeout: PAGE_TIMEOUT_MS },
  );
  const field = page.getByLabel(uiText(projectPatternMessages.label), { exact: true });
  await field.waitFor({ state: "visible", timeout: PAGE_TIMEOUT_MS });
  await waitForSettledPage(page);
  return field;
}

function saveProjectPatternsButton(page: Page) {
  return page.getByRole("button", { name: uiText(projectPatternMessages.save), exact: true });
}

async function saveProjectPatterns(page: Page, field: Locator, patterns: string[]) {
  await field.fill(patterns.join("\n"));
  await saveProjectPatternsButton(page).click();
  await page
    .locator("[data-sonner-toast]")
    .filter({ hasText: uiText(projectPatternMessages.saved) })
    .first()
    .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
}

describe("the placeholder format of a file", () => {
  useE2eBrowser();

  // @journey files.placeholder
  it(
    "checks i18next variables in a file set to i18next, without reading the file again",
    async () => {
      const { page, project } = await signInWithProject("i18next format E2E");
      const { projectId } = project;
      const path = "i18next.json";
      const greeting = "Hello {{name}}, press {enter}";
      await uploadStrings(page, project, path, { greeting, title: "Your cart" });
      await seedTranslations(project, TARGET_LOCALE, {
        greeting: { text: "Bonjour {{name}}, appuyez sur {enter}", status: "approved" },
        title: { text: "Votre panier", status: "draft" },
      });
      const strings = await readFileStrings(projectId, path);
      const imports = await readImports(projectId);

      // Until the format is chosen, a word in single braces counts as a variable too.
      const row = editorRow(page, "press {enter}");
      await openContentEditor(page, project, path);
      await typeTranslation(page, row, "Bonjour {{name}}, appuyez sur {entrée}");
      await waitForBlockingFinding(row);

      const dialog = await openFileSetting(page, project, path, "placeholderFormat");
      await chooseFormat(dialog, formatMessages.formatI18next);
      await saveFileSetting(dialog, "placeholderFormat");
      expect(await readFileSettings(projectId, path)).toMatchObject({
        messageFormat: "i18next",
        placeholderPatterns: null,
      });

      await openContentEditor(page, project, path);
      await sourcePlaceholder(row, "{{name}}").waitFor({ timeout: UI_TIMEOUT_MS });
      await typeTranslation(page, row, "Bonjour {{name}}, appuyez sur {entrée}");
      await expectNoBlockingFinding(row);
      await typeTranslation(page, row, "Bonjour, appuyez sur {enter}");
      await waitForBlockingFinding(row);

      expect(await readFileStrings(projectId, path)).toEqual(strings);
      expect(await readImports(projectId)).toEqual(imports);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey files.placeholder
  it(
    "checks plurals as ICU in a file set to ICU",
    async () => {
      const { page, project } = await signInWithProject("ICU format E2E");
      const { projectId } = project;
      const path = "icu.json";
      await uploadStrings(page, project, path, {
        items: "{count, plural, one {# item} other {# items}}",
        help: "Type {{name}} to add a name",
      });
      const broken = "{count, plural, one {# article} other {# articles}";
      const plural = page.locator("[data-segment-row]").filter({ hasText: "# item" });
      const showIcu = async () => {
        await openRow(plural);
        await plural
          .getByRole("radio", {
            name: uiText(contentEditorPluralFormsMessages.rawView),
            exact: true,
          })
          .click({ timeout: UI_TIMEOUT_MS });
      };

      const dialog = await openFileSetting(page, project, path, "placeholderFormat");
      await chooseFormat(dialog, formatMessages.formatIcu);
      await saveFileSetting(dialog, "placeholderFormat");
      expect((await readFileSettings(projectId, path)).messageFormat).toBe("icu");

      await openContentEditor(page, project, path);
      // Two braces are plain text in ICU. Any other format flags a translation without them.
      const help = editorRow(page, "Type {{name}}");
      await typeTranslation(page, help, "Saisissez un nom");
      await expectNoBlockingFinding(help);

      await showIcu();
      await typeTranslation(page, plural, broken);
      await waitForBlockingFinding(plural);
      await typeTranslation(page, plural, `${broken}}`);
      await expectNoBlockingFinding(plural);
    },
    TEST_TIMEOUT_MS,
  );
});

describe("custom placeholder patterns", () => {
  useE2eBrowser();

  // @journey files.placeholder.patterns
  it(
    "follows the project's patterns until a file has its own, and again once it gives them up",
    async () => {
      const { page, project } = await signInWithProject("Custom patterns E2E");
      const { projectId } = project;
      const projectPattern = "%%[a-z]+%%";
      const ownPattern = "\\[\\[\\w+\\]\\]";
      const source = "Order %%ref%% ships to [[city]]";
      const withoutRef = "La commande part pour [[city]]";
      const withoutCity = "La commande %%ref%% part";
      const follower = "orders.json";
      const own = "emails.json";
      await uploadStrings(page, project, follower, { status: source });
      await seedTranslations(project, TARGET_LOCALE, {
        status: { text: "La commande %%ref%% part pour [[city]]", status: "approved" },
      });
      await uploadStrings(page, project, own, { subject: source });
      const strings = await readFileStrings(projectId, follower);
      const imports = await readImports(projectId);
      const row = editorRow(page, "ships to");

      /** The editor shows this placeholder of the two, and flags a translation without it only. */
      const expectChecked = async (path: string, checked: "%%ref%%" | "[[city]]") => {
        await openContentEditor(page, project, path);
        await sourcePlaceholder(row, checked).waitFor({ timeout: UI_TIMEOUT_MS });
        const unchecked = checked === "%%ref%%" ? "[[city]]" : "%%ref%%";
        expect(await sourcePlaceholder(row, unchecked).count()).toBe(0);
        await typeTranslation(page, row, checked === "%%ref%%" ? withoutRef : withoutCity);
        await waitForBlockingFinding(row);
        await typeTranslation(page, row, checked === "%%ref%%" ? withoutCity : withoutRef);
        await expectNoBlockingFinding(row);
      };

      const field = await openProjectPatterns(page, project);
      await saveProjectPatterns(page, field, [projectPattern]);
      expect(await readProjectPatterns(projectId)).toEqual([projectPattern]);
      await expectChecked(follower, "%%ref%%");
      await expectChecked(own, "%%ref%%");

      const dialog = await openFileSetting(page, project, own, "placeholderFormat");
      const useProject = useProjectCheckbox(dialog);
      expect(await useProject.isChecked()).toBe(true);
      await useProject.uncheck();
      await dialog
        .getByLabel(uiText(formatMessages.patternsLabel), { exact: true })
        .fill(ownPattern);
      await saveFileSetting(dialog, "placeholderFormat");
      expect((await readFileSettings(projectId, own)).placeholderPatterns).toEqual([ownPattern]);
      expect((await readFileSettings(projectId, follower)).placeholderPatterns).toBeNull();
      expect(await readProjectPatterns(projectId)).toEqual([projectPattern]);
      await expectChecked(own, "[[city]]");
      await expectChecked(follower, "%%ref%%");

      const back = await openFileSetting(page, project, own, "placeholderFormat");
      await useProjectCheckbox(back).check();
      await saveFileSetting(back, "placeholderFormat");
      expect((await readFileSettings(projectId, own)).placeholderPatterns).toBeNull();
      await expectChecked(own, "%%ref%%");

      // Patterns are for checks and the editor only: no file was read again for them.
      expect(await readFileStrings(projectId, follower)).toEqual(strings);
      expect(await readImports(projectId)).toEqual(imports);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey files.placeholder.patterns
  it(
    "keeps special characters as typed, and refuses patterns that are invalid, unsupported or over the limits",
    async () => {
      const { page, project } = await signInWithProject("Pattern limits E2E");
      const { projectId } = project;
      const path = "app.json";
      await uploadStrings(page, project, path, { title: "Your cart" });

      const special = [
        "\\$\\{[\\w.]+\\}",
        '<%=\\s*"[^"]+"\\s*%>',
        "⟦[A-Zéü]+\\d*⟧|&amp;#\\d+;",
        "\\\\n'[a-z]{2,}'",
      ];
      const field = await openProjectPatterns(page, project);
      await saveProjectPatterns(page, field, special);
      expect(await readProjectPatterns(projectId)).toEqual(special);
      const reopened = await openProjectPatterns(page, project);
      expect(await reopened.inputValue()).toBe(special.join("\n"));

      const alert = page.getByRole("alert");
      const refusals: [string[], string][] = [
        [["%%ref%%", "%%[a-z+%%"], uiText(patternMessages.patternErrorInvalid, { line: 2 })],
        [["%%(?=ref)ref%%"], uiText(patternMessages.patternErrorUnsupported, { line: 1 })],
        [["(%+)ref\\1"], uiText(patternMessages.patternErrorUnsupported, { line: 1 })],
        [
          ["x".repeat(MAX_PLACEHOLDER_PATTERN_LENGTH + 1)],
          uiText(patternMessages.patternErrorTooLong, {
            line: 1,
            max: MAX_PLACEHOLDER_PATTERN_LENGTH,
          }),
        ],
        [
          Array.from({ length: MAX_PLACEHOLDER_PATTERNS + 1 }, (_, index) => `%%${index}%%`),
          uiText(patternMessages.patternErrorTooMany, { max: MAX_PLACEHOLDER_PATTERNS }),
        ],
      ];
      for (const [patterns, reason] of refusals) {
        await reopened.fill(patterns.join("\n"));
        await alert.filter({ hasText: reason }).waitFor({ timeout: UI_TIMEOUT_MS });
        expect(await saveProjectPatternsButton(page).isDisabled(), reason).toBe(true);
      }
      expect(await readProjectPatterns(projectId)).toEqual(special);

      // Exactly at both limits is fine.
      const most = Array.from({ length: MAX_PLACEHOLDER_PATTERNS }, (_, index) =>
        `%%${index}%%`.padEnd(MAX_PLACEHOLDER_PATTERN_LENGTH, "x"),
      );
      await saveProjectPatterns(page, reopened, most);
      expect(await readProjectPatterns(projectId)).toEqual(most);

      const dialog = await openFileSetting(page, project, path, "placeholderFormat");
      await useProjectCheckbox(dialog).uncheck();
      await dialog
        .getByLabel(uiText(formatMessages.patternsLabel), { exact: true })
        .fill("%%[a-z+%%");
      await dialog
        .getByRole("alert")
        .filter({ hasText: uiText(patternMessages.patternErrorInvalid, { line: 1 }) })
        .waitFor({ timeout: UI_TIMEOUT_MS });
      expect(await saveSettingButton(dialog, "placeholderFormat").isDisabled()).toBe(true);
      expect((await readFileSettings(projectId, path)).placeholderPatterns).toBeNull();
    },
    TEST_TIMEOUT_MS,
  );

  // @journey files.placeholder.roles
  it(
    "refuses a translator who changes the format or the patterns with 403",
    async () => {
      const { page, identity, project } = await signInWithProject("Pattern roles E2E");
      const { projectId } = project;
      const path = "app.json";
      await uploadStrings(page, project, path, { title: "Your cart" });
      const saved = await readFileSettings(projectId, path);

      await signInMember(page, identity, "translator");
      await openFilesPage(page, project, path);
      await openFileMenu(page, path);
      expect(
        await fileMenuItem(page, projectFileTreeContextMenuMessages.fileSettings).count(),
      ).toBe(0);
      await expectSettingsChangeForbidden(page, project, "PATCH", "files/message-format", {
        sourcePath: path,
        messageFormat: "icu",
        placeholderPatterns: ["%%[a-z]+%%"],
      });
      await expectSettingsChangeForbidden(page, project, "PUT", "placeholder-patterns", {
        placeholderPatterns: ["%%[a-z]+%%"],
      });
      expect(await readFileSettings(projectId, path)).toEqual(saved);
      expect(await readProjectPatterns(projectId)).toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );
});
