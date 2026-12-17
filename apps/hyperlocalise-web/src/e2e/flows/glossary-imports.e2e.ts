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
import type { Page } from "playwright";
import type { MessageDescriptor } from "react-intl";
import { describe, expect, it } from "vite-plus/test";

import { glossaryDetailPageContentMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/glossaries/[glossaryId]/_components/glossary-detail-page-content.messages";

import { organizationPath } from "../constants";
import {
  dismissUpdateAnnouncer,
  getE2ePage,
  loginAsAdmin,
  openPage,
  useE2eBrowser,
} from "../fixtures/browser";
import {
  chooseMenuItem,
  csvFile,
  localIds,
  readGlossary,
  seedGlossary,
  waitForGlossaryImport,
  waitForPathId,
  type GlossaryContent,
} from "../helpers/library-fixture";
import { uiText } from "../helpers/ui-text";

const messages = glossaryDetailPageContentMessages;
const TEST_TIMEOUT_MS = 240_000;

/** What the glossary holds before each import. */
const EXISTING: GlossaryContent = {
  workspace: { "en-US": "workspace", "fr-FR": "zone de travail" },
  project: { "en-US": "project", "fr-FR": "projet" },
};

/** A file with a new translation for "workspace", a new concept, and no "project". */
const FILE_ROWS = [
  "conceptId,locale,term",
  "c1,en-US,workspace",
  "c1,fr-FR,espace de travail",
  "c2,en-US,sign in",
  "c2,fr-FR,se connecter",
];

/** A term whose locale is not a language tag: the importer rejects its row. */
const BAD_ROW = "c3,not a locale,inconnu";

const SIGN_IN = { "en-US": "sign in", "fr-FR": "se connecter" };

/** A new glossary with `EXISTING`, open on its page. */
async function openSeededGlossary(page: Page) {
  await page.context().clearCookies();
  const identity = await loginAsAdmin(page);
  const { organizationId } = await localIds(identity);
  const glossary = await seedGlossary(organizationId, { concepts: EXISTING });
  await openPage(
    page,
    organizationPath(identity.organizationSlug, `/glossaries/${glossary.id}`),
    "page-glossary",
  );
  return glossary;
}

/**
 * Imports a CSV with this mode from the glossary page, and waits for the import to end. Returns
 * the run.
 */
async function importInApp(page: Page, mode: MessageDescriptor, rows: readonly string[]) {
  await dismissUpdateAnnouncer(page, 1_000);
  await chooseMenuItem(
    page,
    page.getByRole("button", { name: uiText(messages.moreActions) }),
    uiText(messages.importGlossary),
  );
  const dialog = page.getByRole("dialog", { name: uiText(messages.importGlossary) });
  await dialog.waitFor({ state: "visible" });
  // Each choice's name also holds its description, so match the start of it.
  await dialog.getByRole("radio", { name: new RegExp(`^${escapeRegExp(uiText(mode))}`) }).check();
  // Choosing the file starts the import.
  await dialog
    .getByLabel(uiText(messages.selectGlossaryFile), { exact: true })
    .and(page.locator('input[type="file"]'))
    .setInputFiles(csvFile("terms.csv", rows));
  const runId = await waitForPathId(page, /\/glossaries\/[^/]+\/imports\/[^/]+$/);
  await page.getByTestId("page-glossary-import").waitFor({ state: "visible", timeout: 30_000 });
  return { runId, run: await waitForGlossaryImport(runId) };
}

function escapeRegExp(text: string) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

describe("glossary imports in the app", () => {
  useE2eBrowser();

  it(
    "adds only new concepts with Add new only, and leaves existing ones as they are",
    async () => {
      const page = getE2ePage();
      const glossary = await openSeededGlossary(page);

      const { run } = await importInApp(page, messages.importModeCreate, FILE_ROWS);

      expect(run).toMatchObject({ status: "completed", mode: "create" });
      expect(await readGlossary(glossary.id)).toEqual({ ...EXISTING, "sign in": SIGN_IN });
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "adds new concepts and missing terms with Merge, and keeps the terms already there",
    async () => {
      const page = getE2ePage();
      const glossary = await openSeededGlossary(page);

      const { run } = await importInApp(page, messages.importModeMerge, FILE_ROWS);

      expect(run).toMatchObject({ status: "completed", mode: "merge" });
      expect(await readGlossary(glossary.id)).toEqual({
        workspace: {
          "en-US": "workspace",
          "fr-FR": "zone de travail",
          "fr-FR#2": "espace de travail",
        },
        project: EXISTING.project,
        "sign in": SIGN_IN,
      });
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "deletes every concept and imports the file with Replace all",
    async () => {
      const page = getE2ePage();
      const glossary = await openSeededGlossary(page);

      const { run } = await importInApp(page, messages.importModeReplace, FILE_ROWS);

      expect(run).toMatchObject({ status: "completed", mode: "replace" });
      expect(await readGlossary(glossary.id)).toEqual({
        workspace: { "en-US": "workspace", "fr-FR": "espace de travail" },
        "sign in": SIGN_IN,
      });
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "changes nothing when a Replace all file has one bad row, and says why",
    async () => {
      const page = getE2ePage();
      const glossary = await openSeededGlossary(page);

      const { run } = await importInApp(page, messages.importModeReplace, [...FILE_ROWS, BAD_ROW]);

      expect(run).toMatchObject({
        status: "failed",
        mode: "replace",
        errorCode: "replace_requires_valid_input",
      });
      expect(await readGlossary(glossary.id)).toEqual(EXISTING);
      // The report shows go-svc's reason, which has no message in the app to import.
      await page.reload({ waitUntil: "domcontentloaded" });
      await page
        .getByTestId("page-glossary-import")
        .getByText(run.errorMessage!, { exact: true })
        .first()
        .waitFor({ state: "visible", timeout: 30_000 });
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "keeps the good rows and skips the bad one when a Merge file has one bad row",
    async () => {
      const page = getE2ePage();
      const glossary = await openSeededGlossary(page);

      const { run } = await importInApp(page, messages.importModeMerge, [...FILE_ROWS, BAD_ROW]);

      expect(run).toMatchObject({ status: "completed", mode: "merge" });
      const content = await readGlossary(glossary.id);
      expect(content).toMatchObject({ project: EXISTING.project, "sign in": SIGN_IN });
      expect(Object.values(content).flatMap(Object.values)).not.toContain("inconnu");
    },
    TEST_TIMEOUT_MS,
  );
});
