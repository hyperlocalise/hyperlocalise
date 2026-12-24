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
 * HL-1372: Storybook stories as previews in the editor, from `hl previews storybook` in CI to a
 * translator who has no access to that Storybook. `storybook-addon.e2e.ts` tests what the addon
 * tells the CLI, and `html-previews.e2e.ts` what the Screenshots page does with a preview.
 */
import { createRequire } from "node:module";

import { and, asc, eq, isNull } from "drizzle-orm";
import { chromium, type Page } from "playwright";
import type { MessageDescriptor } from "react-intl";
import { beforeAll, describe, expect, it, vi } from "vite-plus/test";

import { contentEditorHtmlPreviewMessages as previewMessages } from "@/components/content-editor/intelligence/content-editor-html-preview.messages";
import { db, schema } from "@/lib/database/client";

import { getE2ePage, loginAsAdmin, useE2eBrowser, waitForSettledPage } from "../fixtures/browser";
import {
  approveTranslation,
  contentEditorUrl,
  editorRow,
  openContentEditor,
  openRow,
  provisionEditorFixture,
  readTranslations,
  SAVED,
  typeTranslation,
} from "../helpers/content-editor-fixture";
import { openPanel } from "../helpers/editor-actions";
import {
  CHECKOUT,
  CLI_INSTALL_TIMEOUT_MS,
  createHlWorkspace,
  type HlWorkspace,
  installHl,
} from "../helpers/hl-cli";
import type { NativeProjectFixture } from "../helpers/issue-sheet-fixture";
import { createBranch } from "../helpers/project-branches";
import { createApiKey } from "../helpers/public-api";
import { type Story, storybookFiles } from "../helpers/storybook-canvas";
import { uiText } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 300_000;
const UI_TIMEOUT_MS = 30_000;

const PAY = { key: "checkout.pay", sourceText: "Pay now" };
const HELP = { key: "checkout.help", sourceText: "Need help?" };
const TERMS = { key: "checkout.terms", sourceText: "Read our terms" };
const STRINGS = [PAY, HELP, TERMS];
const MOBILE = { width: 375, height: 300 };
const DESKTOP = { width: 1280, height: 300 };
const LOGO = "logo.svg";
/** Room for the source text, and not for a long translation. */
const NARROW = "width: 90px; overflow: hidden; white-space: nowrap; font: 16px sans-serif";

const CART = "checkout-cart--default";
const RECEIPT = "checkout-receipt--default";

/** Two stories that share a string, and one screen that shows it twice. */
function checkoutStories(sourcePath: string): Record<string, Story> {
  const hyperlocalise = { viewports: [MOBILE, DESKTOP], sourcePath };
  return {
    [CART]: {
      title: "Checkout/Cart",
      name: "Default",
      hyperlocalise,
      html: `<img src="./${LOGO}" alt="" width="40" height="40">
        <div data-i18n-key="${PAY.key}" style="${NARROW}">${PAY.sourceText}</div>
        <div data-i18n-key="${PAY.key}" style="font: 16px sans-serif">${PAY.sourceText}</div>`,
    },
    [RECEIPT]: {
      title: "Checkout/Receipt",
      name: "Default",
      hyperlocalise,
      html: `<p data-i18n-key="${HELP.key}">${HELP.sourceText}</p>
        <p data-i18n-key="${PAY.key}">${PAY.sourceText}</p>
        <p data-i18n-key="${TERMS.key}">Read <b>our</b> <i>terms</i></p>`,
    },
  };
}

type Report = {
  results: { storyId: string; action: string; code?: string }[];
} & Record<"uploaded" | "unchanged" | "failed", number>;

const { projectVisualContextAssetRevisions: revisions, projectVisualContextCaptures: captures } =
  schema;

