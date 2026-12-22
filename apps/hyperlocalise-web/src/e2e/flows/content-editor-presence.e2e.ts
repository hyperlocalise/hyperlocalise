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
 * With the workspace-harmonia-reads flag on, two people in one file see each other: who is here in
 * the header, a border with a name on the string the other is in, and a warning when both edit
 * the same one (HL-1109).
 *
 * Each step leaves a picture in test-results/e2e/content-editor-live/presence. go-svc must run
 * with HARMONIA_GATEWAY_ENABLED=true.
 */
import type { Page } from "playwright";
import { describe, it } from "vite-plus/test";

import { contentEditorPresenceMessages } from "@/components/content-editor/presence/content-editor-presence.messages";
import { contentEditorWorkspaceMessages } from "@/components/content-editor/shared/content-editor.messages";
import { WORKSPACE_HARMONIA_READS_FLAG } from "@/lib/flags/workos-flag-entities";

import { getE2ePage, loginAsAdmin, useE2eBrowser } from "../fixtures/browser";
import {
  editorRow,
  openContentEditor,
  openRow,
  openSecondEditor,
  provisionEditorFixture,
  provisionFileTranslator,
  typeTranslation,
} from "../helpers/content-editor-fixture";
import { applyLayoutPreset } from "../helpers/document-fixture";
import { uiText } from "../helpers/ui-text";
import { enableWorkspaceFlag } from "../helpers/workspace-flags";

const TEST_TIMEOUT_MS = 300_000;
const LIVE = { timeout: 15_000 };
const PICTURES = "test-results/e2e/content-editor-live/presence";
const TITLE = "Your basket";
const OPEN = "Open the basket";
const PAY = "Pay now";
const TESS = "Tess Translator";

const marker = (page: Page) =>
  page.locator('[data-slot="presence-marker"]').filter({ hasText: TESS });
const picture = (page: Page, name: string) => page.screenshot({ path: `${PICTURES}/${name}.png` });

describe("two people in one file", () => {
  useE2eBrowser();

  it(
    "shows each where the other is, as they move and when they leave",
    async () => {
      const page = getE2ePage();
      const owner = await loginAsAdmin(page);
      const { project, file } = await provisionEditorFixture(owner, [
        { key: "cart.title", sourceText: TITLE, text: "Votre panier" },
        { key: "cart.open", sourceText: OPEN, text: "Ouvrir le panier" },
        { key: "cart.pay", sourceText: PAY, text: "Payer" },
      ]);
      const translator = await provisionFileTranslator(owner, project, file, {
        firstName: "Tess",
        lastName: "Translator",
      });
      await enableWorkspaceFlag(owner, WORKSPACE_HARMONIA_READS_FLAG);
      await openContentEditor(page, project, file.sourcePath);
      const { context, page: other } = await openSecondEditor(
        page,
        translator.identity,
        project,
        file.sourcePath,
      );
      const avatars = page.getByRole("button", {
        name: uiText(contentEditorPresenceMessages.inFile, { names: TESS }),
      });
      try {
        // 1. Tess is in the header, and her string has a border with her name.
        await avatars.waitFor({ state: "visible", ...LIVE });
        await openRow(editorRow(other, OPEN));
        await editorRow(page, OPEN)
          .locator('[data-slot="presence-marker"]')
          .filter({ hasText: TESS })
          .waitFor({ state: "visible", ...LIVE });
        await picture(page, "01-border-and-name");

        // 2. Both edit one string.
        await typeTranslation(other, editorRow(other, OPEN), "Voir le panier");
        await typeTranslation(page, editorRow(page, OPEN), "Regarder le panier");
        await page
          .getByRole("status")
          .filter({
            hasText: uiText(contentEditorPresenceMessages.alsoEditing, { names: TESS, count: 1 }),
          })
          .waitFor({ state: "visible", ...LIVE });
        await picture(page, "02-both-editing");
        await page.keyboard.press("ControlOrMeta+z");

        // 3. She moves on, and the border moves with her.
        await openRow(editorRow(other, PAY));
        await editorRow(page, PAY)
          .locator('[data-slot="presence-marker"]')
          .waitFor({ state: "visible", ...LIVE });
        await editorRow(page, OPEN)
          .locator('[data-slot="presence-marker"]')
          .waitFor({ state: "detached", ...LIVE });
        await picture(page, "03-moved");

        // 4. The All languages table, then the narrow queue.
        await applyLayoutPreset(page, "all-languages");
        await marker(page)
          .first()
          .waitFor({ state: "visible", ...LIVE });
        await picture(page, "04-all-languages");
        await page.setViewportSize({ width: 950, height: 960 });
        await page
          .getByRole("tab", { name: uiText(contentEditorWorkspaceMessages.tabQueue), exact: true })
          .click();
        await page
          .getByTitle(uiText(contentEditorPresenceMessages.onString, { names: TESS, count: 1 }))
          .waitFor({ state: "visible", ...LIVE });
        await picture(page, "05-narrow-queue");
      } finally {
        await context.close();
      }

      // 5. She closes the page.
      await avatars.waitFor({ state: "detached", ...LIVE });
      await picture(page, "06-left");
    },
    TEST_TIMEOUT_MS,
  );
});
