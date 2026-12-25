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
import { asc, eq } from "drizzle-orm";
import type { Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { projectOverviewSourceReviewMessages as overviewMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/_components/project-overview-source-review.messages";
import { projectContentEditorBehaviorMessages as behaviorMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/settings/_components/project-content-editor-behavior-settings.messages";
import { contentEditorSourceReviewMessages as reviewMessages } from "../../packages/strings/describing-strings/source-review.messages";
import { db, schema } from "@/lib/database/client";

import { organizationPath } from "../constants";
import {
  getE2ePage,
  loginAsAdmin,
  openPage,
  useE2eBrowser,
  waitForSettledPage,
} from "../fixtures/browser";
import {
  editorRow,
  openContentEditor,
  openRow,
  rowTextBox,
  saveDraft,
  SAVED,
} from "../helpers/content-editor-fixture";
import { chooseBulkAction, editSourceText, tickAllLoaded } from "../helpers/editor-actions";
import {
  provisionNativeProjectFixture,
  type NativeProjectFixture,
} from "../helpers/issue-sheet-fixture";
import { uploadFileInBrowser } from "../helpers/project-files";
import { BACKGROUND_WORK } from "../helpers/public-api";
import { uiText } from "../helpers/ui-text";

/** Uploads wait for background work. */
const TEST_TIMEOUT_MS = 300_000;
const UI_TIMEOUT_MS = 30_000;
const CART = "cart.json";
const STRINGS = { title: "Your cart", open: "Open teh cart", pay: "Pay now", help: "Get help" };
const FIXED = "Open the cart";

/** The project's strings: their source text, and whether it is approved. */
async function readSource(projectId: string) {
  const { projectTranslationKeys: keys } = schema;
  const rows = await db
    .select({ key: keys.key, text: keys.sourceText, approvedAt: keys.sourceApprovedAt })
    .from(keys)
    .where(eq(keys.projectId, projectId))
    .orderBy(asc(keys.key));
  return Object.fromEntries(
    rows.map(({ key, text, approvedAt }) => [key, { text, approved: approvedAt !== null }]),
  );
}

async function upload(page: Page, project: NativeProjectFixture, strings: typeof STRINGS) {
  await uploadFileInBrowser(page, project, {
    name: CART,
    mimeType: "application/json",
    content: `${JSON.stringify(strings, null, 2)}\n`,
  });
  await vi.waitFor(async () => {
    const source = await readSource(project.projectId);
    expect(
      Object.fromEntries(Object.entries(source).map(([key, { text }]) => [key, text])),
    ).toEqual(strings);
  }, BACKGROUND_WORK);
}

async function turnOn(page: Page, project: NativeProjectFixture) {
  await openPage(
    page,
    organizationPath(
      project.organizationSlug,
      `/projects/${project.projectId}/settings?section=content-editor`,
    ),
    "page-project-settings",
  );
  await waitForSettledPage(page);
  for (const label of [
    behaviorMessages.sourceTextEditableLabel,
    behaviorMessages.sourceReviewRequiredLabel,
  ]) {
    const setting = page.getByRole("switch", { name: uiText(label), exact: true });
    await setting.click({ timeout: UI_TIMEOUT_MS });
    await vi.waitFor(async () => expect(await setting.isChecked()).toBe(true), SAVED);
  }
}

function toast(page: Page, count: number) {
  return page
    .locator("[data-sonner-toast]")
    .filter({ hasText: uiText(reviewMessages.approved, { count }) });
}

describe("source text reviewed before it is translated", () => {
  useE2eBrowser();

  // @journey files.review
  it(
    "keeps new strings from translators until their source text is approved or corrected",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const identity = await loginAsAdmin(page);
      const project = await provisionNativeProjectFixture(identity, "Source review E2E");
      await turnOn(page, project);
      await upload(page, project, STRINGS);

      // The overview says so, and opens the waiting strings.
      await openPage(
        page,
        organizationPath(project.organizationSlug, `/projects/${project.projectId}`),
        "page-project-overview",
      );
      await page
        .getByText(uiText(overviewMessages.title, { count: 4 }), { exact: true })
        .filter({ visible: true })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      const link = page
        .getByRole("link", { name: uiText(overviewMessages.review), exact: true })
        .filter({ visible: true });
      expect(await link.getAttribute("href")).toContain("queueFilter=source_review");

      await openContentEditor(page, project, CART);
      const title = editorRow(page, STRINGS.title);
      await openRow(title);
      await title
        .getByRole("button", { name: uiText(reviewMessages.banner), exact: true })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      expect(await rowTextBox(title).count()).toBe(0);

      const approve = title.getByRole("button", {
        name: uiText(reviewMessages.approve),
        exact: true,
      });
      await approve.click();
      await toast(page, 1)
        .getByRole("button", { name: uiText(reviewMessages.undo), exact: true })
        .click({ timeout: UI_TIMEOUT_MS });
      await approve.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      expect((await readSource(project.projectId)).title!.approved).toBe(false);
      await approve.click();
      await toast(page, 1).first().waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      await saveDraft(page, title, "Votre panier");

      // A correction approves the text it leaves.
      await openRow(editorRow(page, STRINGS.open));
      await editSourceText(page, FIXED);
      const corrected = {
        title: { text: STRINGS.title, approved: true },
        open: { text: FIXED, approved: true },
        pay: { text: STRINGS.pay, approved: false },
        help: { text: STRINGS.help, approved: false },
      };
      await vi.waitFor(
        async () => expect(await readSource(project.projectId)).toEqual(corrected),
        SAVED,
      );

      // The rest at once.
      await tickAllLoaded(page);
      await chooseBulkAction(page, reviewMessages.approve);
      await toast(page, 2).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      expect(Object.values(await readSource(project.projectId)).every((s) => s.approved)).toBe(
        true,
      );
    },
    TEST_TIMEOUT_MS,
  );

  // @journey files.review.again
  it(
    "asks for the review again when a new file changes the text, and only for that string",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const identity = await loginAsAdmin(page);
      const project = await provisionNativeProjectFixture(identity, "Source review again E2E");
      await turnOn(page, project);
      await upload(page, project, STRINGS);
      await db
        .update(schema.projectTranslationKeys)
        .set({ sourceApprovedAt: new Date() })
        .where(eq(schema.projectTranslationKeys.projectId, project.projectId));

      await upload(page, project, { ...STRINGS, pay: "Place the order" });
      expect(await readSource(project.projectId)).toEqual({
        title: { text: STRINGS.title, approved: true },
        open: { text: STRINGS.open, approved: true },
        pay: { text: "Place the order", approved: false },
        help: { text: STRINGS.help, approved: true },
      });
    },
    TEST_TIMEOUT_MS,
  );
});
