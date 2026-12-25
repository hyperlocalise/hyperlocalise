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
 * Translation memory import and export, in every format, through the app and the real interchange
 * Lambda. Each test opens the file and compares it with the database.
 *
 * The messages of a refused or skipped row come from the Lambda, so the app has no message for them.
 */
import { randomUUID } from "node:crypto";

import type { Page } from "playwright";
import { describe, expect, it } from "vite-plus/test";
import * as XLSX from "xlsx";

import { tmImportExportPanelMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/translation-memories/[memoryId]/_components/tm-import-export-panel.messages";
import { translationMemoryDetailPageContentMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/translation-memories/[memoryId]/_components/translation-memory-detail-page-content.messages";
import { tmAlignPageMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/translation-memories/[memoryId]/align/_components/tm-align-page.messages";
import { tmImportAttemptDetailMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/translation-memories/[memoryId]/imports/[attemptId]/_components/tm-import-attempt-detail.messages";
import { tmImportReviewMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/translation-memories/[memoryId]/imports/[attemptId]/_components/tm-import-review.messages";

import {
  getE2ePage,
  loginAsAdmin,
  loginAsIdentity,
  openPage,
  provisionWorkspaceMember,
  useE2eBrowser,
  waitForSettledPage,
} from "../fixtures/browser";
import { callGoSvc, goSvcOrgUrl } from "../helpers/glossary-access-fixture";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import {
  attachMemory,
  createTeam,
  localIds,
  moveToTeam,
  seedMemory,
  setProjectTeam,
  waitForMemoryImport,
} from "../helpers/library-fixture";
import {
  alignMemoryFiles,
  asWritten,
  countAttempts,
  exportField,
  exportMemory,
  importEntriesButton,
  importMemoryFile,
  INLINE_CODE,
  memoryFile,
  memoryMenuButton,
  memoryPath,
  openExportDialog,
  openMemoryPage,
  previewImportButton,
  previewMemoryImport,
  readAttempt,
  readDiagnostics,
  readExportedFile,
  readMemoryContent,
  type SeedEntry,
  seedEntries,
  snapshotEntries,
  startMemoryImport,
} from "../helpers/translation-memory-fixture";
import { uiText } from "../helpers/ui-text";

const pageMessages = translationMemoryDetailPageContentMessages;
const panelMessages = tmImportExportPanelMessages;
const reportMessages = tmImportAttemptDetailMessages;

const TEST_TIMEOUT_MS = 300_000;
const UI_TIMEOUT_MS = 30_000;

const CSV_HEADER = "source_locale,target_locale,source_text,target_text";
const TMX_START = `<?xml version="1.0"?><tmx version="1.4"><header srclang="en-US"/><body>`;
const XLIFF_START = `<?xml version="1.0"?><xliff xmlns="urn:oasis:names:tc:xliff:document:2.0" version="2.0"`;

const CARE_GUIDE = `# Care guide

Rinse the filter under warm water every 14 days.

Do not use soap.

Let it dry for 24 hours before you put it back.
`;
const CARE_GUIDE_FRENCH = `# Guide d'entretien

Rincez le filtre à l'eau tiède tous les 14 jours.

Laissez-le sécher 24 heures avant de le remettre en place.
`;

const APPROVED: SeedEntry = { sourceText: "Save changes", targetText: "Enregistrer" };
const DRAFT: SeedEntry = {
  sourceText: "Leave the workspace",
  targetText: "Quitter l'espace",
  reviewStatus: "pending",
};
const REJECTED: SeedEntry = {
  sourceText: "Invite a colleague",
  targetText: "Inviter un collage",
  reviewStatus: "rejected",
};

/** Entries with everything a file must carry: keys, contexts, languages, statuses and hard text. */
function variedEntries(projectId: string): SeedEntry[] {
  return [
    {
      sourceText: "Pay now",
      targetText: "Payer",
      externalKey: "checkout:pay",
      stringKey: "checkout.pay",
      context: "Button",
      projectId,
    },
    // One source with two meanings: only the context tells the entries apart.
    { sourceText: "Open", targetText: "Ouvrir", context: "Verb" },
    { sourceText: "Open", targetText: "Ouvert", context: "Adjective" },
    {
      sourceText: 'Red, "green",\nand blue',
      targetText: "Rouge, « vert »,\net bleu",
    },
    {
      sourceText: `Read ${INLINE_CODE.stored}our guide & <more>`,
      targetText: `Lisez ${INLINE_CODE.stored}notre guide & <plus>`,
    },
    { sourceText: "設定を開く 🎉", targetText: "افتح الإعدادات" },
    { ...DRAFT, externalKey: "workspace:leave" },
    REJECTED,
    {
      sourceText: "Pay now",
      targetText: "今すぐ支払う",
      targetLocale: "ja-JP",
      externalKey: "checkout:pay:ja",
    },
  ];
}

/** Signs in as a new admin and adds memories to their workspace. */
async function signInWithMemories(page: Page, count: number) {
  await page.context().clearCookies();
  const identity = await loginAsAdmin(page);
  const { organizationId } = await localIds(identity);
  const memories: { id: string; name: string }[] = [];
  for (let index = 0; index < count; index += 1) {
    memories.push(await seedMemory(organizationId));
  }
  return { identity, slug: identity.organizationSlug, organizationId, memories };
}

/** The first sheet of a new workbook holds these rows. */
function workbook(rows: string[][]): Buffer {
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(rows), "Entries");
  return XLSX.write(book, { type: "buffer", bookType: "xlsx" }) as Buffer;
}

describe("translation memory import and export", () => {
  useE2eBrowser();

  // @journey tm.export
  it.each([
    { format: "tmx" as const, extension: "tmx" },
    // An XLIFF file holds one language pair, so the Japanese entry stays behind.
    {
      format: "xliff" as const,
      extension: "xlf",
      pair: { sourceLocale: "en-US", targetLocale: "fr-FR" },
    },
    { format: "xlsx" as const, extension: "xlsx" },
    { format: "csv" as const, extension: "csv" },
  ])(
    "HL-1661: exports every entry with its status as $format, and a new memory gets the same ones, once",
    async ({ format, extension, pair }) => {
      const page = getE2ePage();
      const { identity, slug, memories } = await signInWithMemories(page, 2);
      const [source, copy] = memories;
      const project = await provisionNativeProjectFixture(identity, "Memory export E2E");
      await seedEntries(source!.id, variedEntries(project.projectId));
      const stored = (await readMemoryContent(source!.id)).filter(
        (unit) => !pair || unit.targetLocale === pair.targetLocale,
      );
      expect(stored).toHaveLength(pair ? 8 : 9);

      const exported = await exportMemory(page, slug, source!.id, {
        format,
        reviewStatus: "all",
        pair,
      });
      expect(exported.filename.endsWith(`.${extension}`)).toBe(true);
      expect(await readExportedFile(page, format, exported.body)).toEqual(asWritten(stored));

      const file = memoryFile(exported.filename, exported.body);
      const first = await importMemoryFile(page, slug, copy!.id, file, { approved: true });
      expect(first).toMatchObject({
        status: "completed",
        counts: { created: stored.length, updated: 0, skipped: 0, warned: 0, failed: 0 },
      });
      // Drafts and rejected entries keep their status, although this import approves.
      const imported = stored.map((unit) => ({
        ...unit,
        // A TMX unit can hold many languages, so its id is stored with the language.
        externalKey:
          format === "tmx" && unit.externalKey
            ? `tmx:${unit.externalKey}:${unit.targetLocale}`
            : unit.externalKey,
      }));
      expect(await readMemoryContent(copy!.id)).toEqual(imported);
      const ids = Object.keys(await snapshotEntries(copy!.id));

      const second = await importMemoryFile(page, slug, copy!.id, file, { approved: true });
      expect(second).toMatchObject({
        status: "completed",
        counts: { totalRead: stored.length, created: 0, variantCreated: 0, warned: 0, failed: 0 },
      });
      expect(await readMemoryContent(copy!.id)).toEqual(imported);
      expect(Object.keys(await snapshotEntries(copy!.id))).toEqual(ids);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey tm.import.review
  it(
    "HL-1661: exports only approved entries unless asked, and imports an approved entry as a draft unless told to approve",
    async () => {
      const page = getE2ePage();
      const { slug, memories } = await signInWithMemories(page, 3);
      const [source, approvedCopy, fullCopy] = memories;
      await seedEntries(source!.id, [APPROVED, DRAFT, REJECTED]);
      const stored = await readMemoryContent(source!.id);
      const approved = stored.filter((unit) => unit.reviewStatus === "approved");

      const onlyApproved = await exportMemory(page, slug, source!.id, { format: "csv" });
      expect(await readExportedFile(page, "csv", onlyApproved.body)).toEqual(approved);
      await importMemoryFile(
        page,
        slug,
        approvedCopy!.id,
        memoryFile("approved.csv", onlyApproved.body),
        { approved: true },
      );
      expect(await readMemoryContent(approvedCopy!.id)).toEqual(approved);

      // The languages step starts on Need review, so nothing is approved without a person's choice.
      const all = await exportMemory(page, slug, source!.id, {
        format: "csv",
        reviewStatus: "all",
      });
      await importMemoryFile(page, slug, fullCopy!.id, memoryFile("all.csv", all.body));
      expect(await readMemoryContent(fullCopy!.id)).toEqual(
        stored.map((unit) => ({
          ...unit,
          reviewStatus: unit.reviewStatus === "rejected" ? "rejected" : "pending",
        })),
      );
    },
    TEST_TIMEOUT_MS,
  );

  // @journey tm.align
  it(
    "makes entries from an old document and its translation, after a person checks the pairs",
    async () => {
      const page = getE2ePage();
      const { slug, memories } = await signInWithMemories(page, 1);
      const memoryId = memories[0]!.id;
      const target = (number: number) =>
        page.getByRole("textbox", {
          name: uiText(tmAlignPageMessages.targetText, { number }),
          exact: true,
        });
      const checkbox = (number: number) =>
        page.getByRole("checkbox", {
          name: uiText(tmAlignPageMessages.selectPair, { number }),
          exact: true,
        });

      const imported = await alignMemoryFiles(page, slug, memoryId, {
        source: memoryFile("care-en.md", CARE_GUIDE),
        target: memoryFile("care-fr.md", CARE_GUIDE_FRENCH),
        sourceLocale: "en-US",
        targetLocale: "fr-FR",
        review: async () => {
          // The translator left the third paragraph out.
          expect(await target(3).inputValue()).toBe("");
          expect(await checkbox(3).isChecked()).toBe(false);
          await target(3).fill("N'utilisez pas de savon.");
          expect(await checkbox(3).isChecked()).toBe(true);
          await checkbox(1).click();
        },
        selected: 3,
      });

      expect(imported).toMatchObject({ status: "completed", counts: { created: 3, failed: 0 } });
      const content = await readMemoryContent(memoryId);
      expect(content.map((unit) => [unit.sourceText, unit.targetText, unit.reviewStatus])).toEqual([
        ["Do not use soap.", "N'utilisez pas de savon.", "pending"],
        [
          "Let it dry for 24 hours before you put it back.",
          "Laissez-le sécher 24 heures avant de le remettre en place.",
          "pending",
        ],
        [
          "Rinse the filter under warm water every 14 days.",
          "Rincez le filtre à l'eau tiède tous les 14 jours.",
          "pending",
        ],
      ]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey tm.import.overwrite
  it(
    "HL-1661: keeps an existing translation with Keep existing, and replaces it with Overwrite",
    async () => {
      const page = getE2ePage();
      const { slug, memories } = await signInWithMemories(page, 1);
      const memoryId = memories[0]!.id;
      await seedEntries(memoryId, [APPROVED, { sourceText: "Cancel", targetText: "Annuler" }]);
      const before = await snapshotEntries(memoryId);
      const file = memoryFile(
        "changed.csv",
        [CSV_HEADER, "en-US,fr-FR,Save changes,Sauvegarder", "en-US,fr-FR,Log out,Quitter"].join(
          "\n",
        ),
      );
      const targets = async () =>
        Object.fromEntries(
          (await readMemoryContent(memoryId)).map((unit) => [unit.sourceText, unit.targetText]),
        );

      const kept = await importMemoryFile(page, slug, memoryId, file, { approved: true });
      expect(kept).toMatchObject({
        status: "completed",
        counts: { created: 1, updated: 0, skipped: 1 },
      });
      // It says which translation it left out.
      expect(await readDiagnostics(kept.id)).toEqual([
        "warning source_exists_with_different_translation",
      ]);
      expect(await targets()).toEqual({
        "Save changes": "Enregistrer",
        Cancel: "Annuler",
        "Log out": "Quitter",
      });
      expect(await snapshotEntries(memoryId)).toMatchObject(before);

      const replaced = await importMemoryFile(page, slug, memoryId, file, {
        approved: true,
        overwrite: true,
      });
      expect(replaced).toMatchObject({ status: "completed", counts: { created: 0, updated: 2 } });
      expect(await targets()).toEqual({
        "Save changes": "Sauvegarder",
        Cancel: "Annuler",
        "Log out": "Quitter",
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey tm.import.refused
  it.each([
    {
      problem: "a damaged TMX file",
      name: "damaged.tmx",
      body: () => `${TMX_START}<tu><tuv xml:lang="en-US"><seg>Save`,
      code: "invalid_tmx",
      reason: "Unable to parse TMX content",
    },
    {
      problem: "a damaged XLIFF file",
      name: "damaged.xlf",
      body: () => `${XLIFF_START} srcLang="en-US" trgLang="fr-FR"><file id="f1"><unit id="u1">`,
      code: "invalid_xliff",
      reason:
        "The file is not valid XLIFF: the XML breaks at line 1. Export it again from the tool that made it.",
    },
    {
      problem: "a damaged XLSX file",
      name: "damaged.xlsx",
      body: () => "not a workbook",
      code: "invalid_xlsx",
      reason:
        "The workbook could not be read. It may be damaged, or unpack to more than 256 MB. Save it again as XLSX, or split it into smaller files.",
    },
    {
      problem: "a damaged CSV file",
      name: "damaged.csv",
      body: () => `${CSV_HEADER}\nen-US,fr-FR,"Save,Enregistrer`,
      code: "invalid_csv",
      reason: "The file is not valid CSV: line 2 has a misplaced or unclosed quote.",
    },
    {
      problem: "a sheet without the translation column",
      name: "missing-column.xlsx",
      body: () =>
        workbook([
          ["source_locale", "target_locale", "source_text", "context"],
          ["en-US", "fr-FR", "Log out", "Button"],
        ]),
      code: "missing_columns",
      reason:
        "The first row must name the columns source_locale, target_locale, source_text, target_text, or hold two locale codes.",
    },
    {
      // Read by position, the context would become the translation (HL-1682).
      problem: "a CSV file without the translation column",
      name: "missing-column.csv",
      body: () =>
        ["source_locale,target_locale,source_text,context", "en-US,fr-FR,Log out,Button"].join(
          "\n",
        ),
      code: "missing_columns",
      reason:
        "The first row must name the columns source_locale, target_locale, source_text, target_text, or hold two locale codes.",
    },
    {
      problem: "an XLIFF file without a target language",
      name: "no-target.xlf",
      body: () =>
        `${XLIFF_START} srcLang="en-US"><file id="f1"><unit id="u1"><segment><source>Log out</source><target>Quitter</target></segment></unit></file></xliff>`,
      code: "missing_target_locale",
      reason:
        "The file does not name a target language (trgLang in XLIFF 2.0, target-language in 1.2).",
    },
  ])(
    "HL-1661: refuses $problem with its reason, and changes nothing",
    async ({ name, body, code, reason }) => {
      const page = getE2ePage();
      const { slug, memories } = await signInWithMemories(page, 1);
      const memoryId = memories[0]!.id;
      await seedEntries(memoryId, [APPROVED]);
      const before = await snapshotEntries(memoryId);

      const attemptId = await startMemoryImport(page, slug, memoryId, memoryFile(name, body()));
      expect(await waitForMemoryImport(attemptId, ["failed", "preview_completed"])).toEqual({
        status: "failed",
        failureCode: "memory_interchange_failed",
      });
      expect(await readDiagnostics(attemptId)).toEqual([`error ${code}`]);

      const report = page.getByTestId("page-translation-memory-import");
      await report
        .getByText(reason, { exact: true })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      await report
        .getByText(uiText(reportMessages.failedNextStep), { exact: true })
        .waitFor({ state: "visible" });
      expect(await previewImportButton(page).count()).toBe(0);
      expect(await importEntriesButton(page).count()).toBe(0);
      expect(await snapshotEntries(memoryId)).toEqual(before);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey tm.import
  it.each([
    {
      format: "CSV row",
      name: "one-bad-row.csv",
      body: [
        CSV_HEADER,
        "en-US,fr-FR,Save changes,Enregistrer",
        "not a language,fr-FR,Log out,Quitter",
        "en-US,fr-FR,Cancel,Annuler",
      ].join("\n"),
      status: "completed",
      diagnostic: "warning invalid_locale",
      reason: 'Skipping row 3: source locale "not a language" is not a valid BCP 47 tag.',
    },
    {
      format: "TMX unit",
      name: "one-bad-unit.tmx",
      body: `${TMX_START}${[["Save changes", "Enregistrer"], ["Log out"], ["Cancel", "Annuler"]]
        .map(
          ([source, target]) =>
            `<tu><tuv xml:lang="en-US"><seg>${source}</seg></tuv>${
              target ? `<tuv xml:lang="fr-FR"><seg>${target}</seg></tuv>` : ""
            }</tu>`,
        )
        .join("")}</body></tmx>`,
      status: "partially_successful",
      diagnostic: "error invalid_tu",
      reason: "Translation unit requires at least two tuv segments",
    },
  ])(
    "HL-1661: skips and reports one bad $format, and imports the rest",
    async ({ name, body, status, diagnostic, reason }) => {
      const page = getE2ePage();
      const { slug, memories } = await signInWithMemories(page, 1);
      const memoryId = memories[0]!.id;

      const attempt = await importMemoryFile(page, slug, memoryId, memoryFile(name, body), {
        approved: true,
      });
      expect(attempt).toMatchObject({ status, counts: { totalRead: 2, created: 2 } });
      expect(await readDiagnostics(attempt.id)).toEqual([diagnostic]);
      await page
        .getByTestId("page-translation-memory-import")
        .getByText(reason, { exact: true })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      expect(
        (await readMemoryContent(memoryId)).map(
          (unit) => `${unit.sourceText} → ${unit.targetText} (${unit.reviewStatus})`,
        ),
      ).toEqual(["Cancel → Annuler (approved)", "Save changes → Enregistrer (approved)"]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey tm.export
  it(
    "HL-1661: offers XLIFF for one language pair only, in the app and the API",
    async () => {
      const page = getE2ePage();
      const { slug, memories } = await signInWithMemories(page, 1);
      const memoryId = memories[0]!.id;
      await seedEntries(memoryId, [APPROVED, { ...APPROVED, targetLocale: "ja-JP" }]);

      const auth = await openMemoryPage(page, slug, memoryId);
      const download = page.getByRole("button", {
        name: uiText(panelMessages.exportDownload),
        exact: true,
      });
      const allLocales = page.getByRole("option", {
        name: uiText(panelMessages.exportLocalesAll),
      });
      const xliff = await openExportDialog(page, slug, memoryId, "xliff");
      expect(await download.isEnabled()).toBe(true);
      await exportField(xliff, uiText(panelMessages.targetLocaleLabel)).waitFor();
      await exportField(xliff, uiText(panelMessages.sourceLocaleLabel)).click();
      await page.getByRole("option").first().waitFor({ state: "visible" });
      expect(await allLocales.count()).toBe(0);
      // The other formats can hold every language.
      const tmx = await openExportDialog(page, slug, memoryId, "tmx");
      await exportField(tmx, uiText(panelMessages.sourceLocaleLabel)).click();
      await allLocales.waitFor({ state: "visible" });

      const url = goSvcOrgUrl(auth, slug, "translation-memories", memoryId, "entries", "export");
      const refused = await callGoSvc(auth, "POST", `${url}?format=xliff`);
      expect(refused.status).toBe(400);
      expect(refused.text).toContain("memory_export_locale_pair_required");
      expect(await countAttempts(memoryId)).toBe(0);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey tm.export.private
  it(
    "HL-1661: leaves out the names of projects the person cannot open",
    async () => {
      const page = getE2ePage();
      const { identity, slug, organizationId, memories } = await signInWithMemories(page, 1);
      const memoryId = memories[0]!.id;
      const ownTeamId = await createTeam(organizationId, "Memory readers E2E");
      const otherTeamId = await createTeam(organizationId, "Memory others E2E");
      const open = await provisionNativeProjectFixture(identity, "Open project E2E");
      const secret = await provisionNativeProjectFixture(
        identity,
        `Secret project ${randomUUID().slice(0, 8)}`,
      );
      await setProjectTeam(open.projectId, ownTeamId);
      await setProjectTeam(secret.projectId, otherTeamId);
      // The memory is the open project's, so its team can read and export it.
      await attachMemory(open, memoryId);
      await seedEntries(memoryId, [
        { sourceText: "From the open project", targetText: "Ouvert", projectId: open.projectId },
        { sourceText: "From the secret one", targetText: "Secret", projectId: secret.projectId },
      ]);
      const stored = await readMemoryContent(memoryId);
      expect(stored.map((unit) => unit.project)).toEqual([open.projectName, secret.projectName]);

      const forAdmin = await exportMemory(page, slug, memoryId, { format: "csv" });
      expect(await readExportedFile(page, "csv", forAdmin.body)).toEqual(stored);

      const translator = await provisionWorkspaceMember(identity, "translator");
      await page.context().clearCookies();
      await loginAsIdentity(page, translator);
      await moveToTeam((await localIds(translator)).userId, ownTeamId);
      const forTranslator = await exportMemory(page, slug, memoryId, { format: "csv" });
      expect(await readExportedFile(page, "csv", forTranslator.body)).toEqual(
        stored.map((unit) =>
          unit.project === secret.projectName ? { ...unit, project: "" } : unit,
        ),
      );
      expect(forTranslator.body.toString("utf8")).not.toContain(secret.projectName);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey tm.import.roles
  it.each(["translator", "reviewer"] as const)(
    "HL-1661: gives a %s no way to import, in the app or the API",
    async (role) => {
      const page = getE2ePage();
      const { identity, slug, memories } = await signInWithMemories(page, 1);
      const memoryId = memories[0]!.id;
      await seedEntries(memoryId, [APPROVED]);
      const before = await snapshotEntries(memoryId);
      // An import an admin has previewed but not confirmed.
      const attemptId = await startMemoryImport(
        page,
        slug,
        memoryId,
        memoryFile("waiting.csv", `${CSV_HEADER}\nen-US,fr-FR,Log out,Quitter`),
      );
      await previewMemoryImport(page, attemptId);

      const member = await provisionWorkspaceMember(identity, role);
      await page.context().clearCookies();
      await loginAsIdentity(page, member);
      const auth = await openMemoryPage(page, slug, memoryId);
      await waitForSettledPage(page);
      await memoryMenuButton(page).click();
      const menuItem = (name: string) => page.getByRole("menuitem", { name, exact: true });
      await menuItem(uiText(pageMessages.exportAction)).waitFor({ state: "visible" });
      expect(await menuItem(uiText(pageMessages.importAction)).count()).toBe(0);
      expect(await menuItem(uiText(pageMessages.alignAction)).count()).toBe(0);
      expect(await menuItem(uiText(pageMessages.findReplaceAction)).count()).toBe(0);

      await openPage(
        page,
        memoryPath(slug, memoryId, `/imports/${attemptId}`),
        "page-translation-memory-import",
      );
      await waitForSettledPage(page);
      expect(await importEntriesButton(page).count()).toBe(0);
      expect(
        await page
          .getByRole("button", { name: uiText(tmImportReviewMessages.cancel), exact: true })
          .count(),
      ).toBe(0);

      const url = goSvcOrgUrl(auth, slug, "translation-memories", memoryId, "entries", "import");
      const refusals = [
        await callGoSvc(auth, "POST", `${url}/uploads`, {
          format: "csv",
          sourceFilename: "mine.csv",
          contentType: "text/csv",
          byteSize: 100,
        }),
        await callGoSvc(auth, "POST", url, { attemptId, mode: "apply" }),
        await callGoSvc(auth, "POST", url, { attemptId, mode: "cancel" }),
        await callGoSvc(auth, "POST", url, {
          format: "csv",
          content: `${CSV_HEADER}\nen-US,fr-FR,Log out,Quitter`,
        }),
      ];
      expect(refusals.map(({ status }) => status)).toEqual([403, 403, 403, 403]);
      expect((await readAttempt(attemptId)).status).toBe("preview_completed");
      expect(await countAttempts(memoryId)).toBe(1);
      expect(await snapshotEntries(memoryId)).toEqual(before);
    },
    TEST_TIMEOUT_MS,
  );
});
