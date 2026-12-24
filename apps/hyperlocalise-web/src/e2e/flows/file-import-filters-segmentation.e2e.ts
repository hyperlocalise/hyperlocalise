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
import type { Locator, Page } from "playwright";
import type { MessageDescriptor } from "react-intl";
import { describe, expect, it, vi } from "vite-plus/test";
import * as XLSX from "xlsx";

import { projectFileImportSettingsDialogMessages as importMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/files/_components/project-file-import-settings-dialog.messages";
import { projectFileSegmentationDialogMessages as segmentationMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/files/_components/project-file-segmentation-dialog.messages";
import { projectFileTreeContextMenuMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/files/_components/project-file-tree-context-menu.messages";
import {
  contentEditorIntelligencePanelMessages,
  contentEditorTargetEditorMessages,
} from "@/components/content-editor/shared/content-editor.messages";
import { srxEditorMessages } from "@/components/srx-editor/srx-editor.messages";

import { getE2ePage, loginAsAdmin, useE2eBrowser } from "../fixtures/browser";
import {
  approveButton,
  editorRow,
  openContentEditor,
  readTranslations,
  SAVED,
  seedTranslations,
  signInMember,
  typeTranslation,
} from "../helpers/content-editor-fixture";
import { showView } from "../helpers/document-fixture";
import { openPanel } from "../helpers/editor-actions";
import {
  expectSettingsChangeForbidden,
  openFileSetting,
  readFileSettings,
  readFileStrings,
  readVisibleSourceTexts,
  saveFileSetting,
  saveSettingButton,
} from "../helpers/file-settings";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import {
  downloadApprovedTranslations,
  fileMenuItem,
  openFileMenu,
  openFilesPage,
  uploadFileInBrowser,
} from "../helpers/project-files";
import { BACKGROUND_WORK } from "../helpers/public-api";
import { uiPattern, uiText } from "../helpers/ui-text";

/** Several imports in each test, and each waits for background work. */
const TEST_TIMEOUT_MS = 420_000;
const UI_TIMEOUT_MS = 30_000;
const TARGET_LOCALE = "fr-FR";
const XLSX_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

const jsonFile = (name: string, content: unknown) => ({
  name,
  mimeType: "application/json",
  content: `${JSON.stringify(content, null, 2)}\n`,
});

const htmlFile = (name: string, body: string) => ({
  name,
  mimeType: "text/html",
  content: `<!doctype html>\n<html>\n<body>\n${body}\n</body>\n</html>\n`,
});

async function signInWithProject(name: string) {
  const page = getE2ePage();
  await page.context().clearCookies();
  const identity = await loginAsAdmin(page);
  const project = await provisionNativeProjectFixture(identity, name);
  return { page, identity, project };
}

/** Waits until the import has left exactly these source texts, in any order. */
async function waitForSourceTexts(projectId: string, sourcePath: string, texts: string[]) {
  await vi.waitFor(async () => {
    expect((await readVisibleSourceTexts(projectId, sourcePath)).sort()).toEqual([...texts].sort());
  }, BACKGROUND_WORK);
}

/** The editor shows exactly these strings of the file that is open. */
async function expectEditorRows(page: Page, sourceTexts: string[]) {
  for (const text of sourceTexts) {
    await editorRow(page, text).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
  }
  expect(await page.locator("[data-segment-row]").count()).toBe(sourceTexts.length);
}

function field(dialog: Locator, label: MessageDescriptor) {
  return dialog.getByLabel(uiText(label), { exact: true });
}

async function translateAndApprove(page: Page, row: Locator, text: string) {
  await typeTranslation(page, row, text);
  await approveButton(row).click({ timeout: UI_TIMEOUT_MS });
}

/** A check box by its label. Its label also names a hidden input, so `field` finds two. */
function checkbox(dialog: Locator, label: MessageDescriptor) {
  return dialog.getByRole("checkbox", { name: uiText(label), exact: true });
}

/** Turns segmentation on in its open dialog, with the file's own rules. */
async function chooseCustomRules(dialog: Locator) {
  await checkbox(dialog, segmentationMessages.enableLabel).check();
  await checkbox(dialog, segmentationMessages.useCustomLabel).check();
  await field(dialog, srxEditorMessages.beforeBreakLabel).first().waitFor({ state: "visible" });
}

describe("import filters", () => {
  useE2eBrowser();

  // @journey files.filters
  it(
    "leaves an excluded JSON path out, also in the next version, and brings it back with its translations",
    async () => {
      const { page, project } = await signInWithProject("JSON filters E2E");
      const { projectId } = project;
      const path = "app.json";
      const otherPath = "other.json";
      const first = {
        cart: { title: "Your cart", open: "Open the cart" },
        internal: { note: "Ask the platform team", debug: { flag: "Debug mode is on" } },
      };
      await uploadFileInBrowser(page, project, jsonFile(path, first));
      await waitForSourceTexts(projectId, path, [
        "Your cart",
        "Open the cart",
        "Ask the platform team",
        "Debug mode is on",
      ]);
      await seedTranslations(project, TARGET_LOCALE, {
        "cart.title": { text: "Votre panier", status: "approved" },
        "cart.open": { text: "Ouvrir le panier", status: "draft" },
        "internal.note": { text: "Demandez à l'équipe plateforme", status: "approved" },
        "internal.debug.flag": { text: "Le mode débogage est actif", status: "needs_review" },
      });
      await uploadFileInBrowser(
        page,
        project,
        jsonFile(otherPath, { internal: { other: "Another team's note" } }),
      );
      await waitForSourceTexts(projectId, otherPath, ["Another team's note"]);
      const before = await readFileStrings(projectId, path);
      const otherBefore = await readFileStrings(projectId, otherPath);
      const otherSettings = await readFileSettings(projectId, otherPath);

      const dialog = await openFileSetting(page, project, path, "importFilters");
      await field(dialog, importMessages.excludeKeyPathsLabel).fill("internal.**");
      await saveFileSetting(dialog, "importFilters");
      expect((await readFileSettings(projectId, path)).importSettings.json).toMatchObject({
        excludeKeyPaths: ["internal.**"],
      });
      // Ids and translations are part of the comparison: hidden, with nothing lost.
      await vi.waitFor(async () => {
        expect(await readFileStrings(projectId, path)).toEqual({
          "cart.title": before["cart.title"],
          "cart.open": before["cart.open"],
          "internal.note": { ...before["internal.note"], isHidden: true },
          "internal.debug.flag": { ...before["internal.debug.flag"], isHidden: true },
        });
      }, BACKGROUND_WORK);
      await openContentEditor(page, project, path);
      await expectEditorRows(page, ["Your cart", "Open the cart"]);

      // The filter still applies to a new version, also to a string that was not there before.
      await uploadFileInBrowser(
        page,
        project,
        jsonFile(path, {
          cart: { ...first.cart, pay: "Pay now" },
          internal: { ...first.internal, owner: "Owned by payments" },
        }),
      );
      await waitForSourceTexts(projectId, path, ["Your cart", "Open the cart", "Pay now"]);
      expect(Object.keys(await readFileStrings(projectId, path))).not.toContain("internal.owner");

      const reopened = await openFileSetting(page, project, path, "importFilters");
      const excluded = field(reopened, importMessages.excludeKeyPathsLabel);
      expect(await excluded.inputValue()).toBe("internal.**");
      await excluded.fill("");
      await saveFileSetting(reopened, "importFilters");
      await waitForSourceTexts(projectId, path, [
        "Your cart",
        "Open the cart",
        "Pay now",
        "Ask the platform team",
        "Debug mode is on",
        "Owned by payments",
      ]);
      const translation = (string?: { id: string; text: string | null; status: string | null }) =>
        string && { id: string.id, text: string.text, status: string.status };
      const after = await readFileStrings(projectId, path);
      for (const key of Object.keys(before)) {
        expect(translation(after[key]), key).toEqual(translation(before[key]));
      }
      await openContentEditor(page, project, path);
      await editorRow(page, "Ask the platform team")
        .filter({ hasText: "Demandez à l'équipe plateforme" })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });

      expect(await readFileSettings(projectId, otherPath)).toEqual(otherSettings);
      expect(await readFileStrings(projectId, otherPath)).toEqual(otherBefore);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey files.filters.json
  it(
    "shows sibling JSON fields as the string's context and character limit",
    async () => {
      const { page, project } = await signInWithProject("JSON context E2E");
      const { projectId } = project;
      const path = "buttons.json";
      const hint = "Button at the end of the checkout";
      await uploadFileInBrowser(
        page,
        project,
        jsonFile(path, { pay: { label: "Pay now", hint, room: 12 } }),
      );
      await waitForSourceTexts(projectId, path, ["Pay now", hint]);

      const dialog = await openFileSetting(page, project, path, "importFilters");
      await field(dialog, importMessages.contextFieldsLabel).fill("hint");
      await field(dialog, importMessages.limitFieldsLabel).fill("room");
      await saveFileSetting(dialog, "importFilters");
      expect((await readFileSettings(projectId, path)).importSettings.json).toMatchObject({
        contextFields: ["hint"],
        characterLimitFields: ["room"],
      });
      // The hint is no longer a string to translate itself.
      await waitForSourceTexts(projectId, path, ["Pay now"]);
      const string = (await readFileStrings(projectId, path))["pay.label"]!;
      expect(string.maxLength).toBe(12);
      expect(string.context).toContain(hint);

      await openContentEditor(page, project, path);
      const row = editorRow(page, "Pay now");
      await typeTranslation(page, row, "Payer");
      await page
        .getByLabel(
          uiText(contentEditorTargetEditorMessages.characterCountAria, { count: 5, maxLength: 12 }),
        )
        .first()
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      await openPanel(page, "key");
      await page
        .getByLabel(uiText(contentEditorIntelligencePanelMessages.fileContextAria))
        .filter({ hasText: hint })
        .first()
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey files.filters.html
  it(
    "leaves out the text of a skipped HTML tag and attribute, and refuses an invalid tag name",
    async () => {
      const { page, project } = await signInWithProject("HTML filters E2E");
      const { projectId } = project;
      const path = "cart.html";
      await uploadFileInBrowser(
        page,
        project,
        htmlFile(
          path,
          [
            "<h1>Your cart</h1>",
            "<aside>Note for the web team</aside>",
            '<img src="cart.png" alt="Photo of a cart">',
            "<p>Pay when you are ready</p>",
          ].join("\n"),
        ),
      );
      await waitForSourceTexts(projectId, path, [
        "Your cart",
        "Note for the web team",
        "Photo of a cart",
        "Pay when you are ready",
      ]);

      const dialog = await openFileSetting(page, project, path, "importFilters");
      await field(dialog, importMessages.htmlExcludedLabel).fill("aside");
      await field(dialog, importMessages.htmlExcludedAttributesLabel).fill("alt");
      await saveFileSetting(dialog, "importFilters");
      await waitForSourceTexts(projectId, path, ["Your cart", "Pay when you are ready"]);
      const saved = await readFileSettings(projectId, path);
      expect(saved.importSettings.html).toMatchObject({
        excludedElements: ["aside"],
        excludedAttributes: ["alt"],
      });
      await openContentEditor(page, project, path);
      // An HTML file opens in its preview, which has no rows.
      await showView(page, "grid");
      await expectEditorRows(page, ["Your cart", "Pay when you are ready"]);
      const strings = await readFileStrings(projectId, path);

      const invalid = await openFileSetting(page, project, path, "importFilters");
      await field(invalid, importMessages.htmlExcludedLabel).fill("aside\n<h1>");
      await saveSettingButton(invalid, "importFilters").click();
      // The reason is the server's, so the test looks for an error and not for its words.
      await page
        .locator('[data-sonner-toast][data-type="error"]')
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      expect(await invalid.isVisible()).toBe(true);
      expect(await readFileSettings(projectId, path)).toEqual(saved);
      expect(await readFileStrings(projectId, path)).toEqual(strings);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey files.filters.excel
  it(
    "translates the chosen XLSX column, with its context column, into the chosen target column",
    async () => {
      const { page, project } = await signInWithProject("XLSX columns E2E");
      const { projectId } = project;
      const path = "copy.xlsx";
      // Without settings, the English and Comments headers would be the source and the context.
      const rows = [
        ["Key", "English", "Final copy", "Comments", "Where it shows", "Pour la France"],
        ["cart.title", "Basket draft", "Your cart", "Ask Ana", "Page title", ""],
        ["cart.pay", "Pay draft", "Pay now", "Ask Ben", "Checkout button", ""],
      ];
      const book = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(rows), "Copy");
      await uploadFileInBrowser(page, project, {
        name: path,
        mimeType: XLSX_TYPE,
        content: XLSX.write(book, { type: "buffer", bookType: "xlsx" }) as Buffer,
      });
      await waitForSourceTexts(projectId, path, ["Basket draft", "Pay draft"]);

      const dialog = await openFileSetting(page, project, path, "importFilters");
      await field(dialog, importMessages.excelIdentifierLabel).fill("0");
      await field(dialog, importMessages.excelSourceLabel).fill("2");
      await field(dialog, importMessages.excelContextLabel).fill("4");
      await field(dialog, importMessages.excelTargetsLabel).fill(`${TARGET_LOCALE}=5`);
      await saveFileSetting(dialog, "importFilters");
      expect((await readFileSettings(projectId, path)).importSettings.excel.columns).toMatchObject({
        identifier: 0,
        source: 2,
        context: 4,
        targets: { [TARGET_LOCALE]: 5 },
      });
      await waitForSourceTexts(projectId, path, ["Your cart", "Pay now"]);
      const strings = Object.values(await readFileStrings(projectId, path)).filter(
        (string) => !string.isHidden,
      );
      const contextOf = (text: string) =>
        strings.find((string) => string.sourceText === text)?.context;
      expect(contextOf("Your cart")).toContain("Page title");
      expect(contextOf("Pay now")).toContain("Checkout button");

      await openContentEditor(page, project, path);
      await translateAndApprove(page, editorRow(page, "Your cart"), "Votre panier");
      await translateAndApprove(page, editorRow(page, "Pay now"), "Payer");
      await vi.waitFor(async () => {
        const translations = Object.values(await readTranslations(projectId));
        expect(translations.filter(({ status }) => status === "approved")).toHaveLength(2);
      }, SAVED);

      await openFilesPage(page, project, path);
      const { content } = await downloadApprovedTranslations(page, path, TARGET_LOCALE);
      const downloaded = XLSX.read(content, { type: "buffer" });
      expect(XLSX.utils.sheet_to_json(downloaded.Sheets.Copy!, { header: 1, defval: "" })).toEqual([
        rows[0],
        [...rows[1]!.slice(0, 5), "Votre panier"],
        [...rows[2]!.slice(0, 5), "Payer"],
      ]);
    },
    TEST_TIMEOUT_MS,
  );
});

describe("segmentation", () => {
  useE2eBrowser();

  // @journey files.split
  it(
    "splits a paragraph into its sentences, joins them in the download, and keeps the translation from before",
    async () => {
      const { page, project } = await signInWithProject("Segmentation E2E");
      const { projectId } = project;
      const path = "delivery.html";
      // A sentence keeps the space before it, so the file gets the same text back.
      const sentences = [
        "Your order is packed.",
        " We ship it tomorrow.",
        " You can track it online.",
      ];
      const french = [
        "Votre commande est prête.",
        " Nous l'expédions demain.",
        " Vous pouvez la suivre en ligne.",
      ];
      const paragraph = sentences.join("");
      const wholeFrench = "Votre commande part demain, suivez-la en ligne.";
      await uploadFileInBrowser(
        page,
        project,
        htmlFile(path, `<h1>Delivery</h1>\n<p>${paragraph}</p>`),
      );
      await waitForSourceTexts(projectId, path, ["Delivery", paragraph]);
      const whole = Object.entries(await readFileStrings(projectId, path)).find(
        ([, string]) => string.sourceText === paragraph,
      )!;
      await seedTranslations(project, TARGET_LOCALE, {
        [whole[0]]: { text: wholeFrench, status: "approved" },
      });

      const dialog = await openFileSetting(page, project, path, "segmentation");
      await checkbox(dialog, segmentationMessages.enableLabel).check();
      await saveFileSetting(dialog, "segmentation");
      expect((await readFileSettings(projectId, path)).segmentation).toMatchObject({
        enabled: true,
        template: "default",
      });
      await waitForSourceTexts(projectId, path, ["Delivery", ...sentences]);
      // The paragraph is out of the file's strings, but its approved translation is still there.
      expect((await readFileStrings(projectId, path))[whole[0]]).toMatchObject({
        id: whole[1].id,
        isHidden: true,
        text: wholeFrench,
        status: "approved",
      });

      await openContentEditor(page, project, path);
      // An HTML file opens in its preview.
      await showView(page, "grid");
      await expectEditorRows(page, ["Delivery", ...sentences]);
      for (const [index, sentence] of sentences.entries()) {
        await translateAndApprove(page, editorRow(page, sentence), french[index]!);
      }
      await vi.waitFor(async () => {
        const strings = Object.values(await readFileStrings(projectId, path));
        for (const [index, sentence] of sentences.entries()) {
          expect(strings.find((string) => string.sourceText === sentence)).toMatchObject({
            text: french[index],
            status: "approved",
          });
        }
      }, SAVED);

      await openFilesPage(page, project, path);
      const { content } = await downloadApprovedTranslations(page, path, TARGET_LOCALE);
      const html = content.toString("utf8");
      expect(html).toContain(`<p>${french.join("")}</p>`);
      expect(html).toContain("<h1>Delivery</h1>");
      expect(html.match(/<p>/g)).toHaveLength(1);

      const off = await openFileSetting(page, project, path, "segmentation");
      await checkbox(off, segmentationMessages.enableLabel).uncheck();
      await saveFileSetting(off, "segmentation");
      await waitForSourceTexts(projectId, path, ["Delivery", paragraph]);
      expect((await readFileStrings(projectId, path))[whole[0]]).toMatchObject({
        id: whole[1].id,
        text: wholeFrench,
        status: "approved",
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey files.split.rules
  it(
    "follows a file's own rule not to split after an abbreviation, and refuses an invalid rule",
    async () => {
      const { page, project } = await signInWithProject("Custom segmentation E2E");
      const { projectId } = project;
      const path = "shipping.json";
      const otherPath = "returns.json";
      const text = "Delivery takes approx. 3 days. Pay when it arrives.";
      await uploadFileInBrowser(page, project, jsonFile(path, { delivery: text }));
      await waitForSourceTexts(projectId, path, [text]);
      await uploadFileInBrowser(page, project, jsonFile(otherPath, { refund: text }));
      await waitForSourceTexts(projectId, otherPath, [text]);
      const other = await readFileStrings(projectId, otherPath);

      // The rules the dialog starts with split after every full stop.
      const starter = await openFileSetting(page, project, path, "segmentation");
      await chooseCustomRules(starter);
      await saveFileSetting(starter, "segmentation");
      await waitForSourceTexts(projectId, path, [
        "Delivery takes approx.",
        " 3 days.",
        " Pay when it arrives.",
      ]);

      // The first rule that matches decides, so the exception goes before the general rule.
      const dialog = await openFileSetting(page, project, path, "segmentation");
      await field(dialog, srxEditorMessages.breakLabel).first().click();
      await page
        .getByRole("option", { name: uiText(srxEditorMessages.breakNo), exact: true })
        .click();
      await field(dialog, srxEditorMessages.beforeBreakLabel).first().fill("\\bapprox\\.");
      await dialog.getByRole("button", { name: uiText(srxEditorMessages.addRule) }).click();
      await saveFileSetting(dialog, "segmentation");
      await waitForSourceTexts(projectId, path, [
        "Delivery takes approx. 3 days.",
        " Pay when it arrives.",
      ]);
      const saved = await readFileSettings(projectId, path);
      expect(saved.segmentation).toMatchObject({ enabled: true, template: "custom" });
      expect(saved.segmentation.customSrxXml).toContain("\\bapprox\\.");
      await openContentEditor(page, project, path);
      await expectEditorRows(page, ["Delivery takes approx. 3 days.", " Pay when it arrives."]);
      const strings = await readFileStrings(projectId, path);

      const invalid = await openFileSetting(page, project, path, "segmentation");
      const before = field(invalid, srxEditorMessages.beforeBreakLabel).first();
      expect(await before.inputValue()).toBe("\\bapprox\\.");
      await before.fill("(approx");
      await saveSettingButton(invalid, "segmentation").click();
      await page
        .locator('[data-sonner-toast][data-type="error"]')
        .filter({ hasText: uiPattern(segmentationMessages.validationFailed) })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      expect(await invalid.isVisible()).toBe(true);
      expect(await readFileSettings(projectId, path)).toEqual(saved);
      expect(await readFileStrings(projectId, path)).toEqual(strings);

      expect((await readFileSettings(projectId, otherPath)).segmentation.enabled).toBe(false);
      expect(await readFileStrings(projectId, otherPath)).toEqual(other);
    },
    TEST_TIMEOUT_MS,
  );
});

describe("who can change a file's import filters and segmentation", () => {
  useE2eBrowser();

  // @journey files.filters.roles
  it(
    "lets a localization manager and a developer save them, and refuses a translator with 403",
    async () => {
      const { page, identity, project } = await signInWithProject("File settings roles E2E");
      const { projectId } = project;
      const path = "app.json";
      await uploadFileInBrowser(
        page,
        project,
        jsonFile(path, { title: "Your cart", help: "Need a hand? Write to us." }),
      );
      await waitForSourceTexts(projectId, path, ["Your cart", "Need a hand? Write to us."]);

      await signInMember(page, identity, "localization_manager");
      const filters = await openFileSetting(page, project, path, "importFilters");
      await field(filters, importMessages.excludeKeyPathsLabel).fill("title");
      await saveFileSetting(filters, "importFilters");
      await waitForSourceTexts(projectId, path, ["Need a hand? Write to us."]);

      await signInMember(page, identity, "developer");
      const segmentation = await openFileSetting(page, project, path, "segmentation");
      await checkbox(segmentation, segmentationMessages.enableLabel).check();
      await saveFileSetting(segmentation, "segmentation");
      await waitForSourceTexts(projectId, path, ["Need a hand?", " Write to us."]);
      const saved = await readFileSettings(projectId, path);

      await signInMember(page, identity, "translator");
      await openFilesPage(page, project, path);
      await openFileMenu(page, path);
      expect(
        await fileMenuItem(page, projectFileTreeContextMenuMessages.fileSettings).count(),
      ).toBe(0);
      await expectSettingsChangeForbidden(page, project, "PATCH", "files/import-settings", {
        sourcePath: path,
        importSettings: {},
      });
      await expectSettingsChangeForbidden(page, project, "PATCH", "files/segmentation", {
        sourcePath: path,
        segmentation: { enabled: false, template: "default" },
      });
      expect(await readFileSettings(projectId, path)).toEqual(saved);
      expect((await readVisibleSourceTexts(projectId, path)).sort()).toEqual([
        " Write to us.",
        "Need a hand?",
      ]);
    },
    TEST_TIMEOUT_MS,
  );
});
