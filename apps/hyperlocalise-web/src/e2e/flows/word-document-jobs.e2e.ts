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
 * A Word document that repeats a paragraph: a job keeps its layout, and Merge identical strings
 * gives every copy one translation.
 *
 * Two programs write these files: the CLI in the sandbox writes a job's output, and the web app
 * writes Download translations.
 */
import { and, asc, eq } from "drizzle-orm";
import type { Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { differentTranslationsMessages } from "../../packages/content-editor/translating-identical-strings/different-translations.messages";
import { occurrenceBadgeMessages } from "../../packages/strings/describing-strings/occurrence-badge.messages";
import { contentEditorRowSizeMessages } from "@/packages/content-editor/choosing-row-size/row-size.messages";
import { viewToolbarMessages } from "@/components/ui/view-toolbar.messages";
import { db, schema } from "@/lib/database/client";
import { importFiltersDialogMessages as importMessages } from "@/packages/files/changing-files/import-filters-dialog.messages";

import { loginAsIdentity, useE2eBrowser } from "../fixtures/browser";
import {
  approveButton,
  chooseDisplayOption,
  editorRow,
  lockString,
  openContentEditor,
  openRow,
  readTranslations,
  saveDraft,
  SAVED,
  seedStringsTask,
  seedTranslations,
  signInMember,
  typeTranslation,
} from "../helpers/content-editor-fixture";
import { openUploadedDocument } from "../helpers/document-fixture";
import { downloadJobOutput, readFileJob } from "../helpers/file-job-fixture";
import { openFileSetting, readFileSettings, saveFileSetting } from "../helpers/file-settings";
import {
  downloadTranslations,
  openFilesPage,
  translateFileAndWait,
} from "../helpers/project-files";
import { uiText } from "../helpers/ui-text";
import {
  PICTURE_DESCRIPTION,
  readPictureDescriptions,
  readWordFile,
  wordFile,
  type WordParagraph,
} from "../helpers/word-file";

/** An import, a job, the editor and downloads. */
const TEST_TIMEOUT_MS = 480_000;
const UI_TIMEOUT_MS = 30_000;
const FRENCH = "fr-FR";
/** What the AI mock puts before each translation. */
const machine = (source: string) => `[${FRENCH}] ${source}`;

const GATE = "Close the gate behind you.";
/** The same words with other punctuation: not a copy. */
const GATE_LOUD = "Close the gate behind you!";
const GATE_FR = "Fermez le portail derrière vous.";

const GUIDE: readonly WordParagraph[] = [
  { text: "Garden volunteer guide", style: "Heading1" },
  { text: "Before you start", style: "Heading2" },
  { text: GATE },
  { text: "Put on your gloves", isListItem: true },
  { text: "Fill the watering can", isListItem: true },
  { text: "", hasImage: true },
  { text: "While you work", style: "Heading2" },
  { text: GATE },
  { text: GATE_LOUD },
  { text: "Tools: Put each one back in the shed.", label: "Tools:", isListItem: true },
  { text: "When you finish", style: "Heading2" },
  { text: GATE },
  { text: "Compost: Empty your bucket in the green bin.", label: "Compost:" },
  { text: "If you come back later", style: "Heading2" },
  { text: GATE },
];
/** The strings of the guide. The picture's paragraph has no text, so it is none. */
const STRINGS = GUIDE.filter(({ text }) => text);

/** A paragraph's string: its bold label is between a pair of hidden tokens, `o0` and `c0` in hex. */
const segmentText = ({ text, label }: WordParagraph) =>
  label ? `\x1eHLOXPH_6F30_0\x1f${label}\x1eHLOXPH_6330_1\x1f${text.slice(label.length)}` : text;

type OpenedDocument = Awaited<ReturnType<typeof openUploadedDocument>>;

/** Uploads the guide, checks that its strings are its texts and nothing else, and opens it. */
async function openGuide() {
  const source = await wordFile(GUIDE);
  const document = await openUploadedDocument({
    extension: ".docx",
    content: source,
    segments: STRINGS.map(segmentText),
    namePrefix: "Word document E2E",
  });
  const copies = document.segments
    .filter(({ sourceText }) => sourceText === GATE)
    .map(({ id, key }) => ({ id, key }));
  expect(copies).toHaveLength(4);
  return { ...document, source, copies };
}

/** The guide as it must come back: its own layout, with these texts in place of its own. */
async function translatedGuide(
  source: Uint8Array,
  translate: (paragraph: WordParagraph, index: number) => string,
) {
  const { paragraphs, layout } = await readWordFile(source);
  return {
    layout,
    paragraphs: paragraphs.map((paragraph, index) => ({
      ...paragraph,
      text: translate(GUIDE[index]!, index),
    })),
  };
}

/** The guide with a translation for each copy of the repeated paragraph, and nothing else. */
function guideWithCopies(source: Uint8Array, texts: readonly string[]) {
  const copies = GUIDE.flatMap(({ text }, index) => (text === GATE ? [index] : []));
  return translatedGuide(source, ({ text }, index) =>
    text === GATE ? texts[copies.indexOf(index)]! : text,
  );
}

/** The guide from Download translations. */
async function downloadGuide(
  { page, project, sourcePath }: OpenedDocument,
  options?: { approvedOnly: boolean },
) {
  await openFilesPage(page, project, sourcePath);
  const { content } = await downloadTranslations(page, sourcePath, FRENCH, options);
  return readWordFile(content);
}

/** Merges identical strings, and returns the one row of the repeated paragraph. */
async function mergeCopies(page: Page) {
  const badge = (count: number) => uiText(occurrenceBadgeMessages.occurrenceBadge, { count });
  await chooseDisplayOption(page, viewToolbarMessages.groupingLabel, "grouped");
  const row = editorRow(page, GATE);
  // The copies show their count for a moment before they become one row.
  await vi.waitFor(async () => {
    expect(await row.count()).toBe(1);
    expect(await row.getByText(badge(4), { exact: true }).count()).toBe(1);
  }, SAVED);
  const loud = editorRow(page, GATE_LOUD);
  expect(await loud.count()).toBe(1);
  expect(await loud.getByText(/^×\d+$/).count()).toBe(0);
  return row;
}

/** Waits until the copies have these translations, top to bottom, and no other string has one. */
async function waitForCopies(
  { projectId, copies }: { projectId: string; copies: readonly { key: string }[] },
  translations: readonly { text: string; status: string }[],
) {
  await vi.waitFor(async () => {
    expect(await readTranslations(projectId)).toEqual(
      Object.fromEntries(copies.map(({ key }, index) => [key, translations[index]])),
    );
  }, SAVED);
}

describe("a Word document that repeats a paragraph", () => {
  useE2eBrowser();

  // @journey files.format.word
  it(
    "keeps its lists, bold labels, styles and picture through a job",
    async () => {
      const document = await openGuide();
      const { page, project, projectId, sourcePath, secret, source } = document;
      const labels = await db
        .select({ inlineTags: schema.projectTranslationKeys.inlineTags })
        .from(schema.projectTranslationKeys)
        .where(
          and(
            eq(schema.projectTranslationKeys.projectId, projectId),
            eq(schema.projectTranslationKeys.isHidden, false),
          ),
        )
        .orderBy(asc(schema.projectTranslationKeys.position));
      expect(labels.map(({ inlineTags }) => inlineTags)).toEqual(
        STRINGS.map(({ label }) =>
          label ? { HLOXPH_6F30_0: "<b>", HLOXPH_6330_1: "</b>" } : null,
        ),
      );

      const jobs = await translateFileAndWait(page, project, sourcePath);

      expect(jobs.map(({ status }) => status)).toEqual(["succeeded"]);
      expect(await readTranslations(projectId)).toEqual(
        Object.fromEntries(
          document.segments.map(({ key, sourceText }) => [
            key,
            { text: machine(sourceText), status: "needs_review" },
          ]),
        ),
      );
      // Every copy of the repeated paragraph is the same text here, too.
      const expected = await translatedGuide(source, ({ text }) => text && machine(text));
      const { outcome } = await readFileJob(jobs[0]!.id);
      const output = await downloadJobOutput(secret, outcome, FRENCH);
      expect(await readWordFile(output.content), "job output").toEqual(expected);
      expect(await downloadGuide(document), "download").toEqual(expected);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey files.format.office.alt
  it(
    "translates the picture's description once the import filters ask for it",
    async () => {
      const document = await openGuide();
      const { page, project, projectId, sourcePath, secret, source } = document;

      const dialog = await openFileSetting(page, project, sourcePath, "importFilters");
      await dialog
        .getByRole("checkbox", { name: uiText(importMessages.officeAltTextHint) })
        .check();
      await saveFileSetting(dialog, "importFilters");
      const { importSettings } = await readFileSettings(projectId, sourcePath);
      expect(importSettings.office).toEqual({ altText: true });
      // The description comes where the picture is, between the texts around it.
      const texts = GUIDE.map((paragraph) =>
        paragraph.hasImage ? PICTURE_DESCRIPTION : segmentText(paragraph),
      );
      const visibleKeys = and(
        eq(schema.projectTranslationKeys.projectId, projectId),
        eq(schema.projectTranslationKeys.isHidden, false),
      );
      await vi.waitFor(async () => {
        const rows = await db
          .select({ text: schema.projectTranslationKeys.sourceText })
          .from(schema.projectTranslationKeys)
          .where(visibleKeys)
          .orderBy(asc(schema.projectTranslationKeys.position));
        expect(rows.map(({ text }) => text)).toEqual(texts);
      }, SAVED);

      const jobs = await translateFileAndWait(page, project, sourcePath);

      expect(jobs.map(({ status }) => status)).toEqual(["succeeded"]);
      const expected = await translatedGuide(source, ({ text }) => text && machine(text));
      const { outcome } = await readFileJob(jobs[0]!.id);
      const output = await downloadJobOutput(secret, outcome, FRENCH);
      expect(await readWordFile(output.content), "job output").toEqual(expected);
      expect(await readPictureDescriptions(output.content)).toEqual([machine(PICTURE_DESCRIPTION)]);

      await openFilesPage(page, project, sourcePath);
      const { content } = await downloadTranslations(page, sourcePath, FRENCH);
      expect(await readWordFile(content), "download").toEqual(expected);
      expect(await readPictureDescriptions(content)).toEqual([machine(PICTURE_DESCRIPTION)]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey editor.merged
  it(
    "approves one translation for every copy, and leaves other punctuation on its own row",
    async () => {
      const document = await openGuide();
      const { page, source } = document;

      const row = await mergeCopies(page);
      await typeTranslation(page, row, GATE_FR);
      await approveButton(row).click({ timeout: UI_TIMEOUT_MS });

      await waitForCopies(document, Array(4).fill({ text: GATE_FR, status: "approved" }));
      expect(await downloadGuide(document, { approvedOnly: true })).toEqual(
        await guideWithCopies(source, Array(4).fill(GATE_FR)),
      );
    },
    TEST_TIMEOUT_MS,
  );

  // @journey editor.merged.differ
  it(
    "shows copies with different translations, and applies one of them to all",
    async () => {
      const document = await openGuide();
      const { page, project, sourcePath, source, copies } = document;
      const other = "Refermez bien le portail.";
      const before = [GATE_FR, other, GATE_FR, GATE_FR];
      await seedTranslations(
        project,
        FRENCH,
        Object.fromEntries(
          copies.map(({ key }, index) => [key, { text: before[index]!, status: "needs_review" }]),
        ),
      );
      expect(await downloadGuide(document)).toEqual(await guideWithCopies(source, before));
      await openContentEditor(page, project, sourcePath);

      // Compact, the default row size, shows this label only when the status dot is hovered.
      await chooseDisplayOption(page, contentEditorRowSizeMessages.rowSizeGroup, "comfortable");
      const row = await mergeCopies(page);
      const different = row.getByText(uiText(differentTranslationsMessages.differentTranslations), {
        exact: true,
      });
      await different.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      await openRow(row);
      const variant = (count: number) =>
        row.getByRole("group", {
          name: uiText(occurrenceBadgeMessages.occurrences, { count }),
          exact: true,
        });
      await variant(3)
        .getByRole("textbox")
        .filter({ hasText: GATE_FR })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      await variant(1)
        .getByRole("textbox")
        .filter({ hasText: other })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      await variant(1)
        .getByRole("button", {
          name: uiText(differentTranslationsMessages.applyToAll),
          exact: true,
        })
        .click({ timeout: UI_TIMEOUT_MS });

      // The copy that had this text already keeps its status.
      await waitForCopies(
        document,
        ["draft", "needs_review", "draft", "draft"].map((status) => ({ text: other, status })),
      );
      await different.waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
      expect(await downloadGuide(document)).toEqual(
        await guideWithCopies(source, Array(4).fill(other)),
      );
    },
    TEST_TIMEOUT_MS,
  );

  // @journey editor.merged.locked
  it(
    "keeps a locked and an approved copy when a translator saves the merged row",
    async () => {
      const document = await openGuide();
      const { page, identity, project, sourcePath, segments, source, copies } = document;
      const old = "Fermez le portail.";
      const statuses = ["needs_review", "needs_review", "approved", "needs_review"] as const;
      await seedTranslations(
        project,
        FRENCH,
        Object.fromEntries(
          copies.map(({ key }, index) => [key, { text: old, status: statuses[index]! }]),
        ),
      );
      await lockString(project, copies[1]!.id);
      const { userId } = await signInMember(page, identity, "translator");
      await seedStringsTask(project, {
        ownerUserId: userId,
        keyIds: segments.map(({ id }) => id),
      });
      await openContentEditor(page, project, sourcePath);

      await saveDraft(page, await mergeCopies(page), GATE_FR);

      await waitForCopies(document, [
        { text: GATE_FR, status: "draft" },
        { text: old, status: "needs_review" },
        { text: old, status: "approved" },
        { text: GATE_FR, status: "draft" },
      ]);
      await page.context().clearCookies();
      await loginAsIdentity(page, identity);
      expect(await downloadGuide(document)).toEqual(
        await guideWithCopies(source, [GATE_FR, old, old, GATE_FR]),
      );
    },
    TEST_TIMEOUT_MS,
  );
});
