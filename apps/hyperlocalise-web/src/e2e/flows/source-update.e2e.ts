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
import { and, eq } from "drizzle-orm";
import type { Locator } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { contentEditorSourceChangedMessages } from "../../packages/strings/describing-strings/source-changed-badge.messages";
import { contentEditorSegmentStatusMessages } from "../../packages/strings/describing-strings/string-status.messages";
import { db, schema } from "@/lib/database/client";

import { getE2ePage, loginAsAdmin, useE2eBrowser } from "../fixtures/browser";
import { editorRow, openContentEditor, seedTranslations } from "../helpers/content-editor-fixture";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import {
  downloadApprovedTranslations,
  openFilesPage,
  uploadFileInBrowser,
} from "../helpers/project-files";
import { BACKGROUND_WORK } from "../helpers/public-api";
import { uiText } from "../helpers/ui-text";

/** Three uploads, and each import waits for background work. */
const TEST_TIMEOUT_MS = 420_000;
const TARGET_LOCALE = "fr-FR";
const SOURCE_FILE_NAME = "cart.json";

const FIRST_VERSION = {
  title: "Your cart",
  open: "Open the cart",
  help: "Need a hand?",
};
/** Changes `open` and leaves `help` out. */
const SECOND_VERSION = {
  title: "Your cart",
  open: "View the cart",
};
const FRENCH = {
  title: "Votre panier",
  open: "Ouvrir le panier",
  help: "Besoin d'aide ?",
};

const sourceFile = (strings: Record<string, string>) => ({
  name: SOURCE_FILE_NAME,
  mimeType: "application/json",
  content: `${JSON.stringify(strings, null, 2)}\n`,
});

/** Every string in a project with its French translation, by key, hidden strings included. */
async function readStrings(projectId: string) {
  const rows = await db
    .select({
      id: schema.projectTranslationKeys.id,
      key: schema.projectTranslationKeys.key,
      sourceText: schema.projectTranslationKeys.sourceText,
      isHidden: schema.projectTranslationKeys.isHidden,
      text: schema.projectTranslations.text,
      status: schema.projectTranslations.status,
    })
    .from(schema.projectTranslationKeys)
    .leftJoin(
      schema.projectTranslations,
      and(
        eq(schema.projectTranslations.translationKeyId, schema.projectTranslationKeys.id),
        eq(schema.projectTranslations.targetLocale, TARGET_LOCALE),
      ),
    )
    .where(eq(schema.projectTranslationKeys.projectId, projectId));
  return Object.fromEntries(rows.map(({ key, ...string }) => [key, string]));
}

/**
 * Waits for a row's status dot to have this status and its tooltip to say exactly this. New
 * accounts have Compact rows, which show only the dot and put the rest in its tooltip.
 */
async function expectStatusTooltip(row: Locator, status: string, tooltip: string) {
  await row
    .getByRole("img", {
      name: uiText(contentEditorSegmentStatusMessages.statusDotAria, { status }),
      exact: true,
    })
    .hover({ timeout: 30_000 });
  // The whole tooltip, so an extra "Source changed" does not match a shorter one.
  await row
    .page()
    .locator('[data-slot="tooltip-content"]')
    .and(row.page().getByText(tooltip, { exact: true }))
    .waitFor({ state: "visible", timeout: 30_000 });
}

describe("uploading a changed source file", () => {
  useE2eBrowser();

  // @journey files.version.strings
  it(
    "hides a removed string, sends a changed one back to review, and brings a restored one back",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const identity = await loginAsAdmin(page);
      const project = await provisionNativeProjectFixture(identity, "Source update E2E");
      const { projectId } = project;

      await uploadFileInBrowser(page, project, sourceFile(FIRST_VERSION));
      await vi.waitFor(async () => {
        const strings = await readStrings(projectId);
        expect(Object.keys(strings).sort()).toEqual(Object.keys(FIRST_VERSION).sort());
      }, BACKGROUND_WORK);
      await seedTranslations(project, TARGET_LOCALE, {
        title: { text: FRENCH.title, status: "approved" },
        open: { text: FRENCH.open, status: "approved" },
        help: { text: FRENCH.help, status: "approved" },
      });
      const before = await readStrings(projectId);

      await uploadFileInBrowser(page, project, sourceFile(SECOND_VERSION));
      // The ids are part of the comparison, so these are the same strings and not new ones.
      await vi.waitFor(async () => {
        expect(await readStrings(projectId)).toEqual({
          title: before.title,
          open: { ...before.open, sourceText: SECOND_VERSION.open, status: "needs_review" },
          help: { ...before.help, isHidden: true },
        });
      }, BACKGROUND_WORK);

      await openContentEditor(page, project, SOURCE_FILE_NAME);
      const needsReview = uiText(contentEditorSegmentStatusMessages.needsReview);
      const approved = uiText(contentEditorSegmentStatusMessages.reviewed);
      // The old translation stays next to the new source, for a reviewer to update.
      await expectStatusTooltip(
        editorRow(page, SECOND_VERSION.open).filter({ hasText: FRENCH.open }),
        needsReview,
        `${needsReview} · ${uiText(contentEditorSourceChangedMessages.badge)}`,
      );
      await expectStatusTooltip(
        editorRow(page, FIRST_VERSION.title).filter({ hasText: FRENCH.title }),
        approved,
        approved,
      );
      expect(await editorRow(page, FIRST_VERSION.help).count()).toBe(0);
      expect(await page.locator("[data-segment-row]").count()).toBe(2);

      await openFilesPage(page, project, SOURCE_FILE_NAME);
      const changed = await downloadApprovedTranslations(page, SOURCE_FILE_NAME, TARGET_LOCALE);
      // The changed string is no longer approved, so the file has its source text.
      expect(JSON.parse(changed.content.toString("utf8"))).toEqual({
        title: FRENCH.title,
        open: SECOND_VERSION.open,
      });

      // The same bytes as the first upload, which must not be skipped as already imported.
      await uploadFileInBrowser(page, project, sourceFile(FIRST_VERSION));
      await vi.waitFor(async () => {
        expect(await readStrings(projectId)).toEqual({
          title: before.title,
          // The source changed again, so nobody has approved this translation for it yet.
          open: { ...before.open, status: "needs_review" },
          help: before.help,
        });
      }, BACKGROUND_WORK);

      await openContentEditor(page, project, SOURCE_FILE_NAME);
      await editorRow(page, FIRST_VERSION.help)
        .filter({ hasText: FRENCH.help })
        .waitFor({ state: "visible", timeout: 30_000 });

      await openFilesPage(page, project, SOURCE_FILE_NAME);
      const restored = await downloadApprovedTranslations(page, SOURCE_FILE_NAME, TARGET_LOCALE);
      expect(JSON.parse(restored.content.toString("utf8"))).toEqual({
        title: FRENCH.title,
        open: FIRST_VERSION.open,
        help: FRENCH.help,
      });
    },
    TEST_TIMEOUT_MS,
  );
});
