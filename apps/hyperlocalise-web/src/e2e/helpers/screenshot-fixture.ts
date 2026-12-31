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
import { asc, eq } from "drizzle-orm";
import type { Locator, Page } from "playwright";
import type { MessageDescriptor } from "react-intl";
import { expect, vi } from "vite-plus/test";

import { screenshotEditorMessages as editMessages } from "@/packages/screenshots/marking-screenshots/screenshot-editor.messages";
import { screenshotsPageMessages as messages } from "@/packages/screenshots/managing-screenshots/screenshots-page.messages";

import { fileProgressTextMessages } from "@/components/ui/file-progress-text.messages";
import { db, schema } from "@/lib/database/client";

import { organizationPath } from "../constants";
import { openDialog, openPage } from "../fixtures/browser";
import { pngWithText } from "./image-file";
import type { NativeProjectFixture } from "./issue-sheet-fixture";
import { uiPattern, uiText } from "./ui-text";

const UI_TIMEOUT_MS = 30_000;
const MAIN = "main";

const { projectVisualContextBindings: bindings, projectVisualContextScreenshots: screenshots } =
  schema;

export type UploadFile = { name: string; mimeType: string; buffer: Buffer };

export function button(
  scope: Page | Locator,
  message: MessageDescriptor,
  values?: Record<string, string | number>,
) {
  return scope.getByRole("button", { name: uiText(message, values), exact: true });
}

/** Left, top, width and height, in percent of the image. */
export type Box = readonly [number, number, number, number];
export type Line = { text: string; at: Box };

/** A screenshot that shows these lines of text, large enough to draw boxes on. */
export function screenshotOf(
  name: string,
  lines: readonly Line[],
  color: readonly [number, number, number] = [32, 96, 128],
): UploadFile {
  const text = lines.map((line) => `${line.text} @ ${line.at.join(",")}`).join("\n");
  return {
    name: `${name}.png`,
    mimeType: "image/png",
    buffer: Buffer.from(pngWithText(text, { width: 800, height: 600, color })),
  };
}

/** The box that matching draws around a line: half a percent of space on each side. */
export function around([left, top, width, height]: Box): Box {
  return [left - 0.5, top - 0.5, width + 1, height + 1];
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

/** A listed image, HTML preview or video, by name. */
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

/** The list that says how each upload went. */
export function uploadQueue(page: Page) {
  return page.getByRole("region", { name: uiText(messages.uploadQueueTitle), exact: true });
}

type UploadOptions = {
  /** Whether to look for the project's strings on each screenshot once it is uploaded. */
  match?: boolean;
};

/** Picks files, by content or by path, in the upload dialog, and returns the list that says how each upload went. */
export async function pickFiles(
  page: Page,
  files: UploadFile[] | string,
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
  return uploadQueue(page);
}

export async function expectUpload(queue: Locator, filename: string, status: MessageDescriptor) {
  await queue
    .getByRole("listitem")
    .filter({ hasText: filename })
    .getByText(uiText(status), { exact: true })
    .waitFor({ timeout: UI_TIMEOUT_MS });
}

/** Waits until the list of uploads says that this file is uploaded, after its size. */
export async function expectUploaded(queue: Locator, filename: string) {
  await queue
    .getByRole("listitem")
    .filter({ hasText: filename })
    .getByText(uiPattern(fileProgressTextMessages.done))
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
  for (const { name } of files) await expectUploaded(queue, name);
  await clearUploads(queue);
}

/** Opens the menu of a listed item, and picks a choice. */
export async function chooseCardAction(page: Page, name: string, action: MessageDescriptor) {
  await button(card(page, name), messages.actionsFor, { name }).click({ timeout: UI_TIMEOUT_MS });
  await page.getByRole("menuitem", { name: uiText(action), exact: true }).click();
}

/** Opens the details of a listed item beside the gallery, unless they are open. */
export async function openDetails(page: Page, name: string) {
  const details = page.getByRole("complementary", { name, exact: true });
  if (!(await details.isVisible())) {
    await button(card(page, name), messages.openViewer, { name }).click({ timeout: UI_TIMEOUT_MS });
  }
  await details.waitFor({ timeout: UI_TIMEOUT_MS });
  return details;
}

/** Waits until the details of a preview or a video show this version, and the strings on it. */
export async function expectDetails(
  page: Page,
  name: string,
  { version, strings }: { version: number; strings: number },
) {
  const details = await openDetails(page, name);
  await details
    .getByText(uiText(messages.panelVersion, { version }))
    .waitFor({ timeout: UI_TIMEOUT_MS });
  await details
    .getByText(uiText(messages.stringCount, { count: strings }), { exact: true })
    .waitFor({ timeout: UI_TIMEOUT_MS });
  return details;
}

export async function openEditMode(page: Page, name: string) {
  await chooseCardAction(page, name, messages.tagStrings);
  const dialog = page.getByRole("dialog", { name });
  await dialog.waitFor({ timeout: UI_TIMEOUT_MS });
  return dialog;
}

/** Goes back from a screenshot to the page. */
export async function closeEditMode(dialog: Locator) {
  await button(dialog, editMessages.backToScreenshots).click();
  await dialog.waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
}

export type Link = {
  key: string;
  screenshot: string;
  branch: string;
  source: "auto" | "manual";
  box: Box | null;
  missing: boolean;
};

/** Every string linked to a screenshot of a project, by key. */
export async function readLinks(projectId: string): Promise<Link[]> {
  const rows = await db
    .select({
      key: schema.projectTranslationKeys.key,
      screenshot: screenshots.name,
      branch: schema.projectTranslationKeys.branchName,
      source: bindings.source,
      left: bindings.markerLeft,
      top: bindings.markerTop,
      width: bindings.markerWidth,
      height: bindings.markerHeight,
      missing: bindings.missingFromImage,
    })
    .from(bindings)
    .innerJoin(screenshots, eq(screenshots.id, bindings.screenshotId))
    .innerJoin(
      schema.projectTranslationKeys,
      eq(schema.projectTranslationKeys.id, bindings.translationKeyId),
    )
    .where(eq(bindings.projectId, projectId))
    .orderBy(asc(schema.projectTranslationKeys.key), asc(screenshots.name));
  return rows.map(({ left, top, width, height, source, screenshot, ...row }) => ({
    ...row,
    screenshot: screenshot ?? "",
    source: source === "auto" ? "auto" : "manual",
    // Text recognition gives fractions, so a tenth of a percent is exact enough.
    box:
      left === null
        ? null
        : ([left, top!, width!, height!].map((value) => Math.round(value * 10) / 10) as [
            number,
            number,
            number,
            number,
          ]),
  }));
}

export function link(
  key: string,
  source: Link["source"],
  box: Box | null,
  { screenshot = "Checkout", branch = MAIN, missing = false }: Partial<Link> = {},
): Link {
  return { key, screenshot, branch, source, box, missing };
}

/** Expects this count of strings with a picture on the open Screenshots page. */
export async function expectCoverage(page: Page, covered: number, total: number) {
  await page
    .getByText(uiText(messages.figureCoveredDetail, { covered, total }), {
      exact: true,
    })
    .waitFor({ timeout: UI_TIMEOUT_MS });
}
