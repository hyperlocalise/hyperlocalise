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

import { createMemoryDialogMessages as messages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/translation-memories/_components/create-memory-dialog.messages";
import { translationMemoriesPageViewMessages as listMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/translation-memories/_components/translation-memories-page-view.messages";

import { organizationPath } from "../constants";
import { dismissUpdateAnnouncer, openDialog, openPage } from "../fixtures/browser";
import { chooseProperty, toggleProperties } from "./property-menu";
import { textField } from "./translation-memory-fixture";
import { uiText } from "./ui-text";

/** Opens the library and presses one of the buttons of its header, which opens a dialog. */
async function openLibraryDialog(page: Page, slug: string, button: string, title: string) {
  await openPage(
    page,
    organizationPath(slug, "/translation-memories"),
    "page-translation-memories",
  );
  await dismissUpdateAnnouncer(page, 1_000);
  return openDialog(
    page,
    page
      .getByTestId("page-translation-memories")
      .getByRole("button", { name: button, exact: true })
      .first(),
    title,
  );
}

/** The dialog that creates an empty memory. */
export function openCreateMemoryDialog(page: Page, slug: string) {
  return openLibraryDialog(page, slug, uiText(listMessages.createMemory), uiText(messages.title));
}

/** The dialog that creates a memory from a file. */
export function openMemoryFromFileDialog(page: Page, slug: string) {
  return openLibraryDialog(
    page,
    slug,
    uiText(listMessages.importMemory),
    uiText(listMessages.importDialogTitle),
  );
}

export function createMemoryNameField(dialog: Locator) {
  return textField(dialog, uiText(messages.nameLabel));
}

export function createMemoryDescriptionField(dialog: Locator) {
  return textField(dialog, uiText(messages.descriptionLabel));
}

/** Chooses the languages of a new memory, by their codes. */
export async function chooseMemoryLocales(
  dialog: Locator,
  { sourceLocale, targetLocales }: { sourceLocale: string; targetLocales: string[] },
) {
  await chooseProperty(dialog, uiText(messages.sourceLocaleLabel), sourceLocale);
  await toggleProperties(dialog, uiText(messages.targetLocalesLabel), targetLocales);
}

/** Chooses the projects that use a new memory, by their names. */
export function chooseMemoryProjects(dialog: Locator, projectNames: string[]) {
  return toggleProperties(dialog, uiText(messages.projectsLabel), projectNames);
}

export function submitCreateMemory(dialog: Locator) {
  return dialog.getByRole("button", { name: uiText(messages.create), exact: true }).click();
}
