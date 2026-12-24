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
 * The Storybook addon against our API. The addon calls no API itself: it tells a capture runner
 * which strings a story shows, and at which sizes. So this runs the addon in the browser, captures
 * what it reports as HTML preview bundles, and uploads them. `html-previews.e2e.ts` tests what the
 * Screenshots page and the editor do with a bundle.
 */
import { asc, eq } from "drizzle-orm";
import { describe, expect, it } from "vite-plus/test";

import { projectCapturesSectionMessages as messages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/screenshots/_components/project-captures-section.messages";
import { db, schema } from "@/lib/database/client";

import {
  storyCanvasUrl,
  waitForStorySettings,
  waitForStoryState,
} from "../../../../storybook-addon/src/runner";
import { getE2ePage, loginAsAdmin, useE2eBrowser } from "../fixtures/browser";
import { provisionEditorFixture } from "../helpers/content-editor-fixture";
import { previewBundle } from "../helpers/preview-bundle";
import { button, openScreenshotsPage, type UploadFile } from "../helpers/screenshot-fixture";
import { serveStorybook, STORYBOOK_URL, storyNodes } from "../helpers/storybook-canvas";
import { uiText } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 300_000;
const UI_TIMEOUT_MS = 30_000;

const CART = { key: "checkout.cart", sourceText: "Your cart" };
const PAY = { key: "checkout.pay", sourceText: "Pay now" };
const CARD = `<h2 data-i18n-key="${CART.key}">${CART.sourceText}</h2>
  <p>Total: $42.00</p><button data-testid="pay">${PAY.sourceText}</button>`;

const {
  projectVisualContextAssetRevisions: revisions,
  projectVisualContextCaptures: captures,
  projectVisualContextOccurrences: occurrences,
} = schema;

describe("Storybook addon", () => {
  useE2eBrowser();

  // @journey connect.plugin.storybook
  it(
    "reports a story's strings and sizes, and its captures show up next to those strings",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const owner = await loginAsAdmin(page);
      const { project, file } = await provisionEditorFixture(owner, [CART, PAY]);
      const story = { id: "checkout-card--default", title: "Checkout/Card", name: "Default" };
      await serveStorybook(page, {
        [story.id]: {
          ...story,
          html: CARD,
          hyperlocalise: {
            viewports: [
              { width: 1280, height: 720 },
              { width: 375, height: 667 },
            ],
            sourcePath: file.sourcePath,
            bindings: { [PAY.key]: "[data-testid='pay']" },
          },
        },
      });

      await page.goto(storyCanvasUrl(STORYBOOK_URL, story.id));
      const settings = await waitForStorySettings(page, story.id);
      expect(settings).toMatchObject({ storyId: story.id, skip: false });
      expect(settings.viewports.map(({ width }) => width)).toEqual([375, 1280]);
      const nodes = await storyNodes(page, settings);
      expect(nodes.map(({ key, text }) => ({ key, sourceText: text }))).toEqual([CART, PAY]);

      const bundles: UploadFile[] = [];
      for (const { width, height } of settings.viewports) {
        const bundle = await previewBundle({
          screenId: settings.storyId,
          title: `${settings.title}/${settings.name}`,
          source: "storybook",
          viewport: { width, height: height! },
          nodes,
        });
        bundles.push({ ...bundle, name: `${width}-${bundle.name}` });
      }
      await openScreenshotsPage(page, project);
      const section = page.getByRole("region", {
        name: uiText(messages.sectionTitle),
        exact: true,
      });
      const [chooser] = await Promise.all([
        page.waitForEvent("filechooser"),
        button(section, messages.uploadButton).click(),
      ]);
      await chooser.setFiles(bundles);
      for (const { name } of bundles) {
        await section
          .getByRole("listitem")
          .filter({ hasText: name })
          .getByText(uiText(messages.uploadDone))
          .waitFor({ timeout: UI_TIMEOUT_MS });
      }
      // Both sizes are one card, with the story's name.
      const card = section
        .getByRole("article")
        .filter({ has: page.getByRole("heading", { name: "Checkout/Card/Default", exact: true }) });
      await card
        .getByText(uiText(messages.mappedKeys, { count: 2 }), { exact: true })
        .waitFor({ timeout: UI_TIMEOUT_MS });
      expect(await section.getByRole("article").count()).toBe(1);

      const linked = await db
        .select({
          screenId: captures.screenId,
          width: captures.viewportWidth,
          keyId: occurrences.translationKeyId,
        })
        .from(captures)
        .innerJoin(revisions, eq(revisions.captureId, captures.id))
        .innerJoin(occurrences, eq(occurrences.revisionId, revisions.id))
        .where(eq(captures.projectId, project.projectId))
        .orderBy(asc(captures.viewportWidth), asc(occurrences.position));
      expect(linked).toEqual(
        [375, 1280].flatMap((width) =>
          [CART, PAY].map(({ key }) => ({ screenId: story.id, width, keyId: file.keyIds[key] })),
        ),
      );
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.plugin.storybook
  it(
    "says why a story cannot be captured, and which one to skip",
    async () => {
      const page = getE2ePage();
      const story = { title: "Checkout/Card", html: CARD };
      await serveStorybook(page, {
        "card--disabled": { ...story, name: "Disabled", hyperlocalise: { disable: true } },
        "card--wrong": {
          ...story,
          name: "Wrong",
          hyperlocalise: { viewport: 375, bindings: { [PAY.key]: "button[" } },
        },
        "card--broken": { ...story, name: "Broken", throws: "No cart" },
      });
      const open = async (id: string) => {
        await page.goto(storyCanvasUrl(STORYBOOK_URL, id));
        return waitForStoryState(page, id);
      };

      expect(await open("card--disabled")).toMatchObject({
        status: "ready",
        settings: { skip: true },
      });
      expect(await open("card--wrong")).toMatchObject({
        status: "invalid",
        problems: [
          { code: "unknown_field", path: "hyperlocalise.viewport" },
          { code: "invalid_selector", path: `hyperlocalise.bindings["${PAY.key}"]` },
        ],
      });
      expect(await open("card--broken")).toMatchObject({
        status: "failed",
        error: { message: "No cart" },
      });
      await expect(waitForStorySettings(page, "card--broken")).rejects.toThrow("No cart");
    },
    TEST_TIMEOUT_MS,
  );
});
