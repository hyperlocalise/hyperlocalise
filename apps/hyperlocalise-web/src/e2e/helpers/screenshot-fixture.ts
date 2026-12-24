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
 *
 * The Screenshots page: uploading screenshots, and opening one to link its strings.
 */
import type { Locator, Page } from "playwright";
import type { MessageDescriptor } from "react-intl";
import { expect, vi } from "vite-plus/test";

import { projectScreenshotEditModeMessages as editMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/screenshots/_components/project-screenshot-edit-mode.messages";
import { projectScreenshotsPageContentMessages as messages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/screenshots/_components/project-screenshots-page-content.messages";

import { organizationPath } from "../constants";
import { openDialog, openPage } from "../fixtures/browser";
import type { NativeProjectFixture } from "./issue-sheet-fixture";
import { uiText } from "./ui-text";

const UI_TIMEOUT_MS = 30_000;

export type UploadFile = { name: string; mimeType: string; buffer: Buffer };

export function button(
  scope: Page | Locator,
  message: MessageDescriptor,
  values?: Record<string, string | number>,
) {
  return scope.getByRole("button", { name: uiText(message, values), exact: true });
}

/** Opens the Screenshots page on `main`, or on the version branch named here. */
export async function openScreenshotsPage(
  page: Page,
  project: NativeProjectFixture,
  branch?: string,
) {
  const query = branch ? `?${new URLSearchParams({ branch })}` : "";
  await openPage(
    page,
    organizationPath(
      project.organizationSlug,
      `/projects/${project.projectId}/screenshots${query}`,
    ),
    "page-project-screenshots",
  );
}

function cards(page: Page) {
  return page.getByTestId("project-screenshot");
}

/** A listed screenshot, by name. */
export function card(page: Page, name: string) {
  return cards(page).filter({ has: page.getByText(name, { exact: true }) });
}

/** Waits until the page lists exactly these screenshots, in this order unless told otherwise. */
export async function expectListed(page: Page, names: string[], { anyOrder = false } = {}) {
  const sorted = (labels: string[]) => (anyOrder ? labels.toSorted() : labels);
  // Each card's checkbox names its screenshot.
  const expected = names.map((name) => uiText(messages.selectScreenshot, { name }));
  await vi.waitFor(
    async () => {
      const listed = await cards(page)
        .getByRole("checkbox")
        .evaluateAll((boxes) => boxes.map((box) => box.getAttribute("aria-label") ?? ""));
      expect(sorted(listed)).toEqual(sorted(expected));
    },
    { timeout: UI_TIMEOUT_MS, interval: 250 },
  );
}

type UploadOptions = {
  /** Whether to look for the project's strings on each screenshot once it is uploaded. */
  match?: boolean;
};

/** Picks files in the upload dialog, and returns the list that says how each upload went. */
export async function pickFiles(
  page: Page,
  files: UploadFile[],
  { match = false }: UploadOptions = {},
) {
  const dialog = await openDialog(
    page,
    button(page, messages.uploadButton),
    uiText(messages.uploadButton),
  );
  if (match) {
    await dialog.getByRole("checkbox", { name: uiText(messages.matchAfterUpload) }).check();
  }
  await dialog.locator('input[type="file"]').setInputFiles(files);
  await dialog.waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
  return page.getByRole("region", { name: uiText(messages.uploadQueueTitle), exact: true });
}

export async function expectUpload(queue: Locator, filename: string, status: MessageDescriptor) {
  await queue
    .getByRole("listitem")
    .filter({ hasText: filename })
    .getByText(uiText(status), { exact: true })
    .waitFor({ timeout: UI_TIMEOUT_MS });
}

/** Closes the list of uploads, which covers a corner of the page. */
export async function clearUploads(queue: Locator) {
  await button(queue, messages.clearUploads).click({ timeout: UI_TIMEOUT_MS });
  await queue.waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
}

/** Uploads files on the open Screenshots page, to the branch it shows. */
export async function uploadScreenshots(page: Page, files: UploadFile[], options?: UploadOptions) {
  const queue = await pickFiles(page, files, options);
  for (const { name } of files) await expectUpload(queue, name, messages.uploadDone);
  await clearUploads(queue);
}

export async function openEditMode(page: Page, name: string) {
  return openDialog(page, button(card(page, name), messages.openEditMode, { name }), name);
}

/** Goes back from a screenshot to the page. */
export async function closeEditMode(dialog: Locator) {
  await button(dialog, editMessages.backToScreenshots).click();
  await dialog.waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
}
