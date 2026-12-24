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
import type { Page } from "playwright";
import { expect } from "vite-plus/test";

import { glossaryImportMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/glossaries/[glossaryId]/_components/glossary-import.messages";

import { openPage } from "../fixtures/browser";
import {
  escapeRegExp,
  glossaryPath,
  importConceptsButton,
  openImportPage,
  previewImportButton,
  UI_WAIT,
  waitForInterchangeRun,
} from "./glossary-interchange-fixture";
import { waitForPathId } from "./library-fixture";
import { uiText } from "./ui-text";

/** Waits for the import the browser moves on to, and returns its run once it completed. */
async function waitForOpenImport(page: Page, previewId?: string) {
  const notPreview = previewId ? `(?!${escapeRegExp(previewId)}$)` : "";
  const run = await waitForInterchangeRun(
    await waitForPathId(page, new RegExp(`/glossaries/[^/]+/imports/(?!new$)${notPreview}[^/]+$`)),
  );
  expect(run).toMatchObject({ status: "completed" });
  return run;
}

/** Copies a glossary of the connected TMS into this one from its import page. */
export async function importTmsGlossary(
  page: Page,
  organizationSlug: string,
  glossaryId: string,
  /** The glossary's name in the TMS. */
  name: string,
) {
  await openPage(page, glossaryPath(organizationSlug, glossaryId), "page-glossary");
  const importPage = await openImportPage(page);
  const connectedTms = new RegExp(`^${escapeRegExp(uiText(glossaryImportMessages.sourceTms))}`);
  await importPage.getByRole("radio", { name: connectedTms }).check(UI_WAIT);
  await importPage.getByRole("radio", { name, exact: true }).check(UI_WAIT);
  await previewImportButton(importPage).click(UI_WAIT);
  const preview = await waitForOpenImport(page);
  await importConceptsButton(page).click(UI_WAIT);
  const run = await waitForOpenImport(page, preview.id);
  return { preview, run };
}
