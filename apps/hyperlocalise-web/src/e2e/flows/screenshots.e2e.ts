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
import { and, asc, eq } from "drizzle-orm";
import JSZip from "jszip";
import type { Locator, Page } from "playwright";
import type { MessageDescriptor } from "react-intl";
import { describe, expect, it, vi } from "vite-plus/test";

import { branchesPageMessages } from "@/packages/projects/managing-branches/branches-page.messages";
import { screenshotEditorMessages as editMessages } from "@/packages/screenshots/marking-screenshots/screenshot-editor.messages";
import { screenshotsPageMessages as messages } from "@/packages/screenshots/managing-screenshots/screenshots-page.messages";
import { contentEditorVisualContextPanelMessages } from "../../packages/content-editor/previewing-strings/visual-context-panel.messages";
import { db, schema } from "@/lib/database/client";
import { VISUAL_CONTEXT_SCREENSHOT_MAX_BYTES } from "@/packages/strings/describing-strings/visual-context";

import { getE2ePage, loginAsAdmin, useE2eBrowser, waitForSettledPage } from "../fixtures/browser";
import {
  editorRow,
  openContentEditor,
  openContentEditorWithAuth,
  openRow,
  provisionEditorFixture,
  SAVED,
  seedTaskForFile,
  signInMember,
  type SeededString,
} from "../helpers/content-editor-fixture";
import { openPanel } from "../helpers/editor-actions";
import { toggleFilter } from "../helpers/filter-menu";
import {
  confirmMerge,
  createBranch,
  deleteBranch,
  openBranchesPage,
  openMergeDialog,
} from "../helpers/project-branches";
import { readPlaywrightDownload } from "../helpers/project-files";
import { pickViewIcon, savedView, saveViewButton, viewForm } from "../helpers/saved-views";
import {
  button,
  card,
  clearUploads,
  closeEditMode,
  expectListed,
  expectUpload,
  openEditMode,
  openScreenshotsPage,
  pickFiles,
  uploadScreenshots,
  type UploadFile,
} from "../helpers/screenshot-fixture";
import { selectionBar } from "../helpers/selection-bar";
import { uiText } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 300_000;
const UI_TIMEOUT_MS = 30_000;
const MAIN = "main";
const BRANCH = "release-checkout";

const CART = "Your cart";
const PAY = "Pay now";
const STRINGS = [
  { key: "checkout.cart", sourceText: CART },
  { key: "checkout.pay", sourceText: PAY },
] as const satisfies SeededString[];
type StringKey = (typeof STRINGS)[number]["key"];

type ImageType = "image/png" | "image/jpeg" | "image/webp";

const screenshots = schema.projectVisualContextScreenshots;

/** An administrator, signed in, and a project of theirs with one file of two strings. */
async function provision() {
  const page = getE2ePage();
  await page.context().clearCookies();
  const owner = await loginAsAdmin(page);
  return { page, owner, ...(await provisionEditorFixture(owner, STRINGS)) };
}

// ---------------------------------------------------------------------------------------------
// Files
// ---------------------------------------------------------------------------------------------

/** Draws a small image of one color in the browser, so no two screenshots have the same bytes. */
async function drawImage(
  page: Page,
  name: string,
  color: string,
  mimeType: ImageType = "image/png",
): Promise<UploadFile> {
  const dataUrl = await page.evaluate(
    ([fill, type]) => {
      const canvas = document.createElement("canvas");
      canvas.width = 40;
      canvas.height = 30;
      const context = canvas.getContext("2d")!;
      context.fillStyle = fill!;
      context.fillRect(0, 0, canvas.width, canvas.height);
      return canvas.toDataURL(type);
    },
    [color, mimeType],
  );
  // A browser that cannot write a type gives a PNG instead.
  expect(dataUrl.startsWith(`data:${mimeType};base64,`)).toBe(true);
  return { name, mimeType, buffer: Buffer.from(dataUrl.split(",")[1]!, "base64") };
}

