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

import {
  contentEditorExportDialogMessages,
  contentEditorImportDialogMessages,
  contentEditorOverflowMenuMessages,
} from "@/components/content-editor/shared/content-editor-chrome.messages";

import { readPlaywrightDownload } from "./project-files";
import { uiText } from "./ui-text";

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

/** Downloads the rows of the open editor, as the queue shows them now, as XLIFF. */
export async function exportXliff(page: Page) {
  await openOverflowAction(page, contentEditorOverflowMenuMessages.downloadFilteredView);
  const dialog = page.getByRole("dialog", {
    name: uiText(contentEditorExportDialogMessages.title),
  });
  await dialog.waitFor({ state: "visible" });
  // The format buttons show the format's name, which has no message.
  await dialog.getByRole("radio", { name: "XLIFF", exact: true }).click();
  const download = page.waitForEvent("download", { timeout: DOWNLOAD_TIMEOUT_MS });
  await dialog
    .getByRole("button", { name: uiText(contentEditorExportDialogMessages.download), exact: true })
    .click();
  const file = (await readPlaywrightDownload(await download)).toString("utf8");
  await dialog.waitFor({ state: "hidden" });
  return file;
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

/** Opens the bilingual import dialog of the open editor, adds this XLIFF and starts the import. */
export async function importXliff(page: Page, content: string, name = "edited.xliff") {
  await openOverflowAction(page, contentEditorOverflowMenuMessages.importBilingualFile);
  const dialog: Locator = page.getByRole("dialog", {
    name: uiText(contentEditorImportDialogMessages.title),
  });
  await dialog.waitFor({ state: "visible" });
  await dialog
    .locator('input[type="file"]')
    .setInputFiles({ name, mimeType: XLIFF_TYPE, buffer: Buffer.from(content, "utf8") });
  await dialog
    .getByRole("button", { name: uiText(contentEditorImportDialogMessages.import), exact: true })
    .click();
}

/** The toast with this text, such as what an import saved. */
export function toast(page: Page, text: RegExp) {
  return page.locator("[data-sonner-toast]").filter({ hasText: text });
}
