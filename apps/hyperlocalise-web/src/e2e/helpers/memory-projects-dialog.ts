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

import { tmProjectsDialogMessages as messages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/translation-memories/[memoryId]/_components/tm-projects-dialog.messages";
import { translationMemoryDetailPageContentMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/translation-memories/[memoryId]/_components/translation-memory-detail-page-content.messages";

import { openDialog } from "../fixtures/browser";
import { uiText } from "./ui-text";

type ProjectRef = { projectName: string };

const UI_TIMEOUT_MS = 30_000;

/** Opens the projects dialog of the memory page that is showing, from the count in its header. */
export function openMemoryProjects(page: Page, memoryName: string, count: number) {
  return openDialog(
    page,
    page.getByTestId("page-translation-memory").getByRole("button", {
      name: uiText(translationMemoryDetailPageContentMessages.projectUsageCount, { count }),
    }),
    uiText(messages.title, { memoryName }),
  );
}

/** A project in the dialog that uses the memory, saved or not. */
export function memoryProjectRow(dialog: Locator, project: ProjectRef) {
  return dialog.getByRole("listitem").filter({
    has: dialog.page().getByRole("link", { name: project.projectName, exact: true }),
  });
}

/** The button that adds a project the memory is not used by yet. */
export function addProjectButton(dialog: Locator, project: ProjectRef) {
  return dialog.getByRole("button", {
    name: uiText(messages.add, { name: project.projectName }),
    exact: true,
  });
}

export async function addMemoryProject(dialog: Locator, project: ProjectRef) {
  await addProjectButton(dialog, project).click({ timeout: UI_TIMEOUT_MS });
  await memoryProjectRow(dialog, project).waitFor({ state: "visible" });
}

export async function removeMemoryProject(dialog: Locator, project: ProjectRef) {
  await dialog
    .getByRole("button", {
      name: uiText(messages.removeLabel, { name: project.projectName }),
      exact: true,
    })
    .click({ timeout: UI_TIMEOUT_MS });
  await memoryProjectRow(dialog, project).waitFor({ state: "detached" });
}

export function saveProjectsButton(dialog: Locator) {
  return dialog.getByRole("button", { name: uiText(messages.save), exact: true });
}

/** Saves the dialog and waits until it closes, which it does only after go-svc saved everything. */
export async function saveMemoryProjects(dialog: Locator) {
  await saveProjectsButton(dialog).click();
  await dialog.waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
}

/** The button that shows the memory's place in a project, such as "Priority 2 of 3". */
export function priorityButton(row: Locator, rank: number, total: number) {
  return row.getByRole("button", { name: uiText(messages.priority, { rank, total }) });
}