/** Opens a signed image link in its own tab, as "Open image" does. */
async function fetchImage(page: Page, url: string) {
  const tab = await page.context().newPage();
  try {
    // Routing turns the browser's cache off, which could still hold an image that was deleted.
    await tab.route("**/*", (route) => route.continue());
    const response = await tab.goto(url);
    const status = response!.status();
    return { status, body: status === 200 ? await response!.body() : null };
  } finally {
    await tab.close();
  }
}

// ---------------------------------------------------------------------------------------------
// The Screenshots page
// ---------------------------------------------------------------------------------------------

/** The signed link of a listed screenshot's image, once the browser has shown the image. */
async function shownImageUrl(page: Page, name: string) {
  const image = card(page, name).locator("img");
  // The page loads an image only when it scrolls into view.
  await image.scrollIntoViewIfNeeded();
  await vi.waitFor(
    async () =>
      expect(
        await image.evaluate((element) => (element as HTMLImageElement).naturalWidth),
      ).toBeGreaterThan(0),
    SAVED,
  );
  return (await image.getAttribute("src"))!;
}

/** Links a listed screenshot to a string by hand. The string is the one of the open branch. */
async function linkString(page: Page, name: string, key: StringKey, keyId: string) {
  const dialog = await openEditMode(page, name);
  await button(dialog, editMessages.addTitle).click();
  await dialog.getByLabel(uiText(editMessages.searchLabel), { exact: true }).fill(key);
  await button(dialog.locator(`[data-string-id="${keyId}"]`), editMessages.add).click({
    timeout: UI_TIMEOUT_MS,
  });
  await button(dialog, editMessages.removeLabel, { key }).waitFor({ timeout: UI_TIMEOUT_MS });
  await closeEditMode(dialog);
  await card(page, name)
    .getByText(uiText(messages.manualCount, { count: 1 }), { exact: true })
    .waitFor({ timeout: UI_TIMEOUT_MS });
}

async function selectScreenshots(page: Page, names: string[]) {
  for (const name of names) await card(page, name).getByRole("checkbox").check();
  await selectionBar(page, names.length).waitFor({ timeout: UI_TIMEOUT_MS });
}

// ---------------------------------------------------------------------------------------------
// The editor
// ---------------------------------------------------------------------------------------------

/** Waits until the Screenshots panel shows exactly these screenshots, in this order. */
async function expectShownInPanel(page: Page, names: string[]) {
  if (names.length === 0) {
    // The panel says so only once the string's screenshots have loaded.
    await waitForSettledPage(page);
    await button(page, contentEditorVisualContextPanelMessages.addScreenshot).waitFor({
      timeout: UI_TIMEOUT_MS,
    });
  }
  await vi.waitFor(
    async () => {
      const shown = await page
        .locator("figure img")
        .evaluateAll((images) => images.map((image) => image.getAttribute("alt")));
      expect(shown).toEqual(names);
    },
    { timeout: UI_TIMEOUT_MS, interval: 250 },
  );
}

/** Waits until the open editor shows exactly these screenshots next to a string, in this order. */
async function expectShownInEditor(page: Page, sourceText: string, names: string[]) {
  await openRow(editorRow(page, sourceText));
  await openPanel(page, "visual");
  await expectShownInPanel(page, names);
}

// ---------------------------------------------------------------------------------------------
// The database
// ---------------------------------------------------------------------------------------------

