"use client";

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
 * With the workspace-harmonia-reads flag on, every view of the editor shows what someone else
 * changes while it is open: translations, statuses, comments and locks (HL-1107). The string that
 * changes is the open one, which each view draws in its own way.
 *
 * Each view leaves a picture in test-results/e2e/content-editor-live/views. go-svc must run with
 * HARMONIA_GATEWAY_ENABLED=true.
 */
import { and, eq } from "drizzle-orm";
import type { Locator, Page } from "playwright";
import type { MessageDescriptor } from "react-intl";
import { describe, expect, it, vi } from "vite-plus/test";

import { multilingualMessages } from "@/components/content-editor/multilingual/content-editor-multilingual.messages";
import {
  contentEditorLockedStringMessages,
  contentEditorSegmentStatusMessages,
  contentEditorWorkspaceMessages,
} from "@/components/content-editor/shared/content-editor.messages";
import { db, schema } from "@/lib/database/client";
import { WORKSPACE_HARMONIA_READS_FLAG } from "@/lib/flags/workos-flag-entities";
import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";
import { ooxmlFixture } from "@/lib/translation/ooxml/ooxml.fixture";

import { getE2ePage, loginAsAdmin, useE2eBrowser } from "../fixtures/browser";
import {
  editorRow,
  isSaveUrl,
  lockString,
  openContentEditor,
  provisionEditorFixture,
  readTranslations,
} from "../helpers/content-editor-fixture";
import { applyLayoutPreset, htmlDocument, openUploadedDocument } from "../helpers/document-fixture";
import { openPanel } from "../helpers/editor-actions";
import type { NativeProjectFixture } from "../helpers/issue-sheet-fixture";
import { uiText } from "../helpers/ui-text";
import { enableWorkspaceFlag } from "../helpers/workspace-flags";

const TEST_TIMEOUT_MS = 300_000;
/** A change reaches the editor in about a second. More means it came some other way. */
const LIVE = { timeout: 10_000, interval: 200 };
/** The preview is written again and loaded after the change arrives. */
const PREVIEW = { timeout: 30_000 };
const UI = { timeout: 30_000 };
const PICTURES = "test-results/e2e/content-editor-live/views";
const FRENCH = "fr-FR";
const GERMAN = "de-DE";
const WIDE = { width: 1440, height: 900 };
/** One column, with the Edit, Queue and AI tabs. */
const NARROW = { width: 950, height: 960 };

const TITLE = "Your basket";
const OPEN = "Open the basket";
const TITLE_KEY = "cart.title";
const OPEN_KEY = "cart.open";
const PLURALS = `<?xml version="1.0" encoding="utf-8"?>
<resources>
  <plurals name="songs">
    <item quantity="one">%d song</item>
    <item quantity="other">%d songs</item>
  </plurals>
</resources>
`;

/** What each view must show, given the text that was written. */
type Checks = Partial<
  Record<
    "text" | "status" | "otherString" | "otherLanguage" | "comment" | "lock",
    (page: Page, text: string) => Promise<unknown>
  >
>;
type View = {
  name: string;
  size: typeof WIDE;
  file?: "html" | "pptx" | "plurals";
  open?: (page: Page) => Promise<unknown>;
  checks: Checks;
};

const shows = (locator: Locator, options: { timeout: number } = { timeout: LIVE.timeout }) =>
  locator.first().waitFor({ state: "visible", ...options });

/** A field, whether a text area or the target editor's box, that holds this text. */
const fieldHolds = (page: Page, text: string) =>
  vi.waitFor(async () => {
    const texts = await page
      .getByRole("textbox")
      .evaluateAll((fields) =>
        fields.map((field) =>
          field instanceof HTMLTextAreaElement ? field.value : (field.textContent ?? ""),
        ),
      );
    expect(texts.some((value) => value.includes(text))).toBe(true);
  }, LIVE);

/** A grid row's dot names its status, or its lock, when the pointer is over it. */
const rowDotNames = (page: Page, message: MessageDescriptor) =>
  vi.waitFor(async () => {
    await page.mouse.move(0, 0);
    await editorRow(page, TITLE).getByRole("img").first().hover({ timeout: 2_000 });
    await shows(
      page.locator('[data-slot="tooltip-content"]').filter({ hasText: uiText(message) }),
      { timeout: 2_000 },
    );
  }, LIVE);

