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
 * HL-1648: HTML previews of whole screens, uploaded by hand on the Screenshots page.
 *
 * A bundle names the string of each element it marks. The editor then shows the page with the
 * translation in place, next to the string. How the bundle's HTML is cleaned is tested in Go.
 */
import { and, asc, eq } from "drizzle-orm";
import type { Page } from "playwright";
import type { MessageDescriptor } from "react-intl";
import { describe, expect, it, vi } from "vite-plus/test";

import { capturesMessages as messages } from "@/packages/screenshots/managing-captures/captures.messages";
import { screenshotsPageMessages as pageMessages } from "@/packages/screenshots/managing-screenshots/screenshots-page.messages";
import { contentEditorHtmlPreviewMessages as previewMessages } from "@/packages/content-editor/previewing-strings/html-preview.messages";
import { fileProgressTextMessages } from "@/components/ui/file-progress-text.messages";
import { db, schema } from "@/lib/database/client";

import { waitForDone } from "../helpers/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { getE2ePage, loginAsAdmin, useE2eBrowser, waitForSettledPage } from "../fixtures/browser";
import {
  editorRow,
  openContentEditor,
  openContentEditorWithAuth,
  openRow,
  provisionEditorFixture,
  readTranslations,
  signInMember,
  typeTranslation,
} from "../helpers/content-editor-fixture";
import { openPanel } from "../helpers/editor-actions";
import { previewBundle, type PreviewNode } from "../helpers/preview-bundle";
import {
  button,
  card,
  chooseCardAction,
  clearUploads,
  expectDetails,
  openDetails,
  openScreenshotsPage,
  pickFiles,
  type UploadFile,
  uploadQueue,
} from "../helpers/screenshot-fixture";
import { uiPattern, uiText } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 300_000;
const UI_TIMEOUT_MS = 30_000;

const CART = {
  key: "checkout.cart",
  sourceText: "Your cart",
  text: "Votre panier",
  status: "draft",
} as const;
const PAY = { key: "checkout.pay", sourceText: "Pay now" };
const CART_NODE: PreviewNode = { id: "cart", key: CART.key, text: CART.sourceText };
const PAY_NODE: PreviewNode = { id: "pay", key: PAY.key, text: PAY.sourceText };
const CHECKOUT = { screenId: "checkout", title: "Checkout page" };

const {
  projectVisualContextAssetRevisions: revisions,
  projectVisualContextCaptures: captures,
  projectVisualContextOccurrences: occurrences,
} = schema;

/** An administrator, signed in, and a project of theirs with two strings and one translation. */
async function provision() {
  const page = getE2ePage();
  await page.context().clearCookies();
  const owner = await loginAsAdmin(page);
  const { project, file } = await provisionEditorFixture(owner, [CART, PAY]);
  return { page, owner, project, file };
}

const UPLOADED = uiPattern(fileProgressTextMessages.done);

/** Waits until the list of uploads says this about the file, then closes the list. */
async function expectOutcome(page: Page, file: UploadFile, outcome: string | RegExp) {
  const queue = uploadQueue(page);
  const row = queue.getByRole("listitem").filter({ hasText: file.name });
  await row.getByText(outcome).first().waitFor({ timeout: UI_TIMEOUT_MS });
  const said = await row.innerText();
  await clearUploads(queue);
  return said;
}

async function upload(page: Page, file: UploadFile, outcome: string | RegExp = UPLOADED) {
  await pickFiles(page, [file]);
  return expectOutcome(page, file, outcome);
}

/** Replaces the open size of the checkout page with this file. */
async function replace(page: Page, file: UploadFile, outcome: string | RegExp = UPLOADED) {
  const details = await openDetails(page, CHECKOUT.title);
  await button(details, pageMessages.panelReplace).click({ timeout: UI_TIMEOUT_MS });
  const dialog = page.getByRole("dialog", {
    name: uiText(messages.replaceTitle, { name: CHECKOUT.title }),
  });
  await dialog.locator('input[type="file"]').setInputFiles(file);
  return expectOutcome(page, file, outcome);
}

/** Every revision of the project's previews, oldest first, and the strings each one shows. */
async function savedRevisions(projectId: string) {
  const rows = await db
    .select({
      id: revisions.id,
      revision: revisions.revision,
      status: revisions.status,
      problems: revisions.validationProblems,
      page: revisions.previewObjectKey,
    })
    .from(revisions)
    .where(eq(revisions.projectId, projectId))
    .orderBy(asc(revisions.revision));
  return Promise.all(
    rows.map(async ({ id, problems, page, ...row }) => {
      const strings = await db
        .select({ keyId: occurrences.translationKeyId })
        .from(occurrences)
        .where(and(eq(occurrences.projectId, projectId), eq(occurrences.revisionId, id)))
        .orderBy(asc(occurrences.position));
      return {
        ...row,
        hasPage: page !== null,
        problems: ((problems ?? []) as { code: string }[]).map(({ code }) => code),
        strings: strings.map(({ keyId }) => keyId),
      };
    }),
  );
}

