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
 * A reviewer who works outside the app: downloads the editor's list as CSV, Word or TMX, changes the
 * file in their own program and imports it. Every change comes back once and in the right place.
 *
 * XLIFF is covered by `content-editor-bilingual-import.e2e.ts`, and Excel by
 * `excel-bilingual-placeholders.e2e.ts`.
 */
import { eq } from "drizzle-orm";
import type { Page } from "playwright";
import { describe, expect, it } from "vite-plus/test";

import { projectFileCatApiMessages } from "@/components/content-editor/project-file/project-file-content-editor-api.messages";
import { contentEditorQueueFilterCategoryMessages } from "@/packages/content-editor/filtering-strings/filter-categories.messages";
import { selectionResult } from "../helpers/done-mark";
import { contentEditorImportDialogMessages } from "../../packages/content-editor/importing-and-exporting/import-dialog.messages";
import { filterNameMessages } from "../../packages/content-editor/filtering-strings/filter-names.messages";
import { db, schema } from "@/lib/database/client";
import { maxCatFilteredExportSegments } from "@/lib/projects/content-editor/content-editor-filtered-export";
import { DEFAULT_QA_POLICY } from "@/packages/qa/setting-checks/qa-policy";

import { getE2ePage, loginWithRole, useE2eBrowser } from "../fixtures/browser";
import { exportBilingualFile, importBilingualFile, toast } from "../helpers/bilingual-files";
import {
  editorRow,
  filterQueue,
  openContentEditor,
  provisionEditorFixture,
  readRevisions,
  readTranslations,
  seedLargeSourceFile,
  seedTranslations,
  type SeededString,
} from "../helpers/content-editor-fixture";
import { htmlDocument, openUploadedDocument, showView } from "../helpers/document-fixture";
import {
  changeReviewTargets,
  editReviewTargets,
  readReviewTargets,
  REVIEW_FILE_TYPES,
  saveCsvInExcel,
  saveInWord,
  saveInWordWithTrackedChanges,
  withoutLastTag,
  type ReviewFormat,
} from "../helpers/offline-review-files";
import { BACKGROUND_WORK } from "../helpers/public-api";
import { uiPattern, uiText } from "../helpers/ui-text";
import { expectFailure } from "../helpers/failure-notice";

const TEST_TIMEOUT_MS = 300_000;
const LARGE_FILE_TIMEOUT_MS = 600_000;
/** The list is read 100 strings at a time, so 5,000 take a while. */
const LARGE_TRANSFER_TIMEOUT_MS = 180_000;
const FORMATS: ReviewFormat[] = ["CSV", "DOCX", "TMX"];

const inReview = (key: string, sourceText: string, text: string): SeededString => ({
  key,
  sourceText,
  text,
  status: "needs_review",
});

/** Texts that a CSV, a Word table or XML must quote, split or escape. */
const REVIEWED: SeededString[] = [
  inReview("greeting", "Hello", "Bonjour"),
  inReview("quoted", 'Say "hi", then; wait', 'Dites « salut », puis "attendez" ; merci'),
  inReview("lines", "First line\nSecond line\n\nLast line", "Un\nDeux\n\nTrois"),
  inReview("formula", "=SUM(A1:A3)", "=SOMME(A1:A3)"),
  inReview("markup", "Fish & chips <new>", "Poisson & frites <nouveau>"),
  // Word keeps special spaces as text, and special hyphens as elements.
  inReview("hyphens", "Co-op price: $5", "Prix\u00A0co\u2011op\u00A0: 5\u202F$ en promo\u00ADtion"),
  // The same source text with different translations.
  inReview("open.action", "Open", "Ouvrir"),
  inReview("open.state", "Open", "Ouvert"),
];
/** A draft needs review too. */
const DRAFT: SeededString = {
  key: "later",
  sourceText: "See you later",
  text: "À plus tard",
  status: "draft",
};
/** Strings that a list of those that need review leaves out. */
const OTHERS: SeededString[] = [
  { key: "thanks", sourceText: "Thank you", text: "Merci", status: "approved" },
  { key: "soon", sourceText: "Coming soon" },
];
const CHANGES = {
  greeting: 'Salut, "toi" ;\nça va & bien ?',
  "open.action": "Ouvrez",
};