/** An administrator, signed in, a project of theirs with one file, and a key with every scope. */
async function provision() {
  const page = getE2ePage();
  await page.context().clearCookies();
  const owner = await loginAsAdmin(page);
  const { project, file } = await provisionEditorFixture(owner, STRINGS);
  const { secret } = await createApiKey(page, owner);
  return { page, project, file, secret };
}

async function writeStorybook(workspace: HlWorkspace, stories: Record<string, Story>) {
  for (const [path, content] of Object.entries(await storybookFiles(stories))) {
    await workspace.write(`storybook-static/${path}`, content);
  }
}

/** Runs `run` in a repository with a built Storybook and Playwright, as a CI job has them. */
async function inRepository(
  project: NativeProjectFixture,
  stories: Record<string, Story>,
  run: (workspace: HlWorkspace) => Promise<void>,
) {
  const playwright = createRequire(import.meta.url).resolve("playwright");
  const workspace = await createHlWorkspace(CHECKOUT, project, {
    "node_modules/playwright/index.js": `module.exports = require(${JSON.stringify(playwright)});`,
    [`storybook-static/${LOGO}`]:
      '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><rect width="40" height="40" fill="teal"/></svg>',
  });
  try {
    await writeStorybook(workspace, stories);
    await run(workspace);
  } finally {
    await workspace.remove();
  }
}

/** Captures the stories and uploads them. Storybook is served only while this runs. */
async function uploadStories(workspace: HlWorkspace, secret: string, args: string[] = []) {
  const { exitCode, stdout, stderr } = await workspace.run(secret, [
    "previews",
    "storybook",
    "--static-dir",
    "storybook-static",
    "--browser-path",
    chromium.executablePath(),
    "--upload",
    "--output",
    "json",
    ...args,
  ]);
  expect(stdout, stderr).not.toBe("");
  return { exitCode, report: JSON.parse(stdout) as Report };
}

/** Every saved version of the project's captures: the story, its width and the version's number. */
async function readRevisions(projectId: string, branchId: string | null = null) {
  const rows = await db
    .select({
      screenId: captures.screenId,
      width: captures.viewportWidth,
      revision: revisions.revision,
    })
    .from(revisions)
    .innerJoin(captures, eq(captures.id, revisions.captureId))
    .where(
      and(
        eq(captures.projectId, projectId),
        branchId ? eq(captures.branchId, branchId) : isNull(captures.branchId),
      ),
    )
    .orderBy(asc(captures.screenId), asc(captures.viewportWidth), asc(revisions.revision));
  return rows.map(({ screenId, width, revision }) => `${screenId} ${width} v${revision}`);
}

/** Opens a string in the editor, and returns its preview. */
async function openPreview(page: Page, sourceText: string) {
  const row = editorRow(page, sourceText);
  await row.waitFor({ timeout: UI_TIMEOUT_MS });
  await waitForSettledPage(page);
  // The editor opens the first row by itself.
  if ((await row.getAttribute("data-focused")) === null) await openRow(row);
  await openPanel(page, "visual");
  const preview = page.getByTestId("content-editor-html-preview");
  await preview.waitFor({ timeout: UI_TIMEOUT_MS });
  return { row, preview, frame: preview.frameLocator("iframe") };
}

/** Chooses a story in the preview's list of screens. */
async function chooseScreen(page: Page, title: string) {
  await page.getByRole("combobox", { name: uiText(previewMessages.screenLabel) }).click();
  await page.getByRole("option", { name: title, exact: true }).click({ timeout: UI_TIMEOUT_MS });
}

