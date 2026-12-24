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
import { expect } from "vite-plus/test";
import * as XLSX from "xlsx";

import {
  contentEditorExportDialogMessages,
  contentEditorImportDialogMessages,
  contentEditorOverflowMenuMessages,
} from "@/components/content-editor/shared/content-editor-chrome.messages";

import { translationImportOptionsMessages } from "@/packages/importing-translations/translation-import-options.messages";

import { readPlaywrightDownload, type UploadFile } from "./project-files";
import { uiPattern, uiText } from "./ui-text";

const DOWNLOAD_TIMEOUT_MS = 60_000;
const XLIFF_TYPE = "application/xliff+xml";
/** An inline tag, such as a link's start: a `<ph>` that holds the tag, or an empty `<x/>`. */
const INLINE_TAG = /<ph\b[^>]*>[^<]*<\/ph>|<(?:ph|x)\b[^>]*\/>/g;

async function openOverflowAction(page: Page, label: MessageDescriptor) {
  await page
    .getByRole("button", { name: uiText(contentEditorOverflowMenuMessages.triggerAria) })
    .first()
    .click();
  await page.getByRole("menuitem", { name: uiText(label) }).click();
}

/** Downloads the rows of the open editor, as the queue shows them now. */
export async function exportBilingualFile(
  page: Page,
  format: "CSV" | "DOCX" | "TMX" | "XLIFF" | "XLSX",
  { timeout = DOWNLOAD_TIMEOUT_MS }: { timeout?: number } = {},
) {
  await openOverflowAction(page, contentEditorOverflowMenuMessages.downloadFilteredView);
  const dialog = page.getByRole("dialog", {
    name: uiText(contentEditorExportDialogMessages.title),
  });
  await dialog.waitFor({ state: "visible" });
  // The format buttons show the format's name, which has no message.
  await dialog.getByRole("radio", { name: format, exact: true }).click();
  const download = page.waitForEvent("download", { timeout });
  await dialog
    .getByRole("button", { name: uiText(contentEditorExportDialogMessages.download), exact: true })
    .click();
  const file = await readPlaywrightDownload(await download);
  await dialog.waitFor({ state: "hidden" });
  return file;
}

/** Downloads the rows of the open editor, as the queue shows them now, as XLIFF. */
export async function exportXliff(page: Page) {
  return (await exportBilingualFile(page, "XLIFF")).toString("utf8");
}

/** Changes the inside of the one `<target>` whose text, without its inline tags, is `text`. */
function editTarget(xliff: string, text: string, edit: (inner: string) => string) {
  let found = 0;
  const edited = xliff.replace(
    /(<target\b[^>]*>)([\s\S]*?)(<\/target>)/g,
    (target, open: string, inner: string, close: string) => {
      if (inner.replace(INLINE_TAG, "") !== text) {
        return target;
      }
      found += 1;
      return `${open}${edit(inner)}${close}`;
    },
  );
  expect(found, `targets holding "${text}"`).toBe(1);
  return edited;
}

/** Replaces the text of `<target>` elements; each `from` must be the text of exactly one. */
export function editTargets(xliff: string, edits: Record<string, string>) {
  return Object.entries(edits).reduce(
    (edited, [from, to]) => editTarget(edited, from, () => to),
    xliff,
  );
}

/**
 * Corrects a `<target>` around its inline tags, as a translation tool does. `text` is the target's
 * text without the tags; each `from` must be there once, between two tags.
 */
export function editTargetAroundTags(xliff: string, text: string, edits: Record<string, string>) {
  return editTarget(xliff, text, (inner) => {
    const tags = inner.match(INLINE_TAG) ?? [];
    expect(tags.length, `inline tags of "${text}"`).toBeGreaterThan(0);
    const pieces = inner.split(INLINE_TAG);
    for (const [from, to] of Object.entries(edits)) {
      expect(
        pieces.filter((piece) => piece.includes(from)),
        `text "${from}"`,
      ).toHaveLength(1);
      const index = pieces.findIndex((piece) => piece.includes(from));
      pieces[index] = pieces[index]!.replace(from, () => to);
    }
    return pieces.map((piece, index) => `${piece}${tags[index] ?? ""}`).join("");
  });
}

