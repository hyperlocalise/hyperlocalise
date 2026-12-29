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
 * The preview of a file made of strings: a page to read, a table, subtitles, a drawing or an
 * animation, beside its translated copy, which each saved string changes.
 */
import type { Locator, Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { showingFilesMessages } from "../../packages/content-editor/showing-files/showing-files.messages";
import { stringFileViewerMessages as messages } from "../../packages/content-editor/showing-files/string-file-viewer.messages";

import { useE2eBrowser } from "../fixtures/browser";
import { editorRow, readTranslations, SAVED, saveDraft } from "../helpers/content-editor-fixture";
import {
  applyLayoutPreset,
  openUploadedDocument,
  showView,
  type UploadedDocumentOptions,
} from "../helpers/document-fixture";
import { lottieAnimation } from "../helpers/lottie-file";
import { uiText } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 240_000;
const UI = { timeout: 30_000 };
const FRENCH = "fr-FR";

const XLIFF = `<?xml version="1.0" encoding="UTF-8"?>
<xliff version="1.2" xmlns="urn:oasis:names:tc:xliff:document:1.2">
  <file original="guide.html" source-language="en-US" target-language="fr-FR" datatype="html">
    <body>
      <trans-unit id="heading" restype="x-h1"><source>Travel guide</source></trans-unit>
      <trans-unit id="welcome"><source>Welcome to the <g id="1" ctype="bold">harbour city</g>.</source></trans-unit>
      <trans-unit id="goodbye"><source>See you soon.</source></trans-unit>
    </body>
  </file>
</xliff>
`;

const XML = `<?xml version="1.0" encoding="UTF-8"?>
<topic>
  <title>Travel guide</title>
  <shortdesc>Welcome to the harbour city.</shortdesc>
  <openingHours>From 9 am to 6 pm</openingHours>
</topic>
`;

const CSV = `key,value
day_pass,Day pass
note,Bring water
`;

const SRT = `1
00:00:01,000 --> 00:00:03,000
Welcome to the harbour.

2
00:00:04,000 --> 00:00:06,500
<i>Bring water.</i>
`;

const SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 160">
  <rect width="400" height="160" fill="#0f766e"/>
  <text x="40" y="92" font-size="36" fill="#fff">Day pass</text>
</svg>
`;

/** Uploads a file of strings and shows its preview, with the file and its translated copy. */
async function openPreview(
  extension: UploadedDocumentOptions["extension"],
  content: string,
): Promise<{ page: Page; projectId: string; source: Locator; translated: Locator }> {
  const { page, projectId, sourcePath } = await openUploadedDocument({
    extension,
    content,
    namePrefix: "File previews E2E",
  });
  await applyLayoutPreset(page, "visual");
  await showView(page, "filePreview");
  for (const [message, locale] of [
    [showingFilesMessages.sourceHeading, "en-US"],
    [showingFilesMessages.targetHeading, FRENCH],
  ] as const) {
    await page
      .getByRole("heading", { name: uiText(message, { locale }), exact: true })
      .waitFor({ state: "visible", ...UI });
  }
  const panes = page.getByRole("group", { name: sourcePath, exact: true });
  await panes.nth(1).waitFor({ state: "visible", ...UI });
  return { page, projectId, source: panes.first(), translated: panes.nth(1) };
}

/** Saves a translation as a draft in the grid, and goes back to the preview without a reload. */
async function translate(page: Page, projectId: string, sourceText: string, text: string) {
  await showView(page, "grid");
  await saveDraft(page, editorRow(page, sourceText), text);
  await vi.waitFor(async () => {
    const saved = Object.values(await readTranslations(projectId));
    expect(saved).toContainEqual({ text, status: "draft" });
  }, SAVED);
  await showView(page, "filePreview");
}

const waitForText = (place: Locator, text: string) =>
  place
    .getByText(text, { exact: true })
    .first()
    .waitFor({ state: "visible", ...UI });

describe("previews of files made of strings", () => {
  useE2eBrowser();

  // @journey document.preview.xml
  it(
    "shows an XLIFF file as a page, marks what has no translation, and opens a clicked text",
    async () => {
      const { page, projectId, source, translated } = await openPreview(".xlf", XLIFF);
      const untranslated = translated.getByText(uiText(messages.untranslated), { exact: true });
      await source
        .getByRole("heading", { name: "Travel guide", exact: true })
        .waitFor({ state: "visible", ...UI });
      // What a tag looks like, and not the tag.
      await waitForText(source, "harbour city");
      expect(await source.innerText()).toContain("Welcome to the harbour city.");
      expect(await source.innerText()).not.toContain("<g");

      await translate(page, projectId, "Travel guide", "Guide de voyage");
      await translated
        .getByRole("heading", { name: "Guide de voyage", exact: true })
        .waitFor({ state: "visible", ...UI });
      // The other two show their source text, each marked.
      await expect.poll(() => untranslated.count(), UI).toBe(2);
      await waitForText(translated, "See you soon.");

      await translated.getByText("See you soon.", { exact: true }).click(UI);
      await showView(page, "grid");
      await editorRow(page, "See you soon.")
        .and(page.locator("[data-focused]"))
        .waitFor({ state: "visible", ...UI });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey document.preview.xml
  it(
    "shows an XML file as headings and paragraphs, with its other tags above their text",
    async () => {
      const { page, projectId, source, translated } = await openPreview(".xml", XML);
      await source
        .getByRole("heading", { name: "Travel guide", exact: true })
        .waitFor({ state: "visible", ...UI });
      for (const text of ["Welcome to the harbour city.", "openingHours", "From 9 am to 6 pm"]) {
        await waitForText(source, text);
      }
      // A paragraph is a paragraph, so its tag says nothing to a reader.
      expect(await source.innerText()).not.toContain("shortdesc");

      await translate(page, projectId, "From 9 am to 6 pm", "De 9 h à 18 h");
      await waitForText(translated, "openingHours");
      await waitForText(translated, "De 9 h à 18 h");
    },
    TEST_TIMEOUT_MS,
  );

  // @journey document.preview.others
  it(
    "shows a CSV file as a table, and subtitles with their times",
    async () => {
      const table = await openPreview(".csv", CSV);
      const cell = (pane: Locator, name: string) => pane.getByRole("cell", { name, exact: true });
      await cell(table.source, "day_pass").waitFor({ state: "visible", ...UI });
      await cell(table.source, "Day pass").waitFor({ state: "visible", ...UI });
      await translate(table.page, table.projectId, "Day pass", "Billet journée");
      await cell(table.translated, "Billet journée").waitFor({ state: "visible", ...UI });
      await cell(table.translated, "day_pass").waitFor({ state: "visible", ...UI });

      const subtitles = await openPreview(".srt", SRT);
      for (const message of [messages.time, messages.subtitle]) {
        await subtitles.source
          .getByRole("columnheader", { name: uiText(message), exact: true })
          .waitFor({ state: "visible", ...UI });
      }
      await waitForText(subtitles.source, "Bring water.");
      await translate(
        subtitles.page,
        subtitles.projectId,
        "Welcome to the harbour.",
        "Bienvenue au port.",
      );
      const first = subtitles.translated.getByRole("row").filter({ hasText: "Bienvenue au port." });
      await first.waitFor({ state: "visible", ...UI });
      expect(await first.innerText()).toMatch(/00:00:01\.000\s+00:00:03\.000/);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey document.preview.others
  it(
    "draws an SVG file again with its translation, and plays both copies of an animation",
    async () => {
      const drawing = await openPreview(".svg", SVG);
      const picture = drawing.translated.locator("img");
      await drawing.source.locator("img").waitFor({ state: "visible", ...UI });
      const copies: string[] = [];
      drawing.page.on("response", async (response) => {
        if (new URL(response.url()).pathname.endsWith("/files/translations/download")) {
          copies.push(await response.text().catch(() => ""));
        }
      });
      await showView(drawing.page, "grid");
      await saveDraft(drawing.page, editorRow(drawing.page, "Day pass"), "Billet journée");
      await showView(drawing.page, "filePreview");
      // A drawing has no text to read on the page, so this reads what the page was given.
      await expect
        .poll(() => copies.some((copy) => copy.includes("Billet journée")), UI)
        .toBe(true);
      await expect
        .poll(() => picture.evaluate((image) => (image as HTMLImageElement).naturalWidth), UI)
        .toBeGreaterThan(0);

      const animation = await openPreview(".json", JSON.stringify(lottieAnimation("Tap to start")));
      // The player draws each letter by itself, and names the whole line for screen readers.
      const line = (pane: Locator, text: string) => pane.locator(`[aria-label="${text}"]`);
      await line(animation.source, "Tap to start").waitFor({ state: "visible", ...UI });
      await translate(animation.page, animation.projectId, "Tap to start", "Touchez pour lancer");
      await line(animation.translated, "Touchez pour lancer").waitFor({ state: "visible", ...UI });
    },
    2 * TEST_TIMEOUT_MS,
  );
});
