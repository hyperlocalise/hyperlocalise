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

/** With live sync, a glossary edit shows in an editor that is already open, without a reload. */
import { describe, expect, it, vi } from "vite-plus/test";

import { WORKSPACE_HARMONIA_READS_FLAG } from "@/lib/flags/workos-flag-entities";

import { getE2ePage, loginAsAdmin, useE2eBrowser } from "../fixtures/browser";
import {
  editorRow,
  openContentEditor,
  openRow,
  provisionEditorFixture,
} from "../helpers/content-editor-fixture";
import {
  conceptCard,
  openEditorTool,
  seedEditorGlossary,
} from "../helpers/editor-glossary-tm-fixture";
import { callGoSvc, captureGoSvcAuth, goSvcOrgUrl } from "../helpers/glossary-access-fixture";
import { enableWorkspaceFlag } from "../helpers/workspace-flags";

const TEST_TIMEOUT_MS = 180_000;
const LIVE = { timeout: 20_000, interval: 250 };
const SOURCE = "Go to checkout";

describe("live glossary terms in the editor", () => {
  useE2eBrowser();

  // @journey editor.suggest.term
  it(
    "shows a term that someone adds while the string is open, and its translation",
    async () => {
      const page = getE2ePage();
      const owner = await loginAsAdmin(page);
      const { project, file } = await provisionEditorFixture(owner, [
        { key: "checkout", sourceText: SOURCE },
      ]);
      const glossary = await seedEditorGlossary(project, []);
      await enableWorkspaceFlag(owner, WORKSPACE_HARMONIA_READS_FLAG);
      const auth = await captureGoSvcAuth(page, /\/files\/detail/, () =>
        openContentEditor(page, project, file.sourcePath),
      );
      const row = editorRow(page, SOURCE);
      await openRow(row);
      await openEditorTool(page, "glossary");
      const highlighted = row.locator('mark[data-glossary-term="true"]');
      expect(await highlighted.count()).toBe(0);
      let loads = 0;
      page.on("load", () => loads++);
      // The first change is only noticed once the page follows the glossary.
      await page.waitForTimeout(5_000);

      const concepts = goSvcOrgUrl(
        auth,
        project.organizationSlug,
        "glossaries",
        glossary.id,
        "concepts",
      );
      const created = await callGoSvc(auth, "POST", concepts, { primaryTerm: "checkout" });
      expect(created.status, created.text).toBe(201);
      await vi.waitFor(
        async () => expect(await highlighted.allTextContents()).toEqual(["checkout"]),
        LIVE,
      );

      const { concept } = JSON.parse(created.text) as { concept: { id: string } };
      const added = await callGoSvc(auth, "POST", `${concepts}/${concept.id}/terms`, {
        locale: "fr-FR",
        term: "paiement",
      });
      expect(added.status, added.text).toBe(201);
      await conceptCard(page, "checkout")
        .getByText("paiement", { exact: true })
        .first()
        .waitFor({ state: "visible", timeout: LIVE.timeout });
      expect(loads).toBe(0);
    },
    TEST_TIMEOUT_MS,
  );
});
