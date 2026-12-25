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
 * Find terms: the glossary page searches the linked projects' source text for terms that come back
 * often. A manager adds or ignores them, and a translator's become proposals.
 */
import { glossaryHeaderMessages } from "@/packages/glossaries/editing-glossaries/glossary-header.messages";
import { waitForDone } from "../helpers/done-mark";
import type { Page } from "playwright";
import { describe, expect, it } from "vite-plus/test";

import { glossaryFindTermsMessages as messages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/glossaries/[glossaryId]/_components/glossary-find-terms.messages";

import { getE2ePage, loginAsAdmin, openDialog, openPage, useE2eBrowser } from "../fixtures/browser";
import { provisionEditorFixture, seedSourceFile } from "../helpers/content-editor-fixture";
import {
  addTeamMembers,
  seedEditorGlossary,
  seedNamedProjectTeam,
} from "../helpers/editor-glossary-tm-fixture";
import {
  glossaryPath,
  liveConceptIds,
  readConcept,
  waitForText,
} from "../helpers/glossary-concept-fixture";
import { readReview } from "../helpers/glossary-review-fixture";
import { addTeammate, chooseOption, switchTo } from "../helpers/job-template-fixture";
import { uiText } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 240_000;
const UI_TIMEOUT_MS = 30_000;
const SOURCE = "en-US";

/** `payment schedule` and `invoice` come back three times, and `refund` only twice. */
const STRINGS = [
  { key: "schedule.open", sourceText: "Open the payment schedule" },
  { key: "schedule.edit", sourceText: "Edit your payment schedule before Friday" },
  { key: "schedule.gone", sourceText: "This payment schedule was deleted" },
  { key: "invoice.send", sourceText: "Send the invoice" },
  { key: "invoice.paid", sourceText: "The invoice is paid" },
  { key: "invoice.late", sourceText: "Your invoice is late" },
  { key: "refund.ask", sourceText: "Ask for a refund" },
  { key: "refund.sent", sourceText: "Your refund is on its way" },
];

function openFindTerms(page: Page, organizationSlug: string, glossaryId: string) {
  return openPage(page, `${glossaryPath(organizationSlug, glossaryId)}?tab=find`, "page-glossary");
}

/** A found term's row, by its checkbox. */
function termRow(page: Page, term: string) {
  return page.getByRole("row").filter({ has: checkbox(page, term) });
}

function checkbox(page: Page, term: string) {
  return page.getByRole("checkbox", { name: uiText(messages.selectTerm, { term }), exact: true });
}

function button(page: Page, name: string) {
  return page.getByRole("button", { name, exact: true });
}

async function waitForTerm(page: Page, term: string, state: "visible" | "detached" = "visible") {
  await checkbox(page, term).waitFor({ state, timeout: UI_TIMEOUT_MS });
}

describe("find glossary terms", () => {
  useE2eBrowser();

  // @journey term.extract > term.extract.ignore
  it(
    "adds a term found in the files to the glossary, and keeps an ignored one away",
    async () => {
      const page = getE2ePage();
      const owner = await loginAsAdmin(page);
      const { project, file } = await provisionEditorFixture(owner, STRINGS);
      await seedSourceFile(project, "locales/other.json", [
        { key: "warehouse.a", sourceText: "Pick a warehouse" },
        { key: "warehouse.b", sourceText: "This warehouse is full" },
        { key: "warehouse.c", sourceText: "Close the warehouse" },
      ]);
      const glossary = await seedEditorGlossary(project, []);
      await openFindTerms(page, project.organizationSlug, glossary.id);

      await waitForTerm(page, "payment schedule");
      const row = await termRow(page, "payment schedule").innerText();
      expect(row).toContain("3");
      expect(row).toContain("Open the payment schedule");
      expect(row).toContain(file.sourcePath);
      expect(await checkbox(page, "warehouse").count()).toBe(1);
      // Twice is too rare, until the person asks for terms used at least twice.
      expect(await checkbox(page, "refund").count()).toBe(0);
      await chooseOption(
        page,
        page.getByRole("combobox", { name: uiText(messages.minimumUses), exact: true }),
        uiText(messages.minimumUsesValue, { count: 2 }),
      );
      await waitForTerm(page, "refund");

      // Only one file.
      await chooseOption(
        page,
        page.getByRole("combobox", { name: uiText(messages.project), exact: true }),
        project.projectName,
      );
      const files = page.getByRole("combobox", { name: uiText(messages.file), exact: true });
      await files.click();
      await page.getByRole("option", { name: file.sourcePath, exact: true }).click();
      await waitForTerm(page, "warehouse", "detached");
      await waitForTerm(page, "invoice");

      await button(page, uiText(messages.ignoreTerm, { term: "refund" })).click();
      // An ignored term keeps its row, with a way back, until the list is opened again.
      await button(page, uiText(messages.undoIgnoreTerm, { term: "refund" })).waitFor({
        state: "visible",
        timeout: UI_TIMEOUT_MS,
      });
      await checkbox(page, "payment schedule").click();
      await checkbox(page, "invoice").click();
      await button(page, uiText(messages.addSelected)).click();
      await waitForText(page, uiText(messages.added, { count: 2 }));
      await waitForTerm(page, "payment schedule", "detached");
      const [conceptId] = await liveConceptIds(glossary.id, "payment schedule");
      expect(await readConcept(conceptId!)).toMatchObject({
        primaryTerm: "payment schedule",
        terms: [{ locale: SOURCE, term: "payment schedule" }],
      });
      expect(await liveConceptIds(glossary.id)).toHaveLength(2);

      // A new search leaves out what was added and ignored, until someone brings it back.
      await openFindTerms(page, project.organizationSlug, glossary.id);
      await chooseOption(
        page,
        page.getByRole("combobox", { name: uiText(messages.minimumUses), exact: true }),
        uiText(messages.minimumUsesValue, { count: 2 }),
      );
      await waitForTerm(page, "warehouse");
      for (const term of ["payment schedule", "invoice", "refund"]) {
        expect(await checkbox(page, term).count(), term).toBe(0);
      }
      const dialog = await openDialog(
        page,
        button(page, uiText(messages.ignoredButton, { count: 1 })),
        uiText(messages.ignoredTitle),
      );
      await dialog
        .getByRole("button", {
          name: uiText(messages.restoreTerm, { term: "refund" }),
          exact: true,
        })
        .click();
      await dialog.getByText(uiText(messages.ignoredEmpty), { exact: true }).waitFor();
      await page.keyboard.press("Escape");
      await waitForTerm(page, "refund");
    },
    TEST_TIMEOUT_MS,
  );

  // @journey term.extract.roles
  it(
    "sends a translator's found terms for review, and hides the tab on the workspace's glossaries",
    async () => {
      const page = getE2ePage();
      const owner = await loginAsAdmin(page);
      const { project } = await provisionEditorFixture(owner, STRINGS);
      const translator = await addTeammate(owner, project.organizationId, "translator", {
        firstName: "Camille",
        lastName: "Contributor",
      });
      const teamId = await seedNamedProjectTeam(project, [project.userId]);
      await addTeamMembers(teamId, [translator.userId]);
      const teamGlossary = await seedEditorGlossary(project, [], { teamId, name: "Team terms" });
      const workspaceGlossary = await seedEditorGlossary(project, [], { name: "Workspace terms" });

      await switchTo(page, translator);
      await openFindTerms(page, project.organizationSlug, teamGlossary.id);
      await waitForText(page, uiText(messages.introProposal));
      await waitForTerm(page, "invoice");
      await button(page, uiText(messages.addTerm, { term: "invoice" })).click();
      await waitForDone(page, messages.proposedMark);
      const [conceptId] = await liveConceptIds(teamGlossary.id, "invoice");
      expect((await readReview(conceptId!)).terms).toMatchObject({
        invoice: { status: "proposed" },
      });

      await openFindTerms(page, project.organizationSlug, workspaceGlossary.id);
      const tab = page.getByRole("link", {
        name: uiText(glossaryHeaderMessages.findTab),
        exact: true,
      });
      expect(await tab.count()).toBe(0);
      expect(await checkbox(page, "invoice").count()).toBe(0);
    },
    TEST_TIMEOUT_MS,
  );
});
