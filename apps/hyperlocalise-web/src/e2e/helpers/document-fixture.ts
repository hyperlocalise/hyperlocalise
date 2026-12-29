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
import { randomUUID } from "node:crypto";

import { and, asc, eq } from "drizzle-orm";
import type { Page } from "playwright";
import { expect, vi } from "vite-plus/test";

import { multilingualMessages } from "@/packages/content-editor/translating-all-languages/all-languages.messages";
import { contentEditorViewMenuMessages } from "../../packages/content-editor/using-toolbar/view-menu.messages";
import { CONTENT_EDITOR_LAYOUT_PRESET_LABELS } from "@/packages/content-editor/arranging-panels/layout-labels";
import { contentEditorLayoutOnboardingMessages } from "@/components/content-editor/workspace/content-editor-layout-onboarding.messages";
import { contentEditorLayoutMessages } from "@/packages/content-editor/arranging-panels/layout.messages";
import type { ContentEditorLayoutPresetId } from "@/packages/content-editor/arranging-panels/starting-layouts";
import { contentEditorViewTitleMessages } from "@/packages/content-editor/arranging-panels/panels.messages";
import { db, schema } from "@/lib/database/client";
import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";
import { ensureDefaultWorkspaceTeamMembership } from "@/lib/teams/default-workspace-team";

import { getE2ePage, loginAsAdmin } from "../fixtures/browser";
import { openContentEditor, SAVED } from "./content-editor-fixture";
import { provisionNativeProjectFixture, type NativeProjectFixture } from "./issue-sheet-fixture";
import { BACKGROUND_WORK, createApiKey, uploadSourceFile } from "./public-api";
import { uiText } from "./ui-text";

const EDITOR_TIMEOUT_MS = 30_000;
const MENU_TIMEOUT_MS = 10_000;

/** A Markdown file with one paragraph for each text. */
export const markdownDocument = (paragraphs: readonly string[]) => `${paragraphs.join("\n\n")}\n`;

/** An HTML page with one `<p>` for each paragraph, which may hold inline markup. */
export const htmlDocument = (paragraphs: readonly string[], language = "en-US") =>
  [
    "<!doctype html>",
    `<html lang="${language}">`,
    "<body>",
    ...paragraphs.map((paragraph) => `<p>${paragraph}</p>`),
    "</body>",
    "</html>",
    "",
  ].join("\n");

/** The file's visible segments, in reading order. */
export function readSegments(projectId: string) {
  return db
    .select({
      id: schema.projectTranslationKeys.id,
      key: schema.projectTranslationKeys.key,
      sourceText: schema.projectTranslationKeys.sourceText,
      position: schema.projectTranslationKeys.position,
    })
    .from(schema.projectTranslationKeys)
    .where(
      and(
        eq(schema.projectTranslationKeys.projectId, projectId),
        eq(schema.projectTranslationKeys.isHidden, false),
      ),
    )
    .orderBy(asc(schema.projectTranslationKeys.position));
}

/**
 * Waits until the file's segments have these source texts, in this order. Files whose strings have
 * keys of their own, such as PO and CSV, keep no order.
 */
export async function waitForSegments(
  projectId: string,
  sourceTexts: readonly string[],
  options = SAVED,
) {
  return vi.waitFor(async () => {
    const segments = await readSegments(projectId);
    const found = segments.map(({ sourceText }) => sourceText);
    if (segments.some(({ position }) => position === null)) {
      expect(found.toSorted()).toEqual(sourceTexts.toSorted());
    } else {
      expect(found).toEqual(sourceTexts);
    }
    return segments;
  }, options);
}

/** Waits until the file has segments, whatever their texts, and returns them. */
export async function waitForAnySegments(projectId: string, options = BACKGROUND_WORK) {
  return vi.waitFor(async () => {
    const segments = await readSegments(projectId);
    expect(segments.length).toBeGreaterThan(0);
    return segments;
  }, options);
}

export type UploadedSegment = Awaited<ReturnType<typeof readSegments>>[number];

export type UploadedDocumentOptions = {
  extension:
    | ".md"
    | ".html"
    | ".docx"
    | ".pptx"
    | ".xlsx"
    | ".pdf"
    // Files of strings. They open on their strings, without the preview.
    | ".csv"
    | ".json"
    | ".srt"
    | ".svg"
    | ".xlf"
    | ".xml";
  content: string | Uint8Array<ArrayBuffer>;
  /** The texts the import must write, in order. Left out, any segments will do. */
  segments?: readonly string[];
  targetLocales?: string[];
  /** The language the editor opens in. The first target language when left out. */
  locale?: string;
  namePrefix?: string;
  /** Runs before the editor opens, to seed translations or answer the page's routes differently. */
  beforeOpen?: (
    page: Page,
    uploaded: { project: NativeProjectFixture; segments: UploadedSegment[] },
  ) => void | Promise<void>;
};

