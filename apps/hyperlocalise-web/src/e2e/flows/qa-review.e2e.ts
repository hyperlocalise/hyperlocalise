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
/*
 * Work around a QA scan: setting the level of each check, stopping a scan, correcting its errors by
 * hand, and exporting its findings. The findings themselves are in qa-findings.e2e.ts.
 */

import { eq } from "drizzle-orm";
import type { Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";
import * as XLSX from "xlsx";

import { qaSettingsDialogMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/qa/_components/qa-project-settings-dialog.messages";
import { qaProjectMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/qa/qa-project.messages";
import { qaWorkspaceMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/qa/qa-workspace.messages";
import {
  qaMqmDimensionMessages,
  qaMqmMessages,
  qaMqmSeverityMessages,
} from "@/components/qa/qa-mqm.messages";
import { qaMessages } from "@/components/qa/qa.messages";
import { DEFAULT_APP_LOCALE } from "@/lib/app-i18n/locales";
import { parseCsvRows } from "@/lib/csv/parse-csv-rows";
import { db, schema } from "@/lib/database/client";
import { DEFAULT_QA_SCORING_POLICY } from "@/lib/qa/qa-scoring";

import { organizationPath } from "../constants";
import { openPage, useE2eBrowser } from "../fixtures/browser";
import { chooseOption } from "../helpers/job-template-fixture";
import { readPlaywrightDownload } from "../helpers/project-files";
import {
  changeQaSettings,
  openFinding,
  openProjectQa,
  PROBLEM_KEYS,
  provisionQaProject,
  readRunFindings,
  readRuns,
  runScan,
  seedStuckScan,
} from "../helpers/qa-findings-fixture";
import { uiText } from "../helpers/ui-text";

const SAVED = { timeout: 15_000, interval: 250 };
const UI_TIMEOUT_MS = 30_000;
const TEST_TIMEOUT_MS = 300_000;

async function turnOnScoring(projectId: string) {
  await db
    .update(schema.projects)
    .set({ qaScoringPolicy: { ...DEFAULT_QA_SCORING_POLICY, enabled: true } })
    .where(eq(schema.projects.id, projectId));
}

/** A language's name in the QA settings, which use the browser's names and not the app's messages. */
function languageName(locale: string) {
  return new Intl.DisplayNames([DEFAULT_APP_LOCALE], { type: "language" }).of(locale)!;
}

/** A scan's findings as reviewers changed them. */
function readClassifiedFindings(runId: string) {
  const { translationQaFindings: findings } = schema;
  return db
    .select({
      key: findings.key,
      checkType: findings.checkType,
      severity: findings.severity,
      origin: findings.origin,
      dimension: findings.mqmDimension,
      mqmSeverity: findings.mqmSeverity,
      message: findings.message,
      words: findings.relatedTokens,
      spanStart: findings.spanStart,
      spanEnd: findings.spanEnd,
      classifiedByUserId: findings.classifiedByUserId,
    })
    .from(findings)
    .where(eq(findings.runId, runId));
}

async function waitForScore(runId: string, quality: { score: number; penaltyPoints: number }) {
  await vi.waitFor(async () => {
    const [run] = await db
      .select({ summary: schema.translationQaRuns.summary })
      .from(schema.translationQaRuns)
      .where(eq(schema.translationQaRuns.id, runId));
    expect(run!.summary.quality).toMatchObject(quality);
  }, SAVED);
}

/** Opens an export menu, picks a format and returns the file. */
async function exportFile(page: Page, menu: string, format: "exportCsv" | "exportXlsx") {
  await page.getByRole("button", { name: menu, exact: true }).click({ timeout: UI_TIMEOUT_MS });
  const [download] = await Promise.all([
    page.waitForEvent("download", { timeout: 60_000 }),
    page.getByRole("menuitem", { name: uiText(qaMessages[format]), exact: true }).click(),
  ]);
  return { name: download.suggestedFilename(), content: await readPlaywrightDownload(download) };
}

function sheetRows(workbook: Buffer, sheet: string) {
  const book = XLSX.read(workbook, { type: "buffer" });
  expect(book.SheetNames).toEqual(["Summary", "Findings"]);
  return XLSX.utils.sheet_to_json<string[]>(book.Sheets[sheet]!, { header: 1, defval: "" });
}

/** These columns of the findings in an export, sorted. Column names are a fixed English format. */
function findingColumns(rows: string[][], columns: readonly string[]) {
  const start = rows.findIndex((row) => row.includes("Key") && row.includes("Check"));
  const header = rows[start]!;
  return rows
    .slice(start + 1)
    .filter((row) => row.length === header.length)
    .map((row) => columns.map((column) => row[header.indexOf(column)]))
    .toSorted();
}

describe("QA review", () => {
  useE2eBrowser();

  // @journey qa.settings
  it(
    "uses the level of each check that an admin sets, also for one language",
    async () => {
      const { page, project } = await provisionQaProject();
      const levels = (dialog: Awaited<ReturnType<typeof openSettings>>, check: string) =>
        dialog.getByRole("group", {
          name: uiText(qaSettingsDialogMessages.levelLabel, { check }),
          exact: true,
        });
      const openSettings = async () => {
        await openProjectQa(page, project);
        await page
          .getByRole("button", { name: uiText(qaProjectMessages.openSettings), exact: true })
          .click({ timeout: UI_TIMEOUT_MS });
        const dialog = page.getByRole("dialog", { name: uiText(qaSettingsDialogMessages.title) });
        await dialog.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
        return dialog;
      };
      const spelling = uiText(qaMessages.spelling);
      const glossary = uiText(qaMessages.glossary_violation);
      const numbers = uiText(qaMessages.numbers_mismatch);
      const off = uiText(qaSettingsDialogMessages.levelOff);
      const blocking = uiText(qaSettingsDialogMessages.levelBlocking);

      await changeQaSettings(page, project, "tabChecks", async (dialog) => {
        await levels(dialog, spelling).getByRole("button", { name: off, exact: true }).click();
        const glossaryLevels = levels(dialog, glossary);
        await glossaryLevels.getByRole("button", { name: blocking, exact: true }).click();
        // A check's other settings are below its levels, in the same block.
        await glossaryLevels
          .locator("xpath=../..")
          .getByRole("checkbox", { name: uiText(qaSettingsDialogMessages.dismissible) })
          .click();
        await levels(dialog, numbers)
          .locator("xpath=../..")
          .getByRole("button", {
            name: uiText(qaSettingsDialogMessages.languages, { count: 0 }),
            exact: true,
          })
          .click();
        await chooseOption(
          page,
          page.getByRole("combobox", { name: languageName("fr-FR"), exact: true }),
          uiText(qaSettingsDialogMessages.levelWarning),
        );
        await page.keyboard.press("Escape");
        await page
          .getByText(uiText(qaSettingsDialogMessages.languagesTitle, { check: numbers }))
          .waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
      });

      const [saved] = await db
        .select({ policy: schema.projects.qaCheckPolicy })
        .from(schema.projects)
        .where(eq(schema.projects.id, project.projectId));
      expect(saved!.policy).toMatchObject({
        spelling: { enabled: false },
        glossary_violation: { enabled: true, severity: "error", dismissible: false },
        numbers_mismatch: {
          enabled: true,
          severity: "error",
          locales: { "fr-fr": { enabled: true, severity: "warning" } },
        },
      });

      const run = await runScan(page, project);
      expect(
        (await readRunFindings(run.id)).map(({ key, checkType, severity }) => [
          key,
          checkType,
          severity,
        ]),
      ).toEqual([
        [PROBLEM_KEYS.glossary, "glossary_violation", "error"],
        [PROBLEM_KEYS.numbers, "numbers_mismatch", "warning"],
      ]);

      // The settings open again as they were saved.
      const dialog = await openSettings();
      for (const [check, level] of [
        [spelling, off],
        [glossary, blocking],
        [numbers, blocking],
      ] as const) {
        expect(
          await levels(dialog, check)
            .getByRole("button", { name: level, exact: true })
            .getAttribute("aria-pressed"),
        ).toBe("true");
      }
    },
    TEST_TIMEOUT_MS,
  );

  // @journey qa.scan.stop
  it(
    "stops a running scan without results, and can start another",
    async () => {
      const { page, project } = await provisionQaProject();
      // A real scan may end before the click, so this one is only saved as running.
      const runId = await seedStuckScan(project, { lastProgressAt: new Date() });
      await openProjectQa(page, project);
      const stop = { name: uiText(qaMessages.stopScan), exact: true };
      const confirm = page.getByRole("alertdialog", { name: uiText(qaMessages.stopScanTitle) });

      await page.getByRole("button", stop).click({ timeout: UI_TIMEOUT_MS });
      await confirm.getByRole("button", { name: uiText(qaMessages.keepRunning) }).click();
      await confirm.waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
      expect(await readRuns(project.projectId)).toMatchObject([{ id: runId, status: "running" }]);

      await page.getByRole("button", stop).click();
      await confirm.getByRole("button", stop).click();
      await page
        .getByText(uiText(qaMessages.scanStopped), { exact: true })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      expect(await readRuns(project.projectId)).toMatchObject([
        { id: runId, status: "failed", errorCode: "qa_scan_cancelled", findingCount: 0 },
      ]);

      const next = await runScan(page, project);
      expect(next.id).not.toBe(runId);
      expect(next.findingCount).toBe(3);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey qa.score.reviewer
  it(
    "scores the errors a reviewer changes and marks by hand, and keeps them in the next scan",
    async () => {
      const { page, project } = await provisionQaProject();
      await turnOnScoring(project.projectId);
      const run = await runScan(page, project);
      // An error costs 5 points and a warning 1, over 15 source words.
      await waitForScore(run.id, { score: 53.33, penaltyPoints: 7 });
      const chooseSeverity = async (severity: "minor" | "major", points: number) => {
        const label = uiText(qaMqmSeverityMessages[severity]);
        await page
          .getByRole("radio", {
            name: `${label}, ${uiText(qaMqmMessages.severityPoints, { points })}`,
            exact: true,
          })
          .click();
      };

      const numbers = await openFinding(page, PROBLEM_KEYS.numbers);
      await numbers
        .getByRole("button", { name: uiText(qaMqmMessages.moreActions), exact: true })
        .click();
      await page
        .getByRole("menuitem", { name: uiText(qaMqmMessages.reclassify), exact: true })
        .click();
      await numbers
        .getByRole("combobox", { name: uiText(qaMqmMessages.dimension), exact: true })
        .click();
      // An option also has the explanation of its error type.
      await page
        .getByRole("option")
        .filter({ hasText: uiText(qaMqmDimensionMessages.locale_conventionsHelp) })
        .click();
      await chooseSeverity("minor", 1);
      await numbers
        .getByRole("button", { name: uiText(qaMqmMessages.saveWithPoints, { points: 1 }) })
        .click();
      await waitForScore(run.id, { score: 80, penaltyPoints: 3 });

      const spelling = await openFinding(page, PROBLEM_KEYS.spelling);
      await spelling
        .getByRole("button", { name: uiText(qaMqmMessages.moreActions), exact: true })
        .click();
      await page
        .getByRole("menuitem", { name: uiText(qaMqmMessages.markError), exact: true })
        .click();
      // Selects "votre", as a person does with the mouse.
      await spelling.locator("p[tabindex='0']").evaluate((element) => {
        const text = element.firstChild!;
        const start = text.textContent!.indexOf("votre");
        const range = document.createRange();
        range.setStart(text, start);
        range.setEnd(text, start + "votre".length);
        const selection = document.getSelection()!;
        selection.removeAllRanges();
        selection.addRange(range);
        element.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
      });
      await spelling
        .getByText(uiText(qaMqmMessages.markedText, { text: "votre" }), { exact: true })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      await chooseSeverity("major", 5);
      const comment = "Should address the reader informally";
      await spelling
        .getByRole("textbox", { name: uiText(qaMqmMessages.comment), exact: true })
        .fill(comment);
      await spelling
        .getByRole("button", { name: uiText(qaMqmMessages.addErrorWithPoints, { points: 5 }) })
        .click();
      await waitForScore(run.id, { score: 46.67, penaltyPoints: 8 });

      const text = "Bienvenue dans votre espacce";
      const corrected = [
        {
          key: PROBLEM_KEYS.numbers,
          checkType: "numbers_mismatch",
          origin: "automatic",
          // The check's own level stays. Only the score uses the reviewer's.
          severity: "error",
          dimension: "locale_conventions",
          mqmSeverity: "minor",
          classifiedByUserId: project.userId,
        },
        {
          key: PROBLEM_KEYS.spelling,
          checkType: "reviewer_annotation",
          origin: "reviewer",
          severity: "error",
          dimension: "accuracy",
          mqmSeverity: "major",
          message: comment,
          words: ["votre"],
          spanStart: text.indexOf("votre"),
          spanEnd: text.indexOf("votre") + "votre".length,
          classifiedByUserId: project.userId,
        },
      ].map((finding) => expect.objectContaining(finding));
      const findings = await readClassifiedFindings(run.id);
      expect(findings).toHaveLength(4);
      expect(findings).toEqual(expect.arrayContaining(corrected));

      const next = await runScan(page, project);
      await waitForScore(next.id, { score: 46.67, penaltyPoints: 8 });
      const kept = await readClassifiedFindings(next.id);
      expect(kept).toHaveLength(4);
      expect(kept).toEqual(expect.arrayContaining(corrected));
    },
    TEST_TIMEOUT_MS,
  );

  // @journey qa.score.export
  it(
    "exports a scan's scorecard to Excel, and the workspace's findings to Excel and CSV",
    async () => {
      const { page, project } = await provisionQaProject();
      await turnOnScoring(project.projectId);
      await runScan(page, project);

      const scorecard = await exportFile(
        page,
        uiText(qaProjectMessages.exportScorecard),
        "exportXlsx",
      );
      expect(scorecard.name).toMatch(/-lqa-scorecard-\d{4}-\d{2}-\d{2}\.xlsx$/);
      // Language, score, passed, points, critical errors and words.
      const scores = sheetRows(scorecard.content, "Summary").find(([first]) => first === "fr-FR");
      expect(scores?.slice(0, 6)).toEqual(["fr-FR", "53.33", "no", "7", "0", "15"]);
      const columns = ["Key", "Check", "Severity", "Points", "Translation"];
      expect(findingColumns(sheetRows(scorecard.content, "Findings"), columns)).toEqual([
        [PROBLEM_KEYS.glossary, "glossary_violation", "minor", "1", "Ouvrez votre chariot"],
        [PROBLEM_KEYS.spelling, "spelling", "minor", "1", "Bienvenue dans votre espacce"],
        [PROBLEM_KEYS.numbers, "numbers_mismatch", "major", "5", "Votre essai dure 15 jours"],
      ]);

      await openPage(page, organizationPath(project.organizationSlug, "/qa"), "page-qa");
      const menu = uiText(qaWorkspaceMessages.exportFindings);
      const workbook = await exportFile(page, menu, "exportXlsx");
      const csv = await exportFile(page, menu, "exportCsv");
      expect(workbook.name).toMatch(/-qa-findings-\d{4}-\d{2}-\d{2}\.xlsx$/);
      expect(csv.name).toMatch(/-qa-findings-\d{4}-\d{2}-\d{2}\.csv$/);
      const csvRows = parseCsvRows(csv.content.toString("utf8"));
      for (const { summary, findings } of [
        {
          summary: sheetRows(workbook.content, "Summary"),
          findings: sheetRows(workbook.content, "Findings"),
        },
        { summary: csvRows, findings: csvRows },
      ]) {
        const row = summary.find(([first]) => first === project.projectName);
        // Status, time of the scan, errors, warnings and strings.
        expect(row).toEqual([
          project.projectName,
          "succeeded",
          expect.stringMatching(/^\d{4}-/),
          "1",
          "2",
          "4",
        ]);
        expect(findingColumns(findings, ["Project", "Key", "Check"])).toEqual([
          [project.projectName, PROBLEM_KEYS.glossary, "glossary_violation"],
          [project.projectName, PROBLEM_KEYS.spelling, "spelling"],
          [project.projectName, PROBLEM_KEYS.numbers, "numbers_mismatch"],
        ]);
      }
    },
    TEST_TIMEOUT_MS,
  );
});
