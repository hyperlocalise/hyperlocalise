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
 * Placeholders of every form in an Excel workbook, translated outside the app: the text in the
 * bilingual file is the text in the database and in the delivered cell, character for character.
 */
import { eq } from "drizzle-orm";
import type { Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";
import * as XLSX from "xlsx";

import { selectionResult } from "../helpers/done-mark";
import { contentEditorImportDialogMessages } from "../../packages/content-editor/importing-and-exporting/import-dialog.messages";
import { db, schema } from "@/lib/database/client";

import { getE2ePage, loginAsAdmin, useE2eBrowser } from "../fixtures/browser";
import {
  exportBilingualFile,
  fillWorkbookTargets,
  fillXliffTargets,
  importBilingualFile,
  importResult,
} from "../helpers/bilingual-files";
import {
  approveTranslation,
  editorRow,
  openContentEditor,
  openRow,
  readTranslations,
  SAVED,
  typeTranslation,
} from "../helpers/content-editor-fixture";
import { expectNoBlockingFinding, waitForBlockingFinding } from "../helpers/editor-actions";
import { readVisibleSourceTexts } from "../helpers/file-settings";
import {
  provisionNativeProjectFixture,
  type NativeProjectFixture,
} from "../helpers/issue-sheet-fixture";
import { downloadTranslations, openFilesPage, uploadFileInBrowser } from "../helpers/project-files";
import { BACKGROUND_WORK } from "../helpers/public-api";
import { uiPattern } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 420_000;
const XLSX_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const XLIFF_TYPE = "application/xliff+xml";
const SHEET = "Copy";
const PATH = "app-copy.xlsx";
const LOCALES = ["fr-FR", "ar-SA"] as const;
const HEADER = ["Key", "Description", "Max length", "en-US", "fr-FR", "ar-SA", "es-ES"];
const SOURCE_COLUMN = HEADER.indexOf("en-US");
/** The pattern of the custom placeholders, such as ⟦NAME1⟧. */
const CUSTOM_PATTERN = "⟦[A-Z0-9]+⟧";
const MANY_NAMES = Array.from({ length: 15 }, (_, index) => `⟦NAME${index + 1}⟧`);

type Locale = (typeof LOCALES)[number];
type Cell = string | number;
type CopyString = { key: string; source: string; maxLength?: number };

/** One string for each placeholder form. Some translations move the placeholder. */
const STRINGS: (CopyString & Record<Locale, string>)[] = [
  {
    key: "braces.double",
    source: "Your balance is {{amount}} today",
    "fr-FR": "{{amount}} : c'est votre solde aujourd'hui",
    "ar-SA": "رصيدك اليوم هو {{amount}}",
  },
  {
    key: "braces.single",
    source: "Send {amount} to a friend",
    "fr-FR": "Envoyez {amount} à un ami",
    "ar-SA": "أرسل {amount} إلى صديق",
  },
  {
    key: "braces.number",
    source: "Step {0} is complete",
    "fr-FR": "L'étape {0} est terminée",
    "ar-SA": "اكتملت الخطوة {0}",
  },
  {
    key: "braces.dollar",
    source: "Pay ${amount} by Friday",
    "fr-FR": "Payez ${amount} avant vendredi",
    "ar-SA": "ادفع ${amount} قبل يوم الجمعة",
  },
  {
    key: "printf",
    source: "Hi %s, your parcel is here",
    "fr-FR": "Votre colis est arrivé, %s",
    "ar-SA": "مرحبًا %s، وصل طردك",
  },
  {
    key: "tag.pair",
    source: "<b>Good news:</b> your order shipped",
    "fr-FR": "Votre commande est partie, <b>bonne nouvelle !</b>",
    "ar-SA": "<b>خبر سار:</b> تم شحن طلبك",
  },
  {
    key: "tag.break",
    source: "Thank you.<br />See you soon",
    "fr-FR": "Merci.<br />À bientôt",
    "ar-SA": "شكرًا لك.<br />نراك قريبًا",
  },
  {
    key: "tag.variable",
    source: "You saved <amount> this month",
    "fr-FR": "Ce mois-ci, vous avez économisé <amount>",
    "ar-SA": "لقد وفرت <amount> هذا الشهر",
  },
  {
    key: "tag.link",
    source: 'Read the <a href="${link}">delivery guide</a>',
    "fr-FR": 'Lisez le <a href="${link}">guide de livraison</a>',
    "ar-SA": 'اقرأ <a href="${link}">دليل التوصيل</a>',
  },
  {
    key: "tag.image",
    source: "<img src={{avatar}} /> Welcome back",
    "fr-FR": "Bon retour <img src={{avatar}} />",
    "ar-SA": "<img src={{avatar}} /> مرحبًا بعودتك",
  },
  {
    key: "custom.one",
    source: "⟦NAME1⟧ sent you a gift",
    "fr-FR": "Un cadeau de ⟦NAME1⟧ vous attend",
    "ar-SA": "أرسل لك ⟦NAME1⟧ هدية",
  },
  {
    key: "custom.many",
    source: `On the trip: ${MANY_NAMES.join(", ")}`,
    "fr-FR": `${MANY_NAMES.toReversed().join(", ")} : tous du voyage`,
    "ar-SA": `في الرحلة: ${MANY_NAMES.join("، ")}`,
  },
  {
    key: "plain",
    source: "Fish & chips",
    "fr-FR": "Poisson & frites",
    "ar-SA": "سمك & بطاطس",
  },
];

/** The sheet with these translations, by key, in the columns of the project's languages. */
function sheetRows(
  strings: readonly CopyString[],
  texts: Partial<Record<Locale, Record<string, string>>> = {},
): Cell[][] {
  return [
    HEADER,
    ...strings.map(({ key, source, maxLength }) => [
      key,
      `Where ${key} shows`,
      maxLength ?? "",
      source,
      ...LOCALES.map((locale) => texts[locale]?.[key] ?? ""),
      // The project does not translate into Spanish.
      `Texto de ${key}`,
    ]),
  ];
}

function readRows(content: Buffer) {
  const book = XLSX.read(content, { type: "buffer" });
  expect(book.SheetNames).toEqual([SHEET]);
  return XLSX.utils.sheet_to_json<Cell[]>(book.Sheets[SHEET]!, { header: 1, defval: "" });
}

/** Signs in to a project with the custom pattern and uploads a workbook of these strings to it. */
async function openProjectWithWorkbook(name: string, strings: readonly CopyString[]) {
  const page = getE2ePage();
  await page.context().clearCookies();
  const identity = await loginAsAdmin(page);
  const project = await provisionNativeProjectFixture(identity, name, {
    targetLocales: [...LOCALES],
  });
  await db
    .update(schema.projects)
    .set({ placeholderPatterns: [CUSTOM_PATTERN] })
    .where(eq(schema.projects.id, project.projectId));
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(sheetRows(strings)), SHEET);
  await uploadFileInBrowser(page, project, {
    name: PATH,
    mimeType: XLSX_TYPE,
    content: XLSX.write(book, { type: "buffer", bookType: "xlsx" }) as Buffer,
  });
  await vi.waitFor(async () => {
    expect(await readVisibleSourceTexts(project.projectId, PATH)).toEqual(
      strings.map(({ source }) => source),
    );
  }, BACKGROUND_WORK);
  return { page, project };
}