const cellLabel = (key: string, locale: string) =>
  uiText(multilingualMessages.open, {
    key,
    language: formatLocaleDisplayName({ formatMessage: (message) => uiText(message) }, locale),
  });
/** A closed cell of the All languages table. */
const cell = (page: Page, key: string, locale: string) =>
  page.getByRole("button", { name: cellLabel(key, locale), exact: true });

const openTab = (page: Page, message: MessageDescriptor) =>
  page.getByRole("tab", { name: uiText(message), exact: true }).click(UI);

const comment = (page: Page, text: string) =>
  shows(page.getByRole("listitem").filter({ hasText: text }));
const { locked, lockedBanner } = contentEditorLockedStringMessages;
const approved = contentEditorSegmentStatusMessages.reviewed;

const grid: Checks = {
  text: (page, text) => shows(editorRow(page, TITLE).filter({ hasText: text })),
  status: (page) => rowDotNames(page, approved),
  otherString: (page, text) => shows(editorRow(page, OPEN).filter({ hasText: text })),
  comment,
  lock: (page) => rowDotNames(page, locked),
};
const oneString: Checks = {
  text: fieldHolds,
  status: (page) => shows(page.getByText(uiText(approved), { exact: true })),
  comment,
  lock: (page) => shows(page.getByText(uiText(lockedBanner))),
};
const preview = (page: Page, text: string) =>
  shows(page.frameLocator("iframe").last().getByText(text), PREVIEW);

const VIEWS: View[] = [
  {
    name: "Panels on the sides",
    size: WIDE,
    open: (page) => openPanel(page, "comments"),
    checks: grid,
  },
  {
    name: "Grid and context",
    size: WIDE,
    open: async (page) => {
      await applyLayoutPreset(page, "grid-context");
      await openPanel(page, "comments");
    },
    checks: grid,
  },
  {
    name: "Review",
    size: WIDE,
    open: (page) => applyLayoutPreset(page, "review"),
    checks: grid,
  },
  {
    name: "All languages",
    size: WIDE,
    open: async (page) => {
      await applyLayoutPreset(page, "all-languages");
      await openPanel(page, "comments");
    },
    checks: {
      text: (page, text) => shows(cell(page, TITLE_KEY, FRENCH).filter({ hasText: text })),
      status: (page) =>
        shows(cell(page, TITLE_KEY, FRENCH).and(page.locator('[data-status="approved"]'))),
      otherString: (page, text) => shows(cell(page, OPEN_KEY, FRENCH).filter({ hasText: text })),
      otherLanguage: (page, text) => shows(cell(page, TITLE_KEY, GERMAN).filter({ hasText: text })),
      comment,
    },
  },
  {
    name: "Visual",
    size: WIDE,
    file: "html",
    checks: { ...oneString, otherString: preview },
  },
  { name: "Narrow, Edit tab", size: NARROW, checks: oneString },
  {
    name: "Narrow, Queue tab",
    size: NARROW,
    open: (page) => openTab(page, contentEditorWorkspaceMessages.tabQueue),
    checks: { lock: (page) => shows(page.getByText(uiText(locked), { exact: true })) },
  },
  {
    name: "Narrow, file preview",
    size: NARROW,
    file: "html",
    checks: { otherString: preview },
  },
  {
    name: "PowerPoint fields",
    size: WIDE,
    file: "pptx",
    open: (page) => applyLayoutPreset(page, "visual"),
    checks: { text: fieldHolds, otherString: fieldHolds },
  },
  {
    name: "Plural forms in the grid",
    size: WIDE,
    file: "plurals",
    checks: { text: fieldHolds, otherString: fieldHolds },
  },
  {
    name: "Plural forms in the Edit tab",
    size: NARROW,
    file: "plurals",
    checks: { text: fieldHolds, otherString: fieldHolds },
  },
];

const FILES = {
  html: async () => ({
    extension: ".html" as const,
    content: htmlDocument([TITLE, OPEN]),
    segments: [TITLE, OPEN],
  }),
  pptx: async () => ({ extension: ".pptx" as const, content: await ooxmlFixture("pptx-basic") }),
  plurals: async () => ({ extension: ".xml" as const, content: PLURALS }),
};