/** A project's screenshots by name, each with its branch and the strings linked to it. */
async function readScreenshots(projectId: string) {
  const rows = await db
    .select({
      id: screenshots.id,
      name: screenshots.name,
      status: screenshots.status,
      contentType: screenshots.contentType,
      branch: schema.projectBranches.name,
    })
    .from(screenshots)
    .leftJoin(schema.projectBranches, eq(schema.projectBranches.id, screenshots.branchId))
    .where(eq(screenshots.projectId, projectId))
    .orderBy(asc(screenshots.name));
  const bindings = schema.projectVisualContextBindings;
  const links = await db
    .select({
      screenshotId: bindings.screenshotId,
      source: bindings.source,
      key: schema.projectTranslationKeys.key,
      branch: schema.projectTranslationKeys.branchName,
    })
    .from(bindings)
    .innerJoin(
      schema.projectTranslationKeys,
      eq(schema.projectTranslationKeys.id, bindings.translationKeyId),
    )
    .where(eq(bindings.projectId, projectId));
  return rows.map(({ id, branch, ...row }) => ({
    ...row,
    // Screenshots on the default branch name no branch.
    branch: branch ?? MAIN,
    strings: links
      .filter((link) => link.screenshotId === id)
      .map((link) => `${link.source} ${link.branch}:${link.key}`)
      .toSorted(),
  }));
}

/** What `readScreenshots` returns for an uploaded PNG. */
function savedPng(name: string, { branch = MAIN, strings = [] as StringKey[] } = {}) {
  return {
    name,
    status: "ready",
    contentType: "image/png",
    branch,
    strings: strings.map((key) => `manual ${branch}:${key}`),
  };
}

async function expectSaved(projectId: string, expected: ReturnType<typeof savedPng>[]) {
  await vi.waitFor(async () => expect(await readScreenshots(projectId)).toEqual(expected), SAVED);
}

/** How many image files a project keeps for its screenshots. */
async function countImageFiles(projectId: string) {
  return db.$count(
    schema.storedFiles,
    and(eq(schema.storedFiles.projectId, projectId), eq(schema.storedFiles.role, "reference")),
  );
}

async function readKeyId(projectId: string, branchName: string, key: StringKey) {
  const keys = schema.projectTranslationKeys;
  const [row] = await db
    .select({ id: keys.id })
    .from(keys)
    .where(and(eq(keys.projectId, projectId), eq(keys.branchName, branchName), eq(keys.key, key)));
  return row!.id;
}