/**
 * Signs in as a new admin, uploads a document to a new project, waits for its import and opens it
 * in the editor. A document opens on its preview, with the grid in the tab beside it, and a file of
 * strings on its strings: `applyLayoutPreset(page, "visual")` adds the preview.
 */
export async function openUploadedDocument(options: UploadedDocumentOptions) {
  const page = getE2ePage();
  await page.context().clearCookies();
  const identity = await loginAsAdmin(page);
  const targetLocales = options.targetLocales ?? ["fr-FR"];
  const project = await provisionNativeProjectFixture(
    identity,
    options.namePrefix ?? "Document views E2E",
    { targetLocales },
  );
  await ensureDefaultWorkspaceTeamMembership({
    organizationId: project.organizationId,
    userId: project.userId,
  });
  const { secret } = await createApiKey(page, identity);
  const sourcePath = `guide-${randomUUID().slice(0, 8)}${options.extension}`;
  const upload = (content: string | Uint8Array<ArrayBuffer>) =>
    uploadSourceFile(secret, project.projectId, sourcePath, content, sourcePath);

  await upload(options.content);
  const segments = options.segments
    ? await waitForSegments(project.projectId, options.segments, BACKGROUND_WORK)
    : await waitForAnySegments(project.projectId);
  const locale = options.locale ?? targetLocales[0]!;
  await options.beforeOpen?.(page, { project, segments });
  await openContentEditor(page, project, sourcePath, undefined, locale);
  return {
    page,
    identity,
    secret,
    project,
    projectId: project.projectId,
    sourcePath,
    segments,
    upload,
    locale,
  };
}

/** A tab of the editor's panels, by the title of its view. */
export function viewTab(page: Page, title: keyof typeof contentEditorViewTitleMessages) {
  return page.getByRole("tab", {
    name: uiText(contentEditorViewTitleMessages[title]),
    exact: true,
  });
}

/** Brings a view's tab to the front. */
export async function showView(page: Page, title: keyof typeof contentEditorViewTitleMessages) {
  const tab = viewTab(page, title);
  if (title === "grid") {
    // Office files open in the grid alone, with no view tabs: their rows show at once.
    await tab
      .or(page.locator("[data-segment-row]"))
      .first()
      .waitFor({ state: "visible", timeout: EDITOR_TIMEOUT_MS });
    if ((await tab.count()) === 0) {
      return;
    }
  }
  await tab.click({ timeout: EDITOR_TIMEOUT_MS });
}

function displayMenu(page: Page) {
  return page.locator('[data-slot="popover-content"]').filter({
    has: page.getByRole("switch", { name: uiText(contentEditorLayoutMessages.lockLayout) }),
  });
}

/** Picks a starting layout from the editor's display menu, then closes the menu. */
export async function applyLayoutPreset(page: Page, preset: ContentEditorLayoutPresetId) {
  // Switching tabs a few times offers to show them side by side, over the menu's lower items.
  const notNow = page.locator("[data-sonner-toast]").getByRole("button", {
    name: uiText(contentEditorLayoutOnboardingMessages.nudgeDecline),
    exact: true,
  });
  if (await notNow.isVisible()) {
    await notNow.click();
  }
  const trigger = page.getByRole("button", {
    name: uiText(contentEditorViewMenuMessages.triggerAria),
  });
  await trigger.click({ timeout: EDITOR_TIMEOUT_MS });
  await displayMenu(page)
    .getByRole("radio", {
      name: uiText(CONTENT_EDITOR_LAYOUT_PRESET_LABELS[preset].name),
      exact: true,
    })
    .click({ timeout: MENU_TIMEOUT_MS });
  await page.keyboard.press("Escape");
  await displayMenu(page).waitFor({ state: "hidden", timeout: MENU_TIMEOUT_MS });
}

/** A language's name as the app writes it, such as "French (France)". */
export function languageName(locale: string) {
  return formatLocaleDisplayName({ formatMessage: (message) => uiText(message) }, locale);
}

/** The name of a cell of the All languages table, and of the box it opens. */
export function multilingualLabel(key: string, locale: string) {
  return uiText(multilingualMessages.open, { key, language: languageName(locale) });
}

/** A closed cell of the All languages table, whose name ends with its translation. */
export function multilingualCell(page: Page, key: string, locale: string) {
  return page.getByRole("button", { name: multilingualLabel(key, locale) });
}
