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
 * Matching screenshots to strings. The real matching function runs. The AI mock stands in for the
 * text recognition of AWS: it reads the lines and their places from a chunk of the PNG.
 */
import { and, asc, eq } from "drizzle-orm";
import type { Locator, Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { projectScreenshotEditModeMessages as editMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/screenshots/_components/project-screenshot-edit-mode.messages";
import { projectScreenshotsPageContentMessages as messages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/screenshots/_components/project-screenshots-page-content.messages";
import { contextCoverageCardMessages } from "@/components/visual-context/context-coverage-card.messages";
import { db, schema } from "@/lib/database/client";
import { VISUAL_CONTEXT_SCREENSHOT_MAX_BYTES } from "@/lib/translation/content-editor-visual-context";

import { getE2ePage, loginAsAdmin, openDialog, useE2eBrowser } from "../fixtures/browser";
import { toast } from "../helpers/bilingual-files";
import {
  openContentEditorWithAuth,
  provisionEditorFixture,
  SAVED,
  signInMember,
  type SeededString,
} from "../helpers/content-editor-fixture";
import { pngWithText } from "../helpers/image-file";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import { createBranch, uploadSource, type Strings } from "../helpers/project-branches";
import { BACKGROUND_WORK } from "../helpers/public-api";
import {
  button,
  card,
  closeEditMode,
  expectListed,
  openEditMode,
  openScreenshotsPage,
  uploadScreenshots,
  type UploadFile,
} from "../helpers/screenshot-fixture";
import { uiPattern, uiText } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 300_000;
const UI_TIMEOUT_MS = 30_000;
const MAIN = "main";
const BRANCH = "release-checkout";

const CART = "Your cart";
const PAY = "Pay now";
const HELP = "Need help?";
const TERMS = "Terms and conditions";
const STRINGS = [
  { key: "checkout.cart", sourceText: CART },
  { key: "checkout.pay", sourceText: PAY },
  { key: "checkout.help", sourceText: HELP },
  { key: "checkout.terms", sourceText: TERMS },
] as const satisfies SeededString[];

/** Left, top, width and height, in percent of the image. */
type Box = readonly [number, number, number, number];
type Point = readonly [number, number];
type Line = { text: string; at: Box };

const CART_LINE: Line = { text: CART, at: [10, 10, 30, 6] };
const PAY_LINE: Line = { text: PAY, at: [10, 80, 20, 6] };
const HELP_LINE: Line = { text: HELP, at: [60, 80, 30, 6] };

const { projectVisualContextBindings: bindings, projectVisualContextScreenshots: screenshots } =
  schema;

/** An administrator, signed in, and a project of theirs with one file of these strings. */
async function provision(strings: readonly SeededString[] = STRINGS) {
  const page = getE2ePage();
  await page.context().clearCookies();
  const owner = await loginAsAdmin(page);
  return { page, owner, ...(await provisionEditorFixture(owner, strings)) };
}

/** A screenshot that shows these lines of text, large enough to draw boxes on. */
function screenshotOf(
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
function around([left, top, width, height]: Box): Box {
  return [left - 0.5, top - 0.5, width + 1, height + 1];
}

/** Uploads these on the open Screenshots page, and waits until each was matched to strings. */
async function uploadAndMatch(page: Page, projectId: string, files: UploadFile[]) {
  await uploadScreenshots(page, files, { match: true });
  await expectMatchesDone(projectId, "completed");
}

async function expectMatchesDone(projectId: string, expected: "completed" | "failed") {
  const processes = schema.projectVisualContextMatchProcesses;
  await vi.waitFor(async () => {
    const rows = await db
      .select({ status: processes.status })
      .from(processes)
      .where(eq(processes.projectId, projectId));
    expect(rows).not.toHaveLength(0);
    for (const { status } of rows) expect(status).toBe(expected);
  }, BACKGROUND_WORK);
}

// ---------------------------------------------------------------------------------------------
// Boxes on an open screenshot
// ---------------------------------------------------------------------------------------------

function boxes(dialog: Locator, tone?: "auto" | "manual" | "missing") {
  return dialog
    .getByTestId("image-lightbox-edit-layer")
    .locator(tone ? `[data-marker-id][data-tone="${tone}"]` : "[data-marker-id]");
}

/** Drags on the image between two places, in percent of the image. */
async function dragOnImage(page: Page, dialog: Locator, from: Point, to: Point) {
  const layer = dialog.getByTestId("image-lightbox-edit-layer");
  // The layer is as large as the image, which has no size until it has loaded.
  await vi.waitFor(
    async () => expect((await layer.boundingBox())!.width).toBeGreaterThan(200),
    SAVED,
  );
  const area = (await layer.boundingBox())!;
  const at = ([x, y]: Point) =>
    [area.x + (area.width * x) / 100, area.y + (area.height * y) / 100] as const;
  await page.mouse.move(...at(from));
  await page.mouse.down();
  await page.mouse.move(...at(to), { steps: 8 });
  await page.mouse.up();
}

/** Draws a box on the open screenshot, and gives it to this string. */
async function drawBox(
  page: Page,
  dialog: Locator,
  [left, top, width, height]: Box,
  string: { key: string; id: string },
  action = editMessages.tagDraft,
) {
  await dragOnImage(page, dialog, [left, top], [left + width, top + height]);
  await dialog.getByTestId("image-lightbox-draft-marker").waitFor({ timeout: UI_TIMEOUT_MS });
  await dialog.getByLabel(uiText(editMessages.searchLabel), { exact: true }).fill(string.key);
  await button(dialog.locator(`[data-string-id="${string.id}"]`), action).click({
    timeout: UI_TIMEOUT_MS,
  });
}

/** Replaces the image of the open screenshot, and confirms it. */
async function replaceImage(page: Page, dialog: Locator, file: UploadFile) {
  await dialog.getByTestId("replace-image-input").setInputFiles(file);
  const confirmation = page.getByRole("alertdialog", {
    name: uiText(editMessages.replacementTitle),
  });
  await button(confirmation, editMessages.replaceImage).click({ timeout: UI_TIMEOUT_MS });
  await confirmation.waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
}

// ---------------------------------------------------------------------------------------------
// The database
// ---------------------------------------------------------------------------------------------

type Link = {
  key: string;
  screenshot: string;
  branch: string;
  source: "auto" | "manual";
  box: Box | null;
  missing: boolean;
};

/** Every string linked to a screenshot of a project, by key. */
async function readLinks(projectId: string): Promise<Link[]> {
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

function link(
  key: string,
  source: Link["source"],
  box: Box | null,
  { screenshot = "Checkout", branch = MAIN, missing = false }: Partial<Link> = {},
): Link {
  return { key, screenshot, branch, source, box, missing };
}

async function expectLinks(projectId: string, expected: Link[], wait = SAVED) {
  await vi.waitFor(async () => expect(await readLinks(projectId)).toEqual(expected), wait);
}

/** Expects one string's box within a percent of this one: a mouse stops at whole pixels. */
async function expectBoxNear(projectId: string, key: string, expected: Box) {
  await vi.waitFor(async () => {
    const found = (await readLinks(projectId)).find((row) => row.key === key);
    expect(found).toMatchObject({ source: "manual", missing: false });
    for (const [index, value] of expected.entries()) {
      expect(Math.abs(found!.box![index]! - value)).toBeLessThanOrEqual(1);
    }
  }, SAVED);
}

/** The size of the image that a project's screenshot named Checkout shows now. */
async function readImageSize(projectId: string) {
  const [row] = await db
    .select({ byteSize: schema.storedFiles.byteSize })
    .from(screenshots)
    .innerJoin(schema.storedFiles, eq(schema.storedFiles.id, screenshots.storedFileId))
    .where(and(eq(screenshots.projectId, projectId), eq(screenshots.name, "Checkout")));
  return row!.byteSize;
}

/** Expects this count of covered strings on the open Screenshots page. */
async function expectCoverage(page: Page, covered: number, total: number) {
  await page
    .getByText(uiText(contextCoverageCardMessages.screenshotSummary, { covered, total }), {
      exact: true,
    })
    .waitFor({ timeout: UI_TIMEOUT_MS });
}

describe("matching a screenshot to its strings", () => {
  useE2eBrowser();

  // @journey query.screenshot.match
  it(
    "suggests the strings on a screenshot, and counts only the accepted ones as covered",
    async () => {
      const { page, project } = await provision();
      const { projectId } = project;
      await openScreenshotsPage(page, project);
      await expectCoverage(page, 0, 4);

      await uploadScreenshots(page, [screenshotOf("Checkout", [CART_LINE, PAY_LINE, HELP_LINE])], {
        match: true,
      });
      await card(page, "Checkout")
        .getByText(uiText(messages.autoCount, { count: 3 }), { exact: true })
        .waitFor({ timeout: BACKGROUND_WORK.timeout });
      await expectLinks(projectId, [
        link("checkout.cart", "auto", around(CART_LINE.at)),
        link("checkout.help", "auto", around(HELP_LINE.at)),
        link("checkout.pay", "auto", around(PAY_LINE.at)),
      ]);
      // Nobody has looked at them yet.
      await expectCoverage(page, 0, 4);

      const dialog = await openEditMode(page, "Checkout");
      await vi.waitFor(async () => expect(await boxes(dialog, "auto").count()).toBe(3), SAVED);
      await button(dialog, editMessages.acceptLabel, { key: "checkout.cart" }).click();
      await expectLinks(projectId, [
        link("checkout.cart", "manual", around(CART_LINE.at)),
        link("checkout.help", "auto", around(HELP_LINE.at)),
        link("checkout.pay", "auto", around(PAY_LINE.at)),
      ]);
      await button(dialog, editMessages.rejectLabel, { key: "checkout.help" }).click();
      await vi.waitFor(async () => expect(await boxes(dialog).count()).toBe(2), SAVED);
      await button(dialog, editMessages.acceptLabel, { key: "checkout.pay" }).click();
      await vi.waitFor(async () => expect(await boxes(dialog, "manual").count()).toBe(2), SAVED);
      await expectLinks(projectId, [
        link("checkout.cart", "manual", around(CART_LINE.at)),
        link("checkout.pay", "manual", around(PAY_LINE.at)),
      ]);
      await closeEditMode(dialog);
      await expectCoverage(page, 2, 4);

      // A string that had no screenshot gets one.
      await uploadAndMatch(page, projectId, [
        screenshotOf("Legal", [{ text: TERMS, at: [5, 5, 40, 5] }], [200, 40, 40]),
      ]);
      const legal = await openEditMode(page, "Legal");
      await button(legal, editMessages.acceptLabel, { key: "checkout.terms" }).click({
        timeout: UI_TIMEOUT_MS,
      });
      await vi.waitFor(async () => expect(await boxes(legal, "manual").count()).toBe(1), SAVED);
      await closeEditMode(legal);
      await expectCoverage(page, 3, 4);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey query.screenshot.match
  it.each([
    { image: "without text", text: "", status: "completed" },
    // The AI mock calls this an image it cannot read.
    { image: "that cannot be read", text: "MOCK_AI_FAIL", status: "failed" },
  ] as const)(
    "links, moves and unlinks a string by hand on an image $image",
    async ({ text, status }) => {
      const { page, project, file } = await provision();
      const { projectId } = project;
      await openScreenshotsPage(page, project);
      const lines: Line[] = text ? [{ text, at: [10, 10, 30, 6] }] : [];
      await uploadScreenshots(page, [screenshotOf("Checkout", lines)], { match: true });
      const said =
        status === "failed"
          ? uiPattern(messages.matchFailed, { name: "Checkout" })
          : uiPattern(messages.matchFinished, { count: 0, name: "Checkout" });
      await toast(page, said).waitFor({ timeout: BACKGROUND_WORK.timeout });
      await expectMatchesDone(projectId, status);
      expect(await readLinks(projectId)).toEqual([]);

      const dialog = await openEditMode(page, "Checkout");
      const cart = { key: "checkout.cart", id: file.keyIds["checkout.cart"]! };
      await drawBox(page, dialog, [20, 20, 30, 10], cart);
      await expectBoxNear(projectId, cart.key, [20, 20, 30, 10]);
      // Holding the middle of the box, 20 to the right and 30 down.
      await boxes(dialog, "manual").waitFor({ timeout: UI_TIMEOUT_MS });
      await dragOnImage(page, dialog, [35, 25], [55, 55]);
      await expectBoxNear(projectId, cart.key, [40, 50, 30, 10]);

      await button(dialog, editMessages.removeLabel, { key: cart.key }).click();
      await vi.waitFor(async () => expect(await boxes(dialog).count()).toBe(0), SAVED);
      await expectLinks(projectId, []);
      await closeEditMode(dialog);
      await expectListed(page, ["Checkout"]);
      await expectCoverage(page, 0, 4);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey query.screenshot.match.replace
  it(
    "keeps the boxes that still fit a new image, moves the others, and asks to repair lost ones",
    async () => {
      const { page, project, file } = await provision();
      const { projectId } = project;
      await openScreenshotsPage(page, project);
      await uploadAndMatch(page, projectId, [
        screenshotOf("Checkout", [CART_LINE, PAY_LINE, HELP_LINE]),
      ]);
      const dialog = await openEditMode(page, "Checkout");
      for (const key of ["checkout.cart", "checkout.help"]) {
        await button(dialog, editMessages.acceptLabel, { key }).click({ timeout: UI_TIMEOUT_MS });
        await button(dialog, editMessages.acceptLabel, { key }).waitFor({ state: "detached" });
      }

      const movedPay: Line = { text: PAY, at: [50, 40, 20, 6] };
      const newer = screenshotOf(
        "Checkout v2",
        // The new version also shows a string that was on no screenshot.
        [CART_LINE, movedPay, { text: TERMS, at: [5, 90, 40, 5] }],
        [16, 128, 64],
      );
      await replaceImage(page, dialog, newer);
      await expectLinks(
        projectId,
        [
          link("checkout.cart", "manual", around(CART_LINE.at)),
          link("checkout.help", "manual", around(HELP_LINE.at), { missing: true }),
          link("checkout.pay", "auto", around(movedPay.at)),
        ],
        BACKGROUND_WORK,
      );
      await toast(page, uiPattern(editMessages.relocated, { missing: 1 })).waitFor({
        timeout: UI_TIMEOUT_MS,
      });
      expect(await readImageSize(projectId)).toBe(newer.buffer.length);

      await boxes(dialog, "missing").waitFor({ timeout: UI_TIMEOUT_MS });
      await dialog
        .getByText(uiText(editMessages.missingCount, { count: 1 }), { exact: true })
        .waitFor({ timeout: UI_TIMEOUT_MS });
      const help = { key: "checkout.help", id: file.keyIds["checkout.help"]! };
      await drawBox(page, dialog, [20, 60, 30, 10], help, editMessages.repairBox);
      await expectBoxNear(projectId, help.key, [20, 60, 30, 10]);
      await boxes(dialog, "missing").waitFor({ state: "detached", timeout: UI_TIMEOUT_MS });
      // The one that was only suggested still waits for a person.
      expect(await boxes(dialog, "auto").count()).toBe(1);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey query.screenshot.match.refused
  it(
    "refuses to replace an image with a PDF or one over 10 MB",
    async () => {
      const { page, project } = await provision();
      const { projectId } = project;
      const original = screenshotOf("Checkout", [CART_LINE]);
      await openScreenshotsPage(page, project);
      await uploadAndMatch(page, projectId, [original]);
      const dialog = await openEditMode(page, "Checkout");
      const refused = [
        { name: "Contract.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n") },
        {
          ...original,
          name: "Huge.png",
          buffer: Buffer.concat([
            original.buffer,
            Buffer.alloc(VISUAL_CONTEXT_SCREENSHOT_MAX_BYTES),
          ]),
        },
      ];
      for (const file of refused) {
        await replaceImage(page, dialog, file);
        const error = page.locator('[data-sonner-toast][data-type="error"]').first();
        await error.waitFor({ timeout: UI_TIMEOUT_MS });
        await error.waitFor({ state: "detached", timeout: UI_TIMEOUT_MS });
      }
      expect(await readImageSize(projectId)).toBe(original.buffer.length);
      await expectLinks(projectId, [link("checkout.cart", "auto", around(CART_LINE.at))]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey query.screenshot.match
  it(
    "suggests both strings of a text that shows twice, at the first place it shows",
    async () => {
      const { page, project } = await provision([
        { key: "checkout.pay", sourceText: PAY },
        { key: "footer.pay", sourceText: PAY },
      ]);
      await openScreenshotsPage(page, project);
      await uploadAndMatch(page, project.projectId, [
        screenshotOf("Checkout", [PAY_LINE, { text: PAY, at: [60, 10, 20, 6] }]),
      ]);
      const [first, second] = await readLinks(project.projectId);
      expect([first?.key, second?.key]).toEqual(["checkout.pay", "footer.pay"]);
      expect([first?.source, second?.source]).toEqual(["auto", "auto"]);
      // A person decides which is which. Moving one leaves the other where it is.
      expect(second?.box).toEqual(first?.box);
      const dialog = await openEditMode(page, "Checkout");
      await button(dialog, editMessages.acceptLabel, { key: "checkout.pay" }).click({
        timeout: UI_TIMEOUT_MS,
      });
      await button(dialog, editMessages.rejectLabel, { key: "footer.pay" }).click();
      await expectLinks(project.projectId, [link("checkout.pay", "manual", first!.box)]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey query.screenshot.match.hidden
  it(
    "leaves a hidden string out of coverage and matching, and drops the link of a deleted one",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const project = await provisionNativeProjectFixture(
        await loginAsAdmin(page),
        "Screenshots E2E",
      );
      const { projectId } = project;
      const untranslated = { text: null, status: null };
      const cart: Strings = { "checkout.cart": { sourceText: CART, ...untranslated } };
      const pay: Strings = { "checkout.pay": { sourceText: PAY, ...untranslated } };
      const help: Strings = { "checkout.help": { sourceText: HELP, ...untranslated } };
      await uploadSource(page, project, MAIN, { ...cart, ...pay });
      await openScreenshotsPage(page, project);
      await uploadAndMatch(page, projectId, [screenshotOf("Checkout", [CART_LINE, PAY_LINE])]);
      const dialog = await openEditMode(page, "Checkout");
      for (const key of ["checkout.cart", "checkout.pay"]) {
        await button(dialog, editMessages.acceptLabel, { key }).click({ timeout: UI_TIMEOUT_MS });
        await button(dialog, editMessages.acceptLabel, { key }).waitFor({ state: "detached" });
      }
      await closeEditMode(dialog);
      await expectCoverage(page, 2, 2);
      const cartLink = link("checkout.cart", "manual", around(CART_LINE.at));
      const payLink = link("checkout.pay", "manual", around(PAY_LINE.at));

      // An upload without a string hides it. Its link stays, in case it comes back.
      await uploadSource(page, project, MAIN, cart);
      await openScreenshotsPage(page, project);
      await expectCoverage(page, 1, 1);
      await expectLinks(projectId, [cartLink, payLink]);
      await uploadAndMatch(page, projectId, [screenshotOf("Basket", [PAY_LINE], [200, 40, 40])]);
      await expectLinks(projectId, [cartLink, payLink]);

      await uploadSource(page, project, MAIN, { ...cart, ...help }, { deleteMissing: true });
      await expectLinks(projectId, [cartLink]);
      await openScreenshotsPage(page, project);
      await expectListed(page, ["Basket", "Checkout"]);
      await expectCoverage(page, 1, 2);
      const reopened = await openEditMode(page, "Checkout");
      await vi.waitFor(async () => expect(await boxes(reopened).count()).toBe(1), SAVED);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey query.screenshot.branch
  it(
    "matches a branch's screenshot to the branch's strings, and leaves main as it is",
    async () => {
      const { page, project } = await provision();
      const { projectId } = project;
      await createBranch(page, project, BRANCH);
      await openScreenshotsPage(page, project, BRANCH);
      await uploadAndMatch(page, projectId, [screenshotOf("Checkout", [CART_LINE, PAY_LINE])]);
      const onBranch = { branch: BRANCH };
      await expectLinks(projectId, [
        link("checkout.cart", "auto", around(CART_LINE.at), onBranch),
        link("checkout.pay", "auto", around(PAY_LINE.at), onBranch),
      ]);
      const dialog = await openEditMode(page, "Checkout");
      await button(dialog, editMessages.acceptLabel, { key: "checkout.cart" }).click({
        timeout: UI_TIMEOUT_MS,
      });
      await expectLinks(projectId, [
        link("checkout.cart", "manual", around(CART_LINE.at), onBranch),
        link("checkout.pay", "auto", around(PAY_LINE.at), onBranch),
      ]);
      await closeEditMode(dialog);
      await expectCoverage(page, 1, 4);

      await openScreenshotsPage(page, project);
      await expectListed(page, []);
      await expectCoverage(page, 0, 4);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey query.screenshot.roles
  it(
    "lets a member look at the boxes, but not change them",
    async () => {
      const { page, owner, project, file } = await provision();
      const { projectId } = project;
      await openScreenshotsPage(page, project);
      await uploadAndMatch(page, projectId, [screenshotOf("Checkout", [CART_LINE])]);
      const saved = [link("checkout.cart", "auto", around(CART_LINE.at))];
      await expectLinks(projectId, saved);

      await signInMember(page, owner, "member");
      await openScreenshotsPage(page, project);
      const dialog = await openDialog(
        page,
        button(card(page, "Checkout"), messages.openEditMode, { name: "Checkout" }),
        "Checkout",
      );
      await dialog
        .getByText(uiText(editMessages.readOnlyHint), { exact: true })
        .waitFor({ timeout: UI_TIMEOUT_MS });
      await boxes(dialog, "auto").waitFor({ timeout: UI_TIMEOUT_MS });
      const key = "checkout.cart";
      expect(await button(dialog, editMessages.acceptLabel, { key }).count()).toBe(0);
      expect(await button(dialog, editMessages.rejectLabel, { key }).count()).toBe(0);
      expect(await button(dialog, editMessages.addTitle).count()).toBe(0);
      expect(await button(dialog, editMessages.replaceImage).count()).toBe(0);
      await dragOnImage(page, dialog, [25, 13], [55, 55]);
      await dragOnImage(page, dialog, [60, 60], [80, 80]);
      expect(await dialog.getByTestId("image-lightbox-draft-marker").count()).toBe(0);

      const { base, headers } = await openContentEditorWithAuth(page, project, file.sourcePath);
      const [binding] = await db
        .select({ id: bindings.id, screenshotId: bindings.screenshotId })
        .from(bindings)
        .where(eq(bindings.projectId, projectId));
      const one = `${base}/files/detail/cat/visual-context/screenshots/${binding!.screenshotId}`;
      const requests = [
        { method: "POST", url: `${one}/match`, data: {} },
        {
          method: "PATCH",
          url: `${one}/bindings/${binding!.id}`,
          data: { marker: { left: 1, top: 1, width: 5, height: 5 } },
        },
        { method: "POST", url: `${one}/bindings/${binding!.id}/accept` },
        {
          method: "POST",
          url: `${one}/replacement`,
          data: { filename: "new.png", contentType: "image/png", byteSize: 100 },
        },
      ];
      for (const { method, url, data } of requests) {
        const response = await page.request.fetch(url, { method, headers, data });
        expect(response.status(), `${method} ${url}`).toBe(403);
        expect(await response.json()).toMatchObject({ error: "forbidden" });
      }
      expect(await readLinks(projectId)).toEqual(saved);
    },
    TEST_TIMEOUT_MS,
  );
});