/** Opens the string of this row in the editor, and returns its preview's page. */
async function openPreview(page: Page, sourceText: string) {
  const row = editorRow(page, sourceText);
  await row.waitFor({ timeout: UI_TIMEOUT_MS });
  await waitForSettledPage(page);
  // The editor opens the first row by itself, and a member's open row still has its button.
  if ((await row.getAttribute("data-focused")) === null) await openRow(row);
  await openPanel(page, "visual");
  const preview = page.getByTestId("content-editor-html-preview");
  await preview.waitFor({ timeout: UI_TIMEOUT_MS });
  return { preview, frame: preview.frameLocator("iframe") };
}

const node = (frame: ReturnType<Page["frameLocator"]>, id: string) =>
  frame.locator(`[data-hl-node="${id}"]`);

async function expectNodeText(
  frame: ReturnType<Page["frameLocator"]>,
  id: string,
  expected: string,
) {
  await vi.waitFor(async () => expect(await node(frame, id).textContent()).toBe(expected), {
    timeout: UI_TIMEOUT_MS,
    interval: 250,
  });
}

describe("HTML previews", () => {
  useE2eBrowser();

  // @journey query.screenshot.html
  // @journey query.screenshot.html.live
  it(
    "shows an uploaded screen next to its strings, with the translation in place",
    async () => {
      const { page, project, file } = await provision();
      await openScreenshotsPage(page, project);
      await page.getByText(uiText(pageMessages.emptyTitle), { exact: true }).waitFor();
      await upload(page, await previewBundle({ ...CHECKOUT, nodes: [CART_NODE, PAY_NODE] }));
      await expectDetails(page, CHECKOUT.title, { version: 1, strings: 2 });
      expect(await savedRevisions(project.projectId)).toEqual([
        {
          revision: 1,
          status: "ready",
          hasPage: true,
          problems: [],
          strings: [file.keyIds[CART.key], file.keyIds[PAY.key]],
        },
      ]);

      await openContentEditor(page, project, file.sourcePath);
      const { preview, frame } = await openPreview(page, CART.sourceText);
      await expectNodeText(frame, "cart", CART.text);
      // Nobody has translated the other string yet, so the page keeps its source text.
      await expectNodeText(frame, "pay", PAY.sourceText);

      // The page follows what a translator types, before it is saved.
      await typeTranslation(page, editorRow(page, PAY.sourceText), "Payer maintenant");
      await expectNodeText(frame, "pay", "Payer maintenant");
      await preview
        .getByRole("radio", { name: uiText(previewMessages.showSource), exact: true })
        .click();
      await expectNodeText(frame, "cart", CART.sourceText);
      await expectNodeText(frame, "pay", PAY.sourceText);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey query.screenshot.html.fit
  // @journey query.screenshot.html.live
  it(
    "says while typing whether the translation still fits where the screen shows it",
    async () => {
      const { page, project, file } = await provision();
      await openScreenshotsPage(page, project);
      await upload(
        page,
        await previewBundle({
          ...CHECKOUT,
          nodes: [PAY_NODE],
          // A button that is wide enough for the source text and cuts what is longer.
          editHtml: (html) =>
            html.replace(
              '<p data-hl-node="pay"',
              '<p style="width: 100px; overflow: hidden; white-space: nowrap; font: 16px sans-serif" data-hl-node="pay"',
            ),
        }),
      );
      const viewport = "320×480";
      await openContentEditor(page, project, file.sourcePath);
      const { preview, frame } = await openPreview(page, PAY.sourceText);
      const says = (message: MessageDescriptor) =>
        preview
          .getByText(uiText(message, { count: 1, title: CHECKOUT.title, viewport }), {
            exact: true,
          })
          .waitFor({ timeout: UI_TIMEOUT_MS });

      const row = editorRow(page, PAY.sourceText);
      const long = "Payer votre commande maintenant";
      await typeTranslation(page, row, long);
      await expectNodeText(frame, "pay", long);
      await says(previewMessages.layoutClipped);

      await typeTranslation(page, row, "Payer");
      await expectNodeText(frame, "pay", "Payer");
      await says(previewMessages.layoutFits);
      // Nobody had to save to find out.
      expect(await readTranslations(project.projectId)).not.toHaveProperty(PAY.key);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey query.screenshot.html > query.screenshot.html.replace
  it(
    "replaces a screen with a new revision, and deletes it",
    async () => {
      const { page, project, file } = await provision();
      await openScreenshotsPage(page, project);
      await upload(page, await previewBundle({ ...CHECKOUT, nodes: [CART_NODE] }));
      await expectDetails(page, CHECKOUT.title, { version: 1, strings: 1 });

      // A capture of another size is another screen, not a new version of this one.
      await replace(
        page,
        await previewBundle({
          ...CHECKOUT,
          nodes: [CART_NODE],
          viewport: { width: 1280, height: 720 },
        }),
        uiText(messages.errorMismatch),
      );
      const next = { ...PAY_NODE, text: "Pay for everything now" };
      await replace(page, await previewBundle({ ...CHECKOUT, nodes: [CART_NODE, next] }));
      await expectDetails(page, CHECKOUT.title, { version: 2, strings: 2 });
      const saved = await savedRevisions(project.projectId);
      expect(saved.map(({ revision, status }) => ({ revision, status }))).toEqual([
        { revision: 1, status: "ready" },
        { revision: 2, status: "ready" },
      ]);
      await openContentEditor(page, project, file.sourcePath);
      const { frame } = await openPreview(page, PAY.sourceText);
      await expectNodeText(frame, "cart", CART.text);

      await openScreenshotsPage(page, project);
      await chooseCardAction(page, CHECKOUT.title, pageMessages.deleteOne);
      const dialog = page.getByRole("alertdialog", {
        name: uiText(pageMessages.deleteTitle, { count: 1 }),
      });
      await button(dialog, pageMessages.deleteConfirm, { count: 1 }).click({
        timeout: UI_TIMEOUT_MS,
      });
      await waitForDone(page, doneMarkMessages.deleted);
      await card(page, CHECKOUT.title).waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
      expect(await savedRevisions(project.projectId)).toEqual([]);
      await openContentEditor(page, project, file.sourcePath);
      await openRow(editorRow(page, PAY.sourceText));
      await openPanel(page, "visual");
      expect(await page.getByTestId("content-editor-html-preview").count()).toBe(0);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey query.screenshot.html > query.screenshot.html.refused
  it(
    "says what is wrong with a refused bundle, and keeps the last working revision",
    async () => {
      const { page, project, file } = await provision();
      await openScreenshotsPage(page, project);

      const text = { name: "notes.zip", mimeType: "application/zip", buffer: Buffer.from("hello") };
      await upload(page, text, uiText(messages.errorNotBundle));
      expect(await savedRevisions(project.projectId)).toEqual([]);

      await upload(page, await previewBundle({ ...CHECKOUT, nodes: [CART_NODE] }));
      await expectDetails(page, CHECKOUT.title, { version: 1, strings: 1 });
      // The manifest names an element that the page does not have.
      const broken = await previewBundle({
        ...CHECKOUT,
        nodes: [CART_NODE, PAY_NODE],
        editHtml: (html) => html.replace(`data-hl-node="${PAY_NODE.id}"`, ""),
      });
      const said = await replace(page, broken, uiText(messages.errorInvalid));
      const details = await openDetails(page, CHECKOUT.title);
      await details
        .getByText(uiText(messages.failureTitle), { exact: true })
        .waitFor({ timeout: UI_TIMEOUT_MS });
      await details.getByText(uiText(messages.failureKeepsPrevious, { revision: 1 })).waitFor();
      // Both the details and the list of uploads name the element.
      expect(await details.innerText()).toContain(PAY_NODE.id);
      expect(said.replaceAll(broken.name, "")).toContain(PAY_NODE.id);
      await expectDetails(page, CHECKOUT.title, { version: 1, strings: 1 });
      const saved = await savedRevisions(project.projectId);
      expect(saved).toMatchObject([
        { revision: 1, status: "ready", problems: [] },
        { revision: 2, status: "upload_pending", hasPage: false, problems: ["node_missing"] },
      ]);
      await openContentEditor(page, project, file.sourcePath);
      const { frame } = await openPreview(page, CART.sourceText);
      await expectNodeText(frame, "cart", CART.text);

      // A repaired bundle clears the warning. The refused one keeps its number.
      await openScreenshotsPage(page, project);
      await replace(page, await previewBundle({ ...CHECKOUT, nodes: [CART_NODE, PAY_NODE] }));
      await expectDetails(page, CHECKOUT.title, { version: 3, strings: 2 });
      await details.getByText(uiText(messages.failureTitle), { exact: true }).waitFor({
        state: "hidden",
        timeout: UI_TIMEOUT_MS,
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey query.screenshot.html > query.screenshot.html.bind
  it(
    "asks for the string of an element whose key the project does not have",
    async () => {
      const { page, project, file } = await provision();
      await openScreenshotsPage(page, project);
      const old: PreviewNode = { id: "pay", key: "old.pay.key", text: PAY.sourceText };
      await upload(
        page,
        await previewBundle({ ...CHECKOUT, nodes: [CART_NODE, old] }),
        uiText(pageMessages.needStrings, { count: 1 }),
      );
      await expectDetails(page, CHECKOUT.title, { version: 1, strings: 1 });

      await button(await openDetails(page, CHECKOUT.title), pageMessages.panelChoose).click({
        timeout: UI_TIMEOUT_MS,
      });
      const dialog = page.getByRole("dialog", {
        name: uiText(messages.bindingsTitle, { name: CHECKOUT.title }),
      });
      const row = dialog.getByRole("listitem").filter({ hasText: old.key });
      await row
        .getByRole("searchbox", { name: uiText(messages.searchStrings) })
        .fill(PAY.key, { timeout: UI_TIMEOUT_MS });
      await button(row, messages.bind).click({ timeout: UI_TIMEOUT_MS });
      await button(row, messages.unbind).waitFor({ timeout: UI_TIMEOUT_MS });
      await button(dialog, messages.close).first().click();
      await expectDetails(page, CHECKOUT.title, { version: 1, strings: 2 });

      await openContentEditor(page, project, file.sourcePath);
      const { frame } = await openPreview(page, PAY.sourceText);
      await typeTranslation(page, editorRow(page, PAY.sourceText), "Payer");
      await expectNodeText(frame, "pay", "Payer");
    },
    TEST_TIMEOUT_MS,
  );

  // @journey query.screenshot.html > query.screenshot.html.roles
  it(
    "lets a member look at previews, but not add, replace or delete them",
    async () => {
      const { page, owner, project, file } = await provision();
      await openScreenshotsPage(page, project);
      await upload(page, await previewBundle({ ...CHECKOUT, nodes: [CART_NODE] }));
      const before = await savedRevisions(project.projectId);

      await signInMember(page, owner, "member");
      await openScreenshotsPage(page, project);
      await expectDetails(page, CHECKOUT.title, { version: 1, strings: 1 });
      const details = await openDetails(page, CHECKOUT.title);
      expect(await button(page, pageMessages.uploadButton).count()).toBe(0);
      expect(await page.locator('input[type="file"]').count()).toBe(0);
      expect(await button(details, pageMessages.panelReplace).count()).toBe(0);
      expect(await button(details, pageMessages.panelChange).count()).toBe(0);
      await button(card(page, CHECKOUT.title), pageMessages.actionsFor, {
        name: CHECKOUT.title,
      }).click();
      const item = (message: MessageDescriptor) =>
        page.getByRole("menuitem", { name: uiText(message), exact: true });
      await item(pageMessages.openDetails).waitFor({ timeout: UI_TIMEOUT_MS });
      expect(await item(pageMessages.deleteOne).count()).toBe(0);
      await page.keyboard.press("Escape");

      const { base, headers } = await openContentEditorWithAuth(page, project, file.sourcePath);
      const { frame } = await openPreview(page, CART.sourceText);
      await expectNodeText(frame, "cart", CART.text);

      const [capture] = await db
        .select({ id: captures.id })
        .from(captures)
        .where(eq(captures.projectId, project.projectId));
      const [revision] = await db
        .select({ id: revisions.id })
        .from(revisions)
        .where(eq(revisions.projectId, project.projectId));
      const all = `${base}/files/detail/cat/visual-context/captures`;
      const attempts = [
        {
          method: "POST",
          url: `${all}/revisions`,
          data: {
            source: "upload",
            sourceInstance: "manual",
            screenId: "other",
            locale: "en-US",
            viewport: { width: 320, height: 480 },
            variant: "default",
            asset: {
              mediaType: "html",
              contentType: "application/zip",
              contentSha256: "0".repeat(64),
              byteSize: 100,
            },
            occurrences: [{ key: CART.key, nodeId: "cart" }],
          },
        },
        {
          method: "PUT",
          url: `${all}/revisions/${revision!.id}/bindings`,
          data: { nodeId: "cart", translationKeyId: null },
        },
        { method: "DELETE", url: `${all}/${capture!.id}` },
      ];
      for (const { method, url, data } of attempts) {
        const response = await page.request.fetch(url, { method, headers, data });
        expect(response.status(), `${method} ${url}`).toBe(403);
      }
      expect(await savedRevisions(project.projectId)).toEqual(before);
    },
    TEST_TIMEOUT_MS,
  );
});