const textsOf = (strings: readonly SeededString[]) =>
  Object.fromEntries(strings.flatMap(({ key, text }) => (text === undefined ? [] : [[key, text]])));

/** Signs in as a manager and opens a new French file of these strings. */
async function openEditor(strings: readonly SeededString[]) {
  const page = getE2ePage();
  await page.context().clearCookies();
  const identity = await loginWithRole(page, "localization_manager");
  const { project, file } = await provisionEditorFixture(identity, strings);
  await openContentEditor(page, project, file.sourcePath);
  return { page, project, file };
}

/** Imports the reviewer's file into the open editor. */
async function importReview(
  page: Page,
  format: ReviewFormat,
  content: Buffer,
  { timeout = BACKGROUND_WORK.timeout, imported }: { timeout?: number; imported: number },
) {
  await importBilingualFile(page, {
    name: `review.${format.toLowerCase()}`,
    mimeType: REVIEW_FILE_TYPES[format],
    content,
  });
  const success = uiPattern(contentEditorImportDialogMessages.importSuccess, { imported });
  // The dialog stays open and lists the rows it could not import. With none, it closes.
  const dialog = page.getByRole("dialog").filter({ hasText: success });
  const result = selectionResult(page, success).first().or(dialog);
  await result.waitFor({ state: "visible", timeout });
  const summary = await result.innerText();
  if (await dialog.isVisible()) {
    await dialog
      .getByRole("button", { name: uiText(contentEditorImportDialogMessages.done), exact: true })
      .click();
    await dialog.waitFor({ state: "hidden" });
  }
  return summary;
}

async function revisionCounts(keyIds: Record<string, string>) {
  const counts: Record<string, number> = {};
  for (const [key, id] of Object.entries(keyIds)) {
    counts[key] = (await readRevisions(id)).length;
  }
  return counts;
}

/** What the database must hold once these texts replaced the ones before. */
const withTexts = (
  before: Awaited<ReturnType<typeof readTranslations>>,
  texts: Record<string, string>,
) => ({
  ...before,
  ...Object.fromEntries(
    Object.entries(texts).map(([key, text]) => [key, { text, status: "needs_review" }]),
  ),
});