/** Downloads one language of the workbook from the Files page and returns its rows. */
async function downloadRows(
  page: Page,
  project: NativeProjectFixture,
  locale: Locale,
  options?: { approvedOnly?: boolean },
) {
  await openFilesPage(page, project, PATH);
  return readRows((await downloadTranslations(page, PATH, locale, options)).content);
}

const FORMATS = [
  {
    format: "XLIFF",
    mimeType: XLIFF_TYPE,
    fill: (file: Buffer, texts: Record<string, string>) =>
      fillXliffTargets(file.toString("utf8"), texts),
  },
  { format: "XLSX", mimeType: XLSX_TYPE, fill: fillWorkbookTargets },
] as const;

describe("placeholders in a workbook translated in a bilingual file", () => {
  useE2eBrowser();

  // @journey offline.excel
  it.each(FORMATS)(
    "delivers exactly the text entered in the $format",
    async ({ format, mimeType, fill }) => {
      const { page, project } = await openProjectWithWorkbook(`${format} E2E`, STRINGS);

      for (const locale of LOCALES) {
        const texts = Object.fromEntries(STRINGS.map((string) => [string.key, string[locale]]));
        await openContentEditor(page, project, PATH, undefined, locale);
        await importBilingualFile(
          page,
          {
            name: `translated.${format.toLowerCase()}`,
            mimeType,
            content: fill(await exportBilingualFile(page, format), texts),
          },
          { approveChanged: true },
        );
        await selectionResult(
          page,
          uiPattern(contentEditorImportDialogMessages.importSuccess, { imported: STRINGS.length }),
        )
          .first()
          .waitFor({ state: "visible", timeout: BACKGROUND_WORK.timeout });

        expect(await readTranslations(project.projectId, locale)).toEqual(
          Object.fromEntries(
            Object.entries(texts).map(([key, text]) => [key, { text, status: "approved" }]),
          ),
        );
        // The source, the notes, Spanish and the project's other language are as uploaded.
        expect(await downloadRows(page, project, locale, { approvedOnly: true })).toEqual(
          sheetRows(STRINGS, { [locale]: texts }),
        );
      }
    },
    TEST_TIMEOUT_MS,
  );

  // @journey offline.excel
  it(
    "delivers a placeholder that was moved to the front in the editor",
    async () => {
      const string = { key: "balance", source: "Your balance is {{amount}} today" };
      const moved = "{{amount}} vous attendent aujourd'hui";
      const { page, project } = await openProjectWithWorkbook("Moved placeholder E2E", [string]);
      await openContentEditor(page, project, PATH);
      const row = editorRow(page, "Your balance is");
      await typeTranslation(page, row, moved);
      await expectNoBlockingFinding(row);
      await approveTranslation(row);
      await vi.waitFor(async () => {
        expect(await readTranslations(project.projectId)).toEqual({
          balance: { text: moved, status: "approved" },
        });
      }, SAVED);

      expect(await downloadRows(page, project, "fr-FR", { approvedOnly: true })).toEqual(
        sheetRows([string], { "fr-FR": { balance: moved } }),
      );
    },
    TEST_TIMEOUT_MS,
  );

  // @journey offline.excel
  it(
    "names a row over its limit, flags a lost placeholder, and imports a copy of the source only when asked",
    async () => {
      const strings: CopyString[] = [
        { key: "gift", source: "⟦NAME1⟧ sent you a gift" },
        { key: "product", source: "Lumora {plan} Plus" },
        { key: "pay", source: "Pay {amount}", maxLength: 16 },
        { key: "parcel", source: "Hi %s, your parcel is here" },
      ];
      const entered = {
        gift: "Un cadeau de ⟦NAME1⟧ vous attend",
        product: "Lumora {plan} Plus",
        // 18 characters, two over the limit.
        pay: "Payez {amount} ici",
        // Without its %s.
        parcel: "Votre colis est arrivé",
      };
      const { page, project } = await openProjectWithWorkbook("Refused rows E2E", strings);
      await openContentEditor(page, project, PATH);
      const file = {
        name: "translated.xlsx",
        mimeType: XLSX_TYPE,
        content: fillWorkbookTargets(await exportBilingualFile(page, "XLSX"), entered),
      };

      await importBilingualFile(page, file);
      await importResult(
        page,
        uiPattern(contentEditorImportDialogMessages.importQaMustFix, { count: 1, keys: "pay" }),
      ).waitFor({ state: "visible", timeout: BACKGROUND_WORK.timeout });
      for (const line of [
        uiPattern(contentEditorImportDialogMessages.importSuccess, { imported: 2 }),
        uiPattern(contentEditorImportDialogMessages.importProtected, { count: 1 }),
      ]) {
        expect(await importResult(page, line).count()).toBe(1);
      }
      const imported = {
        gift: { text: entered.gift, status: "needs_review" },
        parcel: { text: entered.parcel, status: "needs_review" },
      };
      expect(await readTranslations(project.projectId)).toEqual(imported);

      // The lost placeholder is saved as entered, and the editor flags it.
      await openContentEditor(page, project, PATH);
      const parcel = editorRow(page, "your parcel is here");
      await openRow(parcel);
      await waitForBlockingFinding(parcel);

      await importBilingualFile(page, file, { allowEqualToSource: true });
      await vi.waitFor(async () => {
        expect(await readTranslations(project.projectId)).toEqual({
          ...imported,
          product: { text: entered.product, status: "needs_review" },
        });
      }, BACKGROUND_WORK);

      const { pay: _refused, ...delivered } = entered;
      expect(await downloadRows(page, project, "fr-FR")).toEqual(
        sheetRows(strings, { "fr-FR": delivered }),
      );
      expect(await readTranslations(project.projectId, "ar-SA")).toEqual({});
    },
    TEST_TIMEOUT_MS,
  );
});