/** Opens a file whose first string is the open one. Nothing in it is translated. */
async function openFile(kind?: View["file"]) {
  const page = getE2ePage();
  // The tour an editor's first visit shows needs a wide window.
  await page.setViewportSize(WIDE);
  if (kind) {
    const { project, segments } = await openUploadedDocument({
      ...(await FILES[kind]()),
      beforeOpen: (_, identity) => enableWorkspaceFlag(identity, WORKSPACE_HARMONIA_READS_FLAG),
    });
    return { page, project, title: segments[0]!.id, other: segments[1]!.id };
  }
  const owner = await loginAsAdmin(page);
  const { project, file } = await provisionEditorFixture(
    owner,
    [
      { key: TITLE_KEY, sourceText: TITLE },
      { key: OPEN_KEY, sourceText: OPEN },
    ],
    { targetLocales: [FRENCH, GERMAN] },
  );
  await enableWorkspaceFlag(owner, WORKSPACE_HARMONIA_READS_FLAG);
  await openContentEditor(page, project, file.sourcePath);
  return { page, project, title: file.keyIds[TITLE_KEY]!, other: file.keyIds[OPEN_KEY]! };
}

/** Writes an approved translation, as another person's save, a job or the public API would. */
const translate = (
  { organizationId, projectId }: NativeProjectFixture,
  translationKeyId: string,
  targetLocale: string,
  text: string,
) =>
  db.insert(schema.projectTranslations).values({
    organizationId,
    projectId,
    translationKeyId,
    targetLocale,
    text,
    status: "approved",
  });

/** The first translations are read over REST as the view opens. What follows is the feed's. */
const VIEW_SETTLES_MS = 5_000;

describe("someone else's change in each view of the editor", () => {
  useE2eBrowser();

  it.each(VIEWS)(
    "$name",
    async ({ name, size, file, open, checks }) => {
      const { page, project, title, other } = await openFile(file);
      await page.setViewportSize(size);
      await open?.(page);
      await page.waitForTimeout(VIEW_SETTLES_MS);

      // Every check runs, so one failure does not hide what else a view leaves out.
      const missing: string[] = [];
      const see = async (check: keyof Checks, text = "") => {
        await checks[check]?.(page, text).catch((error: unknown) =>
          missing.push(`${check}: ${String(error).split("\n")[0]}`),
        );
      };
      await translate(project, title, FRENCH, "Votre panier");
      await see("text", "Votre panier");
      await see("status");
      await translate(project, other, FRENCH, "Ouvrir le panier");
      await see("otherString", "Ouvrir le panier");
      if (checks.otherLanguage) {
        await translate(project, title, GERMAN, "Ihr Warenkorb");
        await see("otherLanguage", "Ihr Warenkorb");
      }
      await db.insert(schema.projectTranslationComments).values({
        organizationId: project.organizationId,
        projectId: project.projectId,
        translationKeyId: title,
        targetLocale: FRENCH,
        type: "comment",
        text: "Is this the page title?",
        authorUserId: project.userId,
      });
      await see("comment", "Is this the page title?");
      await lockString(project, title);
      await see("lock");
      await page.screenshot({
        path: `${PICTURES}/${name.toLowerCase().replaceAll(/[^a-z]+/g, "-")}.png`,
      });
      expect(missing).toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );

  it.each([FRENCH, GERMAN])(
    "keeps text typed in All languages, and does not save it over a newer translation (%s)",
    async (locale) => {
      const { page, project, title } = await openFile();
      await translate(project, title, locale, "Un");
      await applyLayoutPreset(page, "all-languages");
      await shows(cell(page, TITLE_KEY, locale).filter({ hasText: "Un" }), UI);
      await page.waitForTimeout(VIEW_SETTLES_MS);

      await cell(page, TITLE_KEY, locale).click(UI);
      const box = page.getByRole("textbox", { name: cellLabel(TITLE_KEY, locale), exact: true });
      await box.click(UI);
      await page.keyboard.press("ControlOrMeta+a");
      await page.keyboard.type("My text");
      await db
        .update(schema.projectTranslations)
        .set({ text: "Their text", version: 2 })
        .where(
          and(
            eq(schema.projectTranslations.translationKeyId, title),
            eq(schema.projectTranslations.targetLocale, locale),
          ),
        );
      await page.waitForTimeout(3_000);
      expect(await box.textContent()).toContain("My text");

      const [refused] = await Promise.all([
        page.waitForResponse((response) => isSaveUrl(new URL(response.url())), UI),
        page.keyboard.press("Enter"),
      ]);
      expect(refused.status()).toBe(409);
      expect((await readTranslations(project.projectId, locale))[TITLE_KEY]?.text).toBe(
        "Their text",
      );
    },
    TEST_TIMEOUT_MS,
  );
});