describe("an offline review of the editor's list", () => {
  useE2eBrowser();

  // @journey offline.download
  it.each(FORMATS)(
    "brings back only the two targets changed in a filtered %s, once each",
    async (format) => {
      const { page, project, file } = await openEditor([...REVIEWED, DRAFT, ...OTHERS]);
      await filterQueue(
        page,
        contentEditorQueueFilterCategoryMessages.status,
        uiText(filterNameMessages.filterNeedsReview),
      );
      await editorRow(page, "Thank you").waitFor({ state: "detached" });
      const before = await readTranslations(project.projectId);
      const revisionsBefore = await revisionCounts(file.keyIds);

      const exported = await exportBilingualFile(page, format);
      expect(await readReviewTargets(format, exported)).toEqual({
        ...textsOf([...REVIEWED, DRAFT]),
        // A spreadsheet would run the text as a formula without the apostrophe.
        ...(format === "CSV" ? { formula: "'=SOMME(A1:A3)" } : {}),
      });
      await importReview(page, format, await changeReviewTargets(format, exported, CHANGES), {
        imported: 2,
      });

      expect(await readTranslations(project.projectId)).toEqual(withTexts(before, CHANGES));
      expect(await revisionCounts(file.keyIds)).toEqual({
        ...revisionsBefore,
        greeting: revisionsBefore.greeting! + 1,
        "open.action": revisionsBefore["open.action"]! + 1,
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey offline.download.text
  it.each(FORMATS)(
    "keeps Arabic and Japanese targets as written in a %s",
    async (format) => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const identity = await loginWithRole(page, "localization_manager");
      const { project, file } = await provisionEditorFixture(
        identity,
        [
          { key: "balance", sourceText: "Your balance is {amount}, Sam" },
          { key: "welcome", sourceText: "Welcome" },
          { key: "guide", sourceText: "Read the Lumora guide (PDF)." },
        ],
        { targetLocales: ["ar-SA", "ja-JP"] },
      );
      const languages = [
        {
          locale: "ar-SA",
          texts: {
            balance: "رصيدك هو {amount}، سام",
            welcome: "أهلًا",
            guide: "اقرأ دليل Lumora\u200F (PDF).",
          },
          changes: {
            balance: "سام، رصيدك الآن: {amount}؛ شكرًا",
            welcome: "مرحبًا بك\nفي Lumora\u200F!",
          },
        },
        {
          locale: "ja-JP",
          texts: {
            balance: "Samさん、残高は{amount}です",
            welcome: "ようこそ",
            guide: "Lumoraガイド（PDF）をお読みください。",
          },
          changes: {
            balance: "Samさんの残高：{amount}、ありがとうございます。",
            welcome: "「Lumora」へ\nようこそ！",
          },
        },
      ];
      for (const { locale, texts } of languages) {
        await seedTranslations(
          project,
          locale,
          Object.fromEntries(
            Object.entries(texts).map(([key, text]) => [key, { text, status: "needs_review" }]),
          ),
        );
      }
      const readAll = () =>
        Promise.all(languages.map(({ locale }) => readTranslations(project.projectId, locale)));

      for (const [index, { locale, texts, changes }] of languages.entries()) {
        await openContentEditor(page, project, file.sourcePath, undefined, locale);
        const before = await readAll();
        const exported = await exportBilingualFile(page, format);
        expect(await readReviewTargets(format, exported)).toEqual(texts);

        await importReview(page, format, await changeReviewTargets(format, exported, changes), {
          imported: 2,
        });

        expect(await readAll()).toEqual(
          before.map((saved, other) => (other === index ? withTexts(saved, changes) : saved)),
        );
      }
    },
    TEST_TIMEOUT_MS,
  );

  // @journey offline.download.text
  it.each(FORMATS)(
    "brings inline tags back from a %s, and names a row that lost one",
    async (format) => {
      const document = await openUploadedDocument({
        extension: ".html",
        content: htmlDocument([
          'Read our <a href="https://shop.example.com/guide">guide</a> before you leave.',
          "Pay with <b>your card</b> today.",
          "Every bag is <i>waterproof</i>.",
        ]),
        namePrefix: "Offline review E2E",
      });
      const { page, project, projectId, sourcePath, segments } = document;
      const [guide, card, bag] = segments;
      // Each hidden marker of a tag stays where the English text has it.
      const translate = (text: string, words: Record<string, string>) =>
        Object.entries(words).reduce((result, [from, to]) => {
          expect(result).toContain(from);
          return result.replace(from, to);
        }, text);
      const texts = {
        [guide!.key]: translate(guide!.sourceText, {
          "Read our ": "Lisez notre ",
          " before you leave.": " avant de partir.",
        }),
        [card!.key]: translate(card!.sourceText, {
          "Pay with ": "Payez avec ",
          "your card": "votre carte",
          " today.": " aujourd'hui.",
        }),
        [bag!.key]: translate(bag!.sourceText, {
          "Every bag is ": "Chaque sac est ",
          waterproof: "étanche",
        }),
      };
      await seedTranslations(
        project,
        "fr-FR",
        Object.fromEntries(
          Object.entries(texts).map(([key, text]) => [key, { text, status: "needs_review" }]),
        ),
      );
      const before = await readTranslations(projectId);
      await openContentEditor(page, project, sourcePath);
      await showView(page, "grid");

      const exported = await exportBilingualFile(page, format);
      expect(await readReviewTargets(format, exported)).toEqual({
        [guide!.key]:
          'Lisez notre <a href="https://shop.example.com/guide">guide</a> avant de partir.',
        [card!.key]: "Payez avec <b>votre carte</b> aujourd'hui.",
        [bag!.key]: "Chaque sac est <i>étanche</i>.",
      });
      const summary = await importReview(
        page,
        format,
        await editReviewTargets(format, exported, {
          [guide!.key]: (target) => target.replace("Lisez notre", "Consultez notre"),
          [card!.key]: (target) => withoutLastTag(format, target),
        }),
        { imported: 1 },
      );

      expect(summary).toContain(
        uiText(contentEditorImportDialogMessages.importTagMismatch, {
          count: 1,
          keys: card!.key,
        }),
      );
      expect(await readTranslations(projectId)).toEqual(
        withTexts(before, {
          [guide!.key]: texts[guide!.key]!.replace("Lisez notre", "Consultez notre"),
        }),
      );
    },
    TEST_TIMEOUT_MS,
  );

  // By default a lost placeholder is saved and flagged: see `excel-bilingual-placeholders.e2e.ts`.
  // @journey offline.download.text
  it.each(FORMATS)(
    "names a row of a %s that lost a placeholder when the project requires it",
    async (format) => {
      const { page, project } = await openEditor([
        inReview("cart", "{count} items for {name}", "{count} articles pour {name}"),
        inReview("parcel", "Hi %s, your parcel is here", "Bonjour %s, votre colis est là"),
        inReview("total", "Total: {{total}}", "Total : {{total}}"),
      ]);
      await db
        .update(schema.projects)
        .set({
          qaCheckPolicy: {
            ...DEFAULT_QA_POLICY,
            placeholder_mismatch: { enabled: true, severity: "error", dismissible: false },
          },
        })
        .where(eq(schema.projects.id, project.projectId));
      const before = await readTranslations(project.projectId);
      const moved = "{name}, vous avez {count} articles";

      const summary = await importReview(
        page,
        format,
        await changeReviewTargets(format, await exportBilingualFile(page, format), {
          cart: moved,
          parcel: "Bonjour, votre colis est là",
        }),
        { imported: 1 },
      );

      expect(summary).toContain(
        uiText(contentEditorImportDialogMessages.importQaMustFix, { count: 1, keys: "parcel" }),
      );
      expect(await readTranslations(project.projectId)).toEqual(withTexts(before, { cart: moved }));
    },
    TEST_TIMEOUT_MS,
  );

  // @journey offline.download.saved
  it.each([
    { name: "semicolons", separator: ";", byteOrderMark: true },
    { name: "commas and a byte order mark", separator: ",", byteOrderMark: true },
    { name: "semicolons and no byte order mark", separator: ";", byteOrderMark: false },
  ] as const)(
    "imports a CSV that Excel saved with $name",
    async ({ separator, byteOrderMark }) => {
      const { page, project } = await openEditor(REVIEWED);
      const before = await readTranslations(project.projectId);
      const changed = await changeReviewTargets(
        "CSV",
        await exportBilingualFile(page, "CSV"),
        CHANGES,
      );

      await importReview(page, "CSV", saveCsvInExcel(changed, { separator, byteOrderMark }), {
        imported: 2,
      });

      expect(await readTranslations(project.projectId)).toEqual(withTexts(before, CHANGES));
    },
    TEST_TIMEOUT_MS,
  );

  // @journey offline.download.saved.refused
  it(
    "turns away a CSV that Excel did not save as UTF-8, and writes nothing",
    async () => {
      const { page, project } = await openEditor([
        inReview("already", "Already here", "Déjà là"),
        inReview("greeting", "Hello", "Bonjour"),
      ]);
      const before = await readTranslations(project.projectId);
      const changed = await changeReviewTargets("CSV", await exportBilingualFile(page, "CSV"), {
        greeting: "Salut",
      });
      const saved = saveCsvInExcel(changed, { separator: ";", byteOrderMark: false });

      await importBilingualFile(page, {
        name: "review.csv",
        mimeType: REVIEW_FILE_TYPES.CSV,
        // The encoding of Excel's plain "CSV" type on a Western European computer.
        content: Buffer.from(saved.toString("utf8"), "latin1"),
      });

      await expectFailure(page, undefined, { timeout: BACKGROUND_WORK.timeout });
      expect(await readTranslations(project.projectId)).toEqual(before);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey offline.download.saved
  it(
    "imports a Word file that Word saved again",
    async () => {
      const { page, project } = await openEditor(REVIEWED);
      const before = await readTranslations(project.projectId);
      const changes = { ...CHANGES, lines: "Un\nDeux et demi" };

      await importReview(
        page,
        "DOCX",
        await saveInWord(await exportBilingualFile(page, "DOCX"), changes),
        { imported: 3 },
      );

      expect(await readTranslations(project.projectId)).toEqual(withTexts(before, changes));
    },
    TEST_TIMEOUT_MS,
  );

  // @journey offline.download.saved.tracked
  it(
    "imports a Word file with tracked changes as if they were accepted",
    async () => {
      const { page, project } = await openEditor(REVIEWED);
      const before = await readTranslations(project.projectId);
      const changes = {
        // One line became two, four became two, and one was replaced.
        greeting: "Salut\ntoi",
        lines: "Un seul\nDeux",
        "open.action": "Ouvrez",
      };

      await importReview(
        page,
        "DOCX",
        await saveInWordWithTrackedChanges(await exportBilingualFile(page, "DOCX"), changes),
        { imported: 3 },
      );

      expect(await readTranslations(project.projectId)).toEqual(withTexts(before, changes));
    },
    TEST_TIMEOUT_MS,
  );

  // @journey offline.download.limit
  it(
    "says that a list over the limit is cut, and imports the strings that are in the file",
    async () => {
      const { page, project } = await openEditor([
        inReview("small", "Small file", "Petit fichier"),
      ]);
      const large = await seedLargeSourceFile(project, maxCatFilteredExportSegments + 1);
      await openContentEditor(page, project, large.sourcePath);
      const before = await readTranslations(project.projectId);

      const [exported] = await Promise.all([
        exportBilingualFile(page, "CSV", { timeout: LARGE_TRANSFER_TIMEOUT_MS }),
        toast(
          page,
          uiPattern(projectFileCatApiMessages.filteredExportTruncated, {
            count: maxCatFilteredExportSegments,
          }),
        )
          .first()
          .waitFor({ state: "visible", timeout: LARGE_TRANSFER_TIMEOUT_MS }),
      ]);
      // The file has the first strings of the list, and only the last one is missing.
      const last = `large.${maxCatFilteredExportSegments + 1}`;
      const { small: _otherFile, [last]: _leftOut, ...inFile } = before;
      expect(await readReviewTargets("CSV", exported)).toEqual(
        Object.fromEntries(Object.entries(inFile).map(([key, { text }]) => [key, text])),
      );

      const changes = {
        "large.1": "Premier texte",
        [`large.${maxCatFilteredExportSegments}`]: "Dernier texte du fichier",
      };
      await importReview(page, "CSV", await changeReviewTargets("CSV", exported, changes), {
        imported: 2,
        timeout: LARGE_TRANSFER_TIMEOUT_MS,
      });

      expect(await readTranslations(project.projectId)).toEqual(withTexts(before, changes));
    },
    LARGE_FILE_TIMEOUT_MS,
  );
});