describe("project Screenshots page", () => {
  useE2eBrowser();

  // @journey query.screenshot
  it(
    "uploads two screenshots, and shows a linked one to the string's translator",
    async () => {
      const { page, owner, project, file } = await provision();
      const { projectId } = project;
      const cart = await drawImage(page, "Cart page.png", "teal");
      const receipt = await drawImage(page, "Receipt.png", "crimson");

      await openScreenshotsPage(page, project);
      await uploadScreenshots(page, [cart, receipt]);
      await expectListed(page, ["Cart page", "Receipt"], { anyOrder: true });
      await expectSaved(projectId, [savedPng("Cart page"), savedPng("Receipt")]);
      expect(await countImageFiles(projectId)).toBe(2);
      for (const { name, buffer } of [cart, receipt]) {
        const url = await shownImageUrl(page, name.replace(".png", ""));
        expect(await fetchImage(page, url)).toEqual({ status: 200, body: buffer });
      }

      await linkString(page, "Cart page", "checkout.cart", file.keyIds["checkout.cart"]!);
      await expectSaved(projectId, [
        savedPng("Cart page", { strings: ["checkout.cart"] }),
        savedPng("Receipt"),
      ]);
      await openContentEditor(page, project, file.sourcePath);
      await expectShownInEditor(page, PAY, []);

      const translator = await signInMember(page, owner, "translator");
      await seedTaskForFile(project, translator.userId, file);
      await openContentEditor(page, project, file.sourcePath);
      await expectShownInEditor(page, CART, ["Cart page"]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey query.screenshot.docked
  it(
    "keeps the screenshot in view beside the list, and follows the open string",
    async () => {
      const { page, project, file } = await provision();
      await openScreenshotsPage(page, project);
      await uploadScreenshots(page, [
        await drawImage(page, "Cart page.png", "teal"),
        await drawImage(page, "Receipt.png", "crimson"),
      ]);
      await linkString(page, "Cart page", "checkout.cart", file.keyIds["checkout.cart"]!);
      await linkString(page, "Receipt", "checkout.pay", file.keyIds["checkout.pay"]!);

      await openContentEditor(page, project, file.sourcePath);
      await openRow(editorRow(page, CART));
      // Opened once. From here on only the list is clicked.
      await openPanel(page, "visual");
      for (const [sourceText, name] of [
        [CART, "Cart page"],
        [PAY, "Receipt"],
        [CART, "Cart page"],
      ] as const) {
        const row = editorRow(page, sourceText);
        await openRow(row);
        await expectShownInPanel(page, [name]);
        const image = page.locator("figure").getByRole("img", { name, exact: true });
        await vi.waitFor(async () => {
          const [imageBox, rowBox] = [await image.boundingBox(), await row.boundingBox()];
          expect(imageBox!.width).toBeGreaterThan(0);
          expect(imageBox!.height).toBeGreaterThan(0);
          // Beside the row, on neither side of it over the text.
          expect(
            imageBox!.x >= rowBox!.x + rowBox!.width || imageBox!.x + imageBox!.width <= rowBox!.x,
          ).toBe(true);
          expect(imageBox!.y).toBeLessThan(page.viewportSize()!.height);
        }, SAVED);
      }
    },
    TEST_TIMEOUT_MS,
  );

  // @journey query.screenshot.manage
  it(
    "renames a screenshot, finds it by name, and lists the ones without strings",
    async () => {
      const { page, project, file } = await provision();
      await openScreenshotsPage(page, project);
      await uploadScreenshots(page, [
        await drawImage(page, "Cart page.png", "teal"),
        await drawImage(page, "Receipt.png", "crimson"),
      ]);
      await linkString(page, "Cart page", "checkout.cart", file.keyIds["checkout.cart"]!);

      await button(card(page, "Receipt"), messages.actionsFor, { name: "Receipt" }).click();
      await page.getByRole("menuitem", { name: uiText(messages.rename), exact: true }).click();
      const dialog = page.getByRole("dialog", { name: uiText(messages.renameTitle) });
      await dialog.getByLabel(uiText(messages.renameLabel), { exact: true }).fill("Order summary");
      await button(dialog, messages.renameSave).click();
      await dialog.waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
      await expectListed(page, ["Cart page", "Order summary"], { anyOrder: true });
      await expectSaved(project.projectId, [
        savedPng("Cart page", { strings: ["checkout.cart"] }),
        savedPng("Order summary"),
      ]);

      const search = page.getByLabel(uiText(messages.searchLabel), { exact: true });
      await search.fill("summary");
      await expectListed(page, ["Order summary"]);
      // The key of the string linked to the other one.
      await search.fill("checkout.cart");
      await expectListed(page, ["Cart page"]);
      await search.fill("");
      await expectListed(page, ["Cart page", "Order summary"], { anyOrder: true });

      await toggleFilter(page, uiText(messages.stringsLabel), uiText(messages.filterUnbound));
      await expectListed(page, ["Order summary"]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey query.screenshot.manage.save
  it(
    "saves a search and a filter as a view, and opens it in another project",
    async () => {
      const { page, owner, project } = await provision();
      await openScreenshotsPage(page, project);
      await uploadScreenshots(page, [
        await drawImage(page, "Cart page.png", "teal"),
        await drawImage(page, "Receipt.png", "crimson"),
      ]);
      await toggleFilter(page, uiText(messages.stringsLabel), uiText(messages.filterUnbound));
      await page.getByLabel(uiText(messages.searchLabel), { exact: true }).fill("Receipt");
      await expectListed(page, ["Receipt"]);

      await saveViewButton(page).click();
      const newView = viewForm(page);
      await newView.name.fill("Receipts to match");
      await pickViewIcon(page, { icon: "warning", color: "Butter" });
      await newView.create.click();
      await savedView(page, "Receipts to match", { open: true }).waitFor();

      const other = await provisionEditorFixture(owner, STRINGS);
      await openScreenshotsPage(page, other.project);
      await uploadScreenshots(page, [
        await drawImage(page, "Receipt by email.png", "gold"),
        await drawImage(page, "Terms.png", "navy"),
      ]);
      await expectListed(page, ["Receipt by email", "Terms"], { anyOrder: true });
      await savedView(page, "Receipts to match").click();
      await savedView(page, "Receipts to match", { open: true }).waitFor();
      await expectListed(page, ["Receipt by email"]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey query.screenshot.manage
  it(
    "downloads two screenshots as a zip, then deletes them",
    async () => {
      const { page, project, file } = await provision();
      const { projectId } = project;
      const cart = await drawImage(page, "Cart page.png", "teal");
      const receipt = await drawImage(page, "Receipt.png", "crimson");
      await openScreenshotsPage(page, project);
      await uploadScreenshots(page, [cart, receipt, await drawImage(page, "Terms.png", "gold")]);
      await linkString(page, "Cart page", "checkout.cart", file.keyIds["checkout.cart"]!);
      const urls = [await shownImageUrl(page, "Cart page"), await shownImageUrl(page, "Receipt")];

      await selectScreenshots(page, ["Cart page", "Receipt"]);
      const [download] = await Promise.all([
        page.waitForEvent("download"),
        button(page, messages.downloadSelected).click(),
      ]);
      expect(download.suggestedFilename()).toBe("screenshots.zip");
      const zip = await JSZip.loadAsync(await readPlaywrightDownload(download));
      expect(Object.keys(zip.files).toSorted()).toEqual([cart.name, receipt.name]);
      for (const { name, buffer } of [cart, receipt]) {
        expect(await zip.file(name)!.async("nodebuffer")).toEqual(buffer);
      }

      // The download keeps the selection.
      await button(page, messages.deleteSelected).click();
      const confirmation = page.getByRole("alertdialog", {
        name: uiText(messages.deleteTitle, { count: 2 }),
      });
      await confirmation
        .getByRole("button", { name: uiText(messages.deleteConfirm, { count: 2 }), exact: true })
        .click({ timeout: UI_TIMEOUT_MS });
      await confirmation.waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
      await expectListed(page, ["Terms"]);
      await expectSaved(projectId, [savedPng("Terms")]);
      expect(await countImageFiles(projectId)).toBe(1);
      for (const url of urls) expect((await fetchImage(page, url)).status).toBe(404);

      await openContentEditor(page, project, file.sourcePath);
      await expectShownInEditor(page, CART, []);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey query.screenshot.manage
  it(
    "keeps a screenshot whose string is unlinked",
    async () => {
      const { page, project, file } = await provision();
      await openScreenshotsPage(page, project);
      await uploadScreenshots(page, [await drawImage(page, "Cart page.png", "teal")]);
      await linkString(page, "Cart page", "checkout.cart", file.keyIds["checkout.cart"]!);

      const dialog = await openEditMode(page, "Cart page");
      const remove = button(dialog, editMessages.removeLabel, { key: "checkout.cart" });
      await remove.click({ timeout: UI_TIMEOUT_MS });
      await remove.waitFor({ state: "detached", timeout: UI_TIMEOUT_MS });
      await closeEditMode(dialog);
      await card(page, "Cart page")
        .getByText(uiText(messages.noStrings), { exact: true })
        .waitFor({ timeout: UI_TIMEOUT_MS });
      await expectSaved(project.projectId, [savedPng("Cart page")]);

      await openContentEditor(page, project, file.sourcePath);
      await expectShownInEditor(page, CART, []);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey query.screenshot
  it(
    "accepts PNG, JPEG and WebP, and refuses a PDF and an image over 10 MB",
    async () => {
      const { page, project } = await provision();
      const png = await drawImage(page, "Cart.png", "teal");
      const tooLarge = {
        ...png,
        name: "Huge.png",
        buffer: Buffer.concat([png.buffer, Buffer.alloc(VISUAL_CONTEXT_SCREENSHOT_MAX_BYTES)]),
      };
      const pdf = {
        name: "Contract.pdf",
        mimeType: "application/pdf",
        buffer: Buffer.from("%PDF-1.4\n%%EOF\n"),
      };

      await openScreenshotsPage(page, project);
      const queue = await pickFiles(page, [
        png,
        await drawImage(page, "Pay.jpg", "crimson", "image/jpeg"),
        await drawImage(page, "Receipt.webp", "gold", "image/webp"),
        tooLarge,
        pdf,
      ]);
      for (const name of ["Cart.png", "Pay.jpg", "Receipt.webp"]) {
        await expectUpload(queue, name, messages.uploadDone);
      }
      await expectUpload(queue, tooLarge.name, messages.uploadTooLarge);
      await expectUpload(queue, pdf.name, messages.uploadInvalidType);
      await clearUploads(queue);
      await expectListed(page, ["Cart", "Pay", "Receipt"], { anyOrder: true });
      await expectSaved(project.projectId, [
        savedPng("Cart"),
        { ...savedPng("Pay"), contentType: "image/jpeg" },
        { ...savedPng("Receipt"), contentType: "image/webp" },
      ]);
      // The browser really can show each type it accepted.
      for (const name of ["Cart", "Pay", "Receipt"]) await shownImageUrl(page, name);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey query.screenshot.roles
  it(
    "lets a member view and download screenshots, but not change them",
    async () => {
      const { page, owner, project, file } = await provision();
      const { projectId } = project;
      const keyId = file.keyIds["checkout.cart"]!;
      await openScreenshotsPage(page, project);
      await uploadScreenshots(page, [await drawImage(page, "Cart page.png", "teal")]);
      await linkString(page, "Cart page", "checkout.cart", keyId);
      const saved = [savedPng("Cart page", { strings: ["checkout.cart"] })];
      await expectSaved(projectId, saved);

      await signInMember(page, owner, "member");
      await openScreenshotsPage(page, project);
      await expectListed(page, ["Cart page"]);
      await button(page, messages.viewOnly).waitFor({ timeout: UI_TIMEOUT_MS });
      expect(await button(page, messages.uploadButton).count()).toBe(0);
      await selectScreenshots(page, ["Cart page"]);
      await button(page, messages.downloadSelected).waitFor({ timeout: UI_TIMEOUT_MS });
      expect(await button(page, messages.deleteSelected).count()).toBe(0);
      await button(card(page, "Cart page"), messages.actionsFor, { name: "Cart page" }).click();
      const item = (message: MessageDescriptor) =>
        page.getByRole("menuitem", { name: uiText(message), exact: true });
      await item(messages.openImage).waitFor({ timeout: UI_TIMEOUT_MS });
      expect(await item(messages.rename).count()).toBe(0);
      expect(await item(messages.deleteOne).count()).toBe(0);

      const { base, headers } = await openContentEditorWithAuth(page, project, file.sourcePath);
      const [shot] = await db
        .select({ id: screenshots.id })
        .from(screenshots)
        .where(eq(screenshots.projectId, projectId));
      const [binding] = await db
        .select({ id: schema.projectVisualContextBindings.id })
        .from(schema.projectVisualContextBindings)
        .where(eq(schema.projectVisualContextBindings.projectId, projectId));
      const all = `${base}/files/detail/cat/visual-context/screenshots`;
      const one = `${all}/${shot!.id}`;
      const requests = [
        {
          method: "POST",
          url: all,
          data: { filename: "new.png", contentType: "image/png", byteSize: 100 },
        },
        { method: "PATCH", url: one, data: { name: "Renamed" } },
        { method: "DELETE", url: one },
        {
          method: "POST",
          url: `${one}/bindings`,
          data: { sourcePath: "*", externalStringId: file.keyIds["checkout.pay"]! },
        },
        { method: "DELETE", url: `${one}/bindings/${binding!.id}` },
      ];
      for (const { method, url, data } of requests) {
        const response = await page.request.fetch(url, { method, headers, data });
        expect(response.status(), `${method} ${url}`).toBe(403);
        expect(await response.json()).toMatchObject({ error: "forbidden" });
      }
      expect(await readScreenshots(projectId)).toEqual(saved);
    },
    TEST_TIMEOUT_MS,
  );
});

describe("screenshots on a version branch", () => {
  useE2eBrowser();

  /** A string with one screenshot on a new branch and one on `main`, the one on `main` newer. */
  async function provisionBranch() {
    const fixture = await provision();
    const { page, project, file } = fixture;
    await createBranch(page, project, BRANCH);
    const branchKeyId = await readKeyId(project.projectId, BRANCH, "checkout.cart");

    await openScreenshotsPage(page, project, BRANCH);
    await uploadScreenshots(page, [await drawImage(page, "New cart.png", "teal")]);
    await linkString(page, "New cart", "checkout.cart", branchKeyId);
    await openScreenshotsPage(page, project);
    // Nothing from the branch shows on main.
    await expectListed(page, []);
    await uploadScreenshots(page, [await drawImage(page, "Old cart.png", "crimson")]);
    await linkString(page, "Old cart", "checkout.cart", file.keyIds["checkout.cart"]!);

    await expectSaved(project.projectId, [
      savedPng("New cart", { branch: BRANCH, strings: ["checkout.cart"] }),
      savedPng("Old cart", { strings: ["checkout.cart"] }),
    ]);
    return fixture;
  }

  // @journey query.screenshot.branch
  it(
    "shows the branch's screenshot before main's, and moves it to main on merge",
    async () => {
      const { page, project, file } = await provisionBranch();
      // Main's is newer, so only its branch can put the other one first.
      await openScreenshotsPage(page, project, BRANCH);
      await expectListed(page, ["New cart", "Old cart"]);
      await openContentEditor(page, project, file.sourcePath, BRANCH);
      await expectShownInEditor(page, CART, ["New cart", "Old cart"]);
      await openContentEditor(page, project, file.sourcePath);
      await expectShownInEditor(page, CART, ["Old cart"]);

      const branchesPage = await openBranchesPage(page, project);
      const dialog = await openMergeDialog(page, branchesPage, BRANCH, {
        added: 0,
        changed: 0,
        conflicted: 0,
      });
      await confirmMerge(page, dialog, BRANCH, branchesPageMessages.mergeUseBranch);

      await expectSaved(project.projectId, [
        savedPng("New cart", { strings: ["checkout.cart"] }),
        savedPng("Old cart", { strings: ["checkout.cart"] }),
      ]);
      await openScreenshotsPage(page, project);
      await expectListed(page, ["Old cart", "New cart"]);
      await shownImageUrl(page, "New cart");
      await openContentEditor(page, project, file.sourcePath);
      await expectShownInEditor(page, CART, ["Old cart", "New cart"]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey query.screenshot.branch
  it(
    "deletes the branch's screenshots with the branch, and keeps main's",
    async () => {
      const { page, project, file } = await provisionBranch();
      const { projectId } = project;
      await openScreenshotsPage(page, project, BRANCH);
      const branchUrl = await shownImageUrl(page, "New cart");
      expect((await fetchImage(page, branchUrl)).status).toBe(200);

      await deleteBranch(page, await openBranchesPage(page, project), BRANCH);

      await expectSaved(projectId, [savedPng("Old cart", { strings: ["checkout.cart"] })]);
      expect(await countImageFiles(projectId)).toBe(1);
      expect((await fetchImage(page, branchUrl)).status).toBe(404);
      await openScreenshotsPage(page, project);
      await expectListed(page, ["Old cart"]);
      await shownImageUrl(page, "Old cart");
      await openContentEditor(page, project, file.sourcePath);
      await expectShownInEditor(page, CART, ["Old cart"]);
    },
    TEST_TIMEOUT_MS,
  );
});