function escapeXml(text: string) {
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

/** Writes these texts, by string key, into the targets of an XLIFF, and empties the others. */
export function fillXliffTargets(xliff: string, texts: Record<string, string>) {
  const left = new Set(Object.keys(texts));
  const filled = xliff.replace(
    /(<trans-unit id="([^"]*)">[\s\S]*?<target\b[^>]*>)[\s\S]*?(<\/target>)/g,
    (_unit, open: string, key: string, close: string) => {
      left.delete(key);
      return `${open}${escapeXml(texts[key] ?? "")}${close}`;
    },
  );
  expect([...left], "strings missing from the XLIFF").toEqual([]);
  return filled;
}

/** Writes these texts, by string key, into the targets of an XLSX, and empties the others. */
export function fillWorkbookTargets(workbook: Buffer, texts: Record<string, string>) {
  const book = XLSX.read(workbook, { type: "buffer" });
  const sheet = book.Sheets[book.SheetNames[0]!]!;
  const [header, ...rows] = XLSX.utils.sheet_to_json<string[]>(sheet, { header: 1, defval: "" });
  const keyColumn = header!.indexOf("key");
  const targetColumn = header!.indexOf("target_text");
  expect(rows.map((row) => row[keyColumn])).toEqual(expect.arrayContaining(Object.keys(texts)));
  for (const [index, row] of rows.entries()) {
    const cell = XLSX.utils.encode_cell({ r: index + 1, c: targetColumn });
    sheet[cell] = { t: "s", v: texts[row[keyColumn]!] ?? "" };
  }
  return XLSX.write(book, { type: "buffer", bookType: "xlsx" }) as Buffer;
}

type ImportOption = keyof typeof translationImportOptionsMessages;

/** One row of what an import does, such as Approve. People who can't approve only have the last. */
export function importOption(
  scope: Page | Locator,
  row: Extract<ImportOption, "approve" | "approvedText" | "sameAsSource">,
) {
  return scope.getByRole("combobox", { name: uiText(translationImportOptionsMessages[row]) });
}

/** Picks what an import does, in a dialog or beside files that are ready to upload. */
export async function chooseImportOption(
  scope: Page | Locator,
  row: Parameters<typeof importOption>[1],
  choice: ImportOption,
) {
  const trigger = importOption(scope, row);
  await trigger.click();
  const option = trigger
    .page()
    .getByRole("option", { name: uiText(translationImportOptionsMessages[choice]), exact: true });
  await option.click();
  await option.waitFor({ state: "hidden" });
}

/** What the import dialog of the editor says after an import that left something out. */
export function importResult(page: Page, text: RegExp) {
  return page
    .getByRole("dialog", { name: uiText(contentEditorImportDialogMessages.title) })
    .getByText(text);
}

/** Waits until the import dialog says that the file was turned away, or that nothing came in. */
export async function expectNothingImported(page: Page, timeout: number) {
  const { importFailed, noneImported } = contentEditorImportDialogMessages;
  // The notice shows its title without the full stop.
  await importResult(page, new RegExp(uiPattern(importFailed).source.replace(/\\\.$/, "")))
    .or(importResult(page, uiPattern(noneImported)))
    .first()
    .waitFor({ state: "visible", timeout });
}

/**
 * Opens the bilingual import dialog of the open editor, adds this file and starts the import. Rows
 * go to review, and rows equal to their source are left out, unless the options say otherwise.
 */
export async function importBilingualFile(
  page: Page,
  { name, mimeType, content }: UploadFile,
  options: { approveChanged?: boolean; allowEqualToSource?: boolean } = {},
) {
  await openOverflowAction(page, contentEditorOverflowMenuMessages.importBilingualFile);
  const dialog: Locator = page.getByRole("dialog", {
    name: uiText(contentEditorImportDialogMessages.title),
  });
  await dialog.waitFor({ state: "visible" });
  await dialog.locator('input[type="file"]').setInputFiles({
    name,
    mimeType,
    buffer: typeof content === "string" ? Buffer.from(content, "utf8") : content,
  });
  if (options.approveChanged) {
    await chooseImportOption(dialog, "approve", "approveChanged");
  }
  if (options.allowEqualToSource) {
    await chooseImportOption(dialog, "sameAsSource", "importSame");
  }
  await dialog
    .getByRole("button", { name: uiText(contentEditorImportDialogMessages.import), exact: true })
    .click();
}

/** Imports this XLIFF into the open editor, as `importBilingualFile` does. */
export async function importXliff(page: Page, content: string, name = "edited.xliff") {
  await importBilingualFile(page, { name, mimeType: XLIFF_TYPE, content });
}

/** The toast with this text, such as what an import saved. */
export function toast(page: Page, text: RegExp) {
  return page.locator("[data-sonner-toast]").filter({ hasText: text });
}