describe("Storybook previews from CI", () => {
  useE2eBrowser();

  beforeAll(() => installHl(CHECKOUT), CLI_INSTALL_TIMEOUT_MS);

  // @journey query.screenshot.html > query.screenshot.html.storybook > query.screenshot.html.storybook.editor
  it(
    "shows a captured story while typing, with Storybook gone",
    async () => {
      const { page, project, file, secret } = await provision();
      await inRepository(project, checkoutStories(file.sourcePath), async (workspace) => {
        const { exitCode, report } = await uploadStories(workspace, secret);
        expect(report).toMatchObject({ uploaded: 4, unchanged: 0, failed: 0 });
        expect(exitCode).toBe(0);
      });

      const requested: string[] = [];
      page.on("request", (request) => requested.push(new URL(request.url()).pathname));
      await openContentEditor(page, project, file.sourcePath);
      const { row, preview, frame } = await openPreview(page, PAY.sourceText);
      const title = "Checkout/Cart/Default";
      await chooseScreen(page, title);
      const viewport = `${MOBILE.width}×${MOBILE.height}`;
      const says = (message: MessageDescriptor, count: number) =>
        preview
          .getByText(uiText(message, { count, title, viewport }), { exact: true })
          .waitFor({ timeout: UI_TIMEOUT_MS });
      const places = frame.locator("[data-hl-node]");
      const expectText = (text: string) =>
        vi.waitFor(async () => expect(await places.allTextContents()).toEqual([text, text]), {
          timeout: UI_TIMEOUT_MS,
          interval: 250,
        });

      // The story shows the string twice, and only one place is too narrow.
      const long = "Payer votre commande maintenant";
      await typeTranslation(page, row, long);
      await expectText(long);
      await says(previewMessages.layoutClipped, 1);
      await typeTranslation(page, row, "Payer");
      await expectText("Payer");
      await says(previewMessages.layoutFits, 2);
      expect(await readTranslations(project.projectId)).toEqual({});

      const logo = frame.locator("img");
      expect(await logo.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBe(40);
      expect(requested.filter((path) => /logo\.svg|iframe\.html|index\.json/.test(path))).toEqual(
        [],
      );

      // The other sizes and stories show what was typed too.
      await preview
        .getByRole("button", { name: `${DESKTOP.width}×${DESKTOP.height}`, exact: true })
        .click();
      await expectText("Payer");
      await chooseScreen(page, "Checkout/Receipt/Default");
      await vi.waitFor(async () => expect(await places.allTextContents()).toContain("Payer"), {
        timeout: UI_TIMEOUT_MS,
        interval: 250,
      });
      await approveTranslation(row);
      await vi.waitFor(
        async () =>
          expect(await readTranslations(project.projectId)).toEqual({
            [PAY.key]: { text: "Payer", status: "approved" },
          }),
        SAVED,
      );

      // The page has this string in several pieces, which typing cannot replace.
      const split = await openPreview(page, TERMS.sourceText);
      await split.preview
        .getByText(uiText(previewMessages.unsupportedRichText))
        .waitFor({ timeout: UI_TIMEOUT_MS });
      const screenshot = split.preview.getByRole("img", {
        name: uiText(previewMessages.screenshotAlt, { title: "Checkout/Receipt/Default" }),
      });
      await screenshot.waitFor({ timeout: UI_TIMEOUT_MS });
      await typeTranslation(page, split.row, "Lisez nos conditions");
      await approveTranslation(split.row);
      await vi.waitFor(
        async () =>
          expect((await readTranslations(project.projectId))[TERMS.key]).toEqual({
            text: "Lisez nos conditions",
            status: "approved",
          }),
        SAVED,
      );
    },
    TEST_TIMEOUT_MS,
  );

  // @journey query.screenshot.html > query.screenshot.html.storybook > query.screenshot.html.storybook.changed
  it(
    "uploads only the stories that changed, and keeps the last preview of one that fails",
    async () => {
      const { page, project, file, secret } = await provision();
      const stories = checkoutStories(file.sourcePath);
      await inRepository(project, stories, async (workspace) => {
        await uploadStories(workspace, secret);
        const first = [
          `${CART} ${MOBILE.width} v1`,
          `${CART} ${DESKTOP.width} v1`,
          `${RECEIPT} ${MOBILE.width} v1`,
          `${RECEIPT} ${DESKTOP.width} v1`,
        ];
        expect(await readRevisions(project.projectId)).toEqual(first);

        const again = await uploadStories(workspace, secret);
        expect(again.report).toMatchObject({ uploaded: 0, unchanged: 4, failed: 0 });
        expect(await readRevisions(project.projectId)).toEqual(first);

        const changed = { ...stories[RECEIPT]!, html: `${stories[RECEIPT]!.html}<p>Thanks</p>` };
        await writeStorybook(workspace, { ...stories, [RECEIPT]: changed });
        const next = await uploadStories(workspace, secret);
        expect(next.report).toMatchObject({ uploaded: 2, unchanged: 2, failed: 0 });
        const second = [
          ...first.slice(0, 2),
          `${RECEIPT} ${MOBILE.width} v1`,
          `${RECEIPT} ${MOBILE.width} v2`,
          `${RECEIPT} ${DESKTOP.width} v1`,
          `${RECEIPT} ${DESKTOP.width} v2`,
        ];
        expect(await readRevisions(project.projectId)).toEqual(second);

        // CI fails, and says which story to repair. The other story still goes through.
        await writeStorybook(workspace, {
          ...stories,
          [RECEIPT]: { ...changed, throws: "No receipt" },
        });
        const failed = await uploadStories(workspace, secret);
        expect(failed.exitCode).toBe(1);
        expect(failed.report).toMatchObject({ uploaded: 0, unchanged: 2, failed: 1 });
        expect(failed.report.results.filter(({ action }) => action === "failed")).toMatchObject([
          { storyId: RECEIPT, code: "story_failed" },
        ]);
        expect(await readRevisions(project.projectId)).toEqual(second);
      });

      await openContentEditor(page, project, file.sourcePath);
      const { frame } = await openPreview(page, HELP.sourceText);
      await frame.getByText("Thanks").waitFor({ timeout: UI_TIMEOUT_MS });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey query.screenshot.html > query.screenshot.html.storybook > query.screenshot.html.storybook.branch
  it(
    "keeps the previews of a version branch apart from those of main",
    async () => {
      const { page, project, file, secret } = await provision();
      const branch = "new-checkout";
      await createBranch(page, project, branch);
      const [saved] = await db
        .select({ id: schema.projectBranches.id })
        .from(schema.projectBranches)
        .where(
          and(
            eq(schema.projectBranches.projectId, project.projectId),
            eq(schema.projectBranches.name, branch),
          ),
        );
      const stories = checkoutStories(file.sourcePath);
      const cart = { [CART]: stories[CART]! };
      await inRepository(project, cart, async (workspace) => {
        await uploadStories(workspace, secret);
        const onMain = await readRevisions(project.projectId);
        expect(onMain).toEqual([`${CART} ${MOBILE.width} v1`, `${CART} ${DESKTOP.width} v1`]);

        await writeStorybook(workspace, {
          [CART]: { ...cart[CART]!, html: `${cart[CART]!.html}<p>New checkout</p>` },
        });
        const onBranch = await uploadStories(workspace, secret, ["--branch", branch]);
        expect(onBranch.report).toMatchObject({ uploaded: 2, unchanged: 0, failed: 0 });
        expect(await readRevisions(project.projectId, saved!.id)).toEqual(onMain);
        expect(await readRevisions(project.projectId)).toEqual(onMain);
      });

      await openContentEditor(page, project, file.sourcePath);
      const main = await openPreview(page, PAY.sourceText);
      await main.frame.locator("[data-hl-node]").first().waitFor({ timeout: UI_TIMEOUT_MS });
      expect(await main.frame.getByText("New checkout").count()).toBe(0);
      await page.goto(contentEditorUrl(project, file.sourcePath, branch));
      const other = await openPreview(page, PAY.sourceText);
      await other.frame.getByText("New checkout").waitFor({ timeout: UI_TIMEOUT_MS });
    },
    TEST_TIMEOUT_MS,
  );
});
