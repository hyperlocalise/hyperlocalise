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
import { randomUUID } from "node:crypto";

import { and, eq } from "drizzle-orm";
import { describe, expect, it, vi } from "vite-plus/test";

import { issueStatusPanelMessages } from "@/packages/queries/answering-queries/issue-status-panel.messages";
import { viewToolbarMessages } from "@/components/ui/view-toolbar.messages";
import { qaSettingsDialogMessages } from "@/packages/qa/setting-checks/qa-settings-dialog.messages";
import { qaProjectMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/qa/qa-project.messages";
import { qaOverviewMessages } from "@/packages/qa/following-scans/qa-overview.messages";
import { rowChecksMessages } from "@/packages/content-editor/showing-checks/row-checks.messages";
import { qaFindingsTableMessages } from "@/packages/qa/reviewing-findings/qa-findings-table.messages";
import {
  QA_NEXT_KEY,
  QA_PREVIOUS_KEY,
} from "@/packages/qa/reviewing-findings/showing-findings/qa-finding-panel";
import { qaMessages } from "@/packages/qa/reviewing-findings/qa.messages";
import { qaCheckMessages } from "@/packages/qa/setting-checks/qa-check-label.messages";
import { parseCsvRows } from "@/lib/csv/parse-csv-rows";
import { db, schema } from "@/lib/database/client";
import { DEFAULT_QA_POLICY } from "@/packages/qa/setting-checks/qa-policy";

import { organizationPath } from "../constants";
import { loginAsIdentity, openPage, useE2eBrowser } from "../fixtures/browser";
import { aiRequestsWithText } from "../helpers/ai-provider-fixture";
import {
  editorRow,
  forgetEditorTips,
  openContentEditor,
  openRow,
  readTranslations,
  rowText,
  saveDraft,
  saveRowDraft,
  seedTranslations,
  signInMember,
  typeTranslation,
} from "../helpers/content-editor-fixture";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import { createTeam, setProjectTeam } from "../helpers/library-fixture";
import { requestAs } from "../helpers/person-task-fixture";
import { readPlaywrightDownload } from "../helpers/project-files";
import {
  changeQaSettings,
  changeTranslation,
  chooseQaLevel,
  countOpenFindings,
  openFinding,
  expectListedFindings,
  filterFindings,
  findingCheckbox,
  findingRow,
  ignoreWithReason,
  openProjectQa,
  PROBLEM_KEYS,
  provisionQaProject,
  qaLevelField,
  readFinding,
  readRunFindings,
  readRuns,
  runScan,
  seedScannedFinding,
  seedScannedFindings,
  showFindingStatus,
} from "../helpers/qa-findings-fixture";
import { uiText } from "../helpers/ui-text";

const SAVED = { timeout: 15_000, interval: 250 };
const UI_TIMEOUT_MS = 30_000;
/** Each test scans a project, some of them twice. */
const TEST_TIMEOUT_MS = 300_000;
const REASON = "The trial was extended by a day in France";
const ALL_KEYS = Object.values(PROBLEM_KEYS);

describe("QA scan findings", () => {
  useE2eBrowser();

  // @journey qa.scan
  it(
    "lists one finding for each problem, and filters and counts them",
    async () => {
      const { page, project } = await provisionQaProject();
      const run = await runScan(page, project);

      expect(run).toMatchObject({
        trigger: "manual",
        createdByUserId: project.userId,
        findingCount: 3,
        errorCount: 1,
        warningCount: 2,
        summary: {
          byCheckType: { glossary_violation: 1, numbers_mismatch: 1, spelling: 1 },
          byLocale: { "fr-FR": 3 },
        },
      });
      const findings = await readRunFindings(run.id);
      expect(
        findings.map(({ key, checkType, severity, status }) => [key, checkType, severity, status]),
      ).toEqual([
        [PROBLEM_KEYS.glossary, "glossary_violation", "warning", "open"],
        [PROBLEM_KEYS.spelling, "spelling", "warning", "open"],
        [PROBLEM_KEYS.numbers, "numbers_mismatch", "error", "open"],
      ]);

      await expectListedFindings(page, ALL_KEYS);
      await filterFindings(page, "severity", uiText(qaMessages.warningsFilter));
      await expectListedFindings(page, [PROBLEM_KEYS.glossary, PROBLEM_KEYS.spelling]);
      await filterFindings(page, "check", uiText(qaCheckMessages.spelling));
      await expectListedFindings(page, [PROBLEM_KEYS.spelling]);
      await page
        .getByRole("button", { name: uiText(viewToolbarMessages.clearFilters), exact: true })
        .click();
      await expectListedFindings(page, ALL_KEYS);
      await filterFindings(page, "check", uiText(qaCheckMessages.numbers_mismatch));
      await expectListedFindings(page, [PROBLEM_KEYS.numbers]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey qa.ignore
  it(
    "keeps an ignored finding ignored through the next scan, until someone reopens it",
    async () => {
      const { page, project } = await provisionQaProject();
      const first = await runScan(page, project);
      await ignoreWithReason(page, PROBLEM_KEYS.numbers, REASON);
      const ignored = {
        status: "ignored",
        ignoreReason: REASON,
        reviewedByUserId: project.userId,
      };
      await vi.waitFor(async () => {
        expect(await readFinding(first.id, PROBLEM_KEYS.numbers)).toMatchObject(ignored);
      }, SAVED);
      await expectListedFindings(page, [PROBLEM_KEYS.glossary, PROBLEM_KEYS.spelling]);

      const second = await runScan(page, project);
      expect(await readFinding(second.id, PROBLEM_KEYS.numbers)).toMatchObject(ignored);
      await expectListedFindings(page, [PROBLEM_KEYS.glossary, PROBLEM_KEYS.spelling]);
      await showFindingStatus(page, "ignored");
      await expectListedFindings(page, [PROBLEM_KEYS.numbers]);

      const panel = await openFinding(page, PROBLEM_KEYS.numbers);
      await panel.getByText(REASON, { exact: true }).waitFor({ state: "visible" });
      await panel.getByRole("button", { name: uiText(qaMessages.undo), exact: true }).click();
      // Both scans' copies: an ignored one left behind would be carried into the next scan.
      for (const run of [first, second]) {
        await vi.waitFor(async () => {
          expect(await readFinding(run.id, PROBLEM_KEYS.numbers)).toMatchObject({
            status: "open",
            ignoreReason: null,
          });
        }, SAVED);
      }
      await showFindingStatus(page, "open");
      await expectListedFindings(page, ALL_KEYS);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey qa.ignore.back
  it(
    "brings an ignored finding back when its translation changes",
    async () => {
      const { page, project, file } = await provisionQaProject();
      const first = await runScan(page, project);
      await ignoreWithReason(page, PROBLEM_KEYS.numbers, REASON);
      await vi.waitFor(async () => {
        expect((await readFinding(first.id, PROBLEM_KEYS.numbers)).status).toBe("ignored");
      }, SAVED);

      // Still the wrong number, but not the translation the reason was given for.
      const changed = "Votre essai dure 16 jours";
      await changeTranslation(file.keyIds[PROBLEM_KEYS.numbers]!, changed);
      const second = await runScan(page, project);
      expect(await readFinding(second.id, PROBLEM_KEYS.numbers)).toMatchObject({
        status: "open",
        ignoreReason: null,
        targetText: changed,
      });
      await expectListedFindings(page, ALL_KEYS);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey qa.fix
  it(
    "drops a finding once Fix in editor led to the fix",
    async () => {
      const { page, project, file } = await provisionQaProject();
      const first = await runScan(page, project);
      const panel = await openFinding(page, PROBLEM_KEYS.numbers);
      // The editor introduces itself on a first visit. Clear what an earlier test left behind.
      await page.evaluate(() => localStorage.clear());
      await forgetEditorTips(project.organizationId);
      await panel.getByRole("link", { name: uiText(qaMessages.review), exact: true }).click();
      await page.waitForURL(
        (url) =>
          url.pathname.endsWith(`/projects/${project.projectId}/files/content-editor`) &&
          url.searchParams.get("sourcePath") === file.sourcePath,
        { timeout: 60_000 },
      );
      const segment = editorRow(page, "Your trial lasts 14 days");
      await segment
        .and(page.locator("[data-focused]"))
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });

      const fixed = "Votre essai dure 14 jours";
      await saveDraft(page, segment, fixed);
      await vi.waitFor(async () => {
        const saved = await readTranslations(project.projectId);
        expect(saved[PROBLEM_KEYS.numbers]!.text).toBe(fixed);
      }, SAVED);

      const second = await runScan(page, project);
      expect((await readRunFindings(second.id)).map((finding) => finding.key)).toEqual([
        PROBLEM_KEYS.glossary,
        PROBLEM_KEYS.spelling,
      ]);
      // The first scan's finding is closed as fixed, not deleted and not left open.
      expect((await readFinding(first.id, PROBLEM_KEYS.numbers)).status).toBe("resolved");
      expect(await countOpenFindings(project.projectId, PROBLEM_KEYS.numbers)).toBe(0);
      await showFindingStatus(page, "all");
      await expectListedFindings(page, [PROBLEM_KEYS.glossary, PROBLEM_KEYS.spelling]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey qa.fix > qa.fix.one-click
  it(
    "replaces a misspelled word and a term left in English with one click each",
    async () => {
      const WELCOME = "Welcome to your workspace";
      const OPEN_CART = "Open your cart";
      const { page, project, file } = await provisionQaProject([
        { key: "home.welcome", sourceText: WELCOME, text: "Bienvenue dans votre espacce" },
        { key: "cart.open", sourceText: OPEN_CART, text: "Ouvrez votre cart" },
      ]);
      await openContentEditor(page, project, file.sourcePath);

      for (const { key, sourceText, suggestion, fixed } of [
        {
          key: "home.welcome",
          sourceText: WELCOME,
          suggestion: "espace",
          fixed: "Bienvenue dans votre espace",
        },
        // The glossary wants "panier" for "cart".
        {
          key: "cart.open",
          sourceText: OPEN_CART,
          suggestion: "panier",
          fixed: "Ouvrez votre panier",
        },
      ]) {
        const row = editorRow(page, sourceText);
        await openRow(row);
        const issues = row.getByTestId("content-editor-inline-qa");
        await issues
          .getByText(uiText(rowChecksMessages.qaIssueSuggested, { suggestion }))
          .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
        await issues
          .getByRole("button", { name: uiText(rowChecksMessages.qaIssueFix), exact: true })
          .click({ timeout: UI_TIMEOUT_MS });
        await vi.waitFor(async () => expect(await rowText(row)).toBe(fixed), SAVED);
        // The checks run again on the new text and find nothing.
        await issues.waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });

        expect((await saveRowDraft(page, row)).ok()).toBe(true);
        await vi.waitFor(async () => {
          expect((await readTranslations(project.projectId))[key]!.text).toBe(fixed);
        }, SAVED);
      }
    },
    TEST_TIMEOUT_MS,
  );

  // @journey qa.fix.next
  it(
    "goes from finding to finding and closes the details with the keyboard",
    async () => {
      const { page, project } = await provisionQaProject();
      // The list sorts findings of one severity and language by key.
      const keys = ["a.first", "b.second", "c.third"] as const;
      await seedScannedFindings(project, keys);
      await openProjectQa(page, project);
      await expectListedFindings(page, keys);
      const panel = page.getByRole("complementary", {
        name: uiText(qaFindingsTableMessages.detailsLabel),
        exact: true,
      });
      const expectOpen = async (index: number) => {
        const position = { position: index + 1, count: keys.length };
        await panel
          .getByText(uiText(qaFindingsTableMessages.position, position), { exact: true })
          .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
        await panel.getByText(keys[index]!, { exact: true }).waitFor({ state: "visible" });
        for (const [other, key] of keys.entries()) {
          const current = await findingRow(page, key).getAttribute("aria-current");
          expect(current, key).toBe(other === index ? "true" : null);
        }
      };

      expect(await panel.count()).toBe(0);
      for (const index of [0, 1, 2]) {
        await page.keyboard.press(QA_NEXT_KEY);
        await expectOpen(index);
      }
      // The last finding stays open: the list does not start again.
      await page.keyboard.press(QA_NEXT_KEY);
      await expectOpen(2);
      await page.keyboard.press(QA_PREVIOUS_KEY);
      await expectOpen(1);

      // The address is a link to the open finding, and Back closes it.
      await page.reload();
      await expectOpen(1);
      await page.keyboard.press("Escape");
      await panel.waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
      expect(page.url()).not.toContain("finding=");
      await openFinding(page, keys[0]);
      await expectOpen(0);
      await page.goBack();
      await panel.waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
      expect(new URL(page.url()).pathname).toMatch(/\/qa$/);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey qa.query
  it(
    "creates a query that links back to the string",
    async () => {
      const { page, project, file } = await provisionQaProject();
      const run = await runScan(page, project);
      const finding = await readFinding(run.id, PROBLEM_KEYS.numbers);

      await findingCheckbox(page, PROBLEM_KEYS.numbers).click({ timeout: UI_TIMEOUT_MS });
      await page
        .getByRole("button", { name: uiText(qaMessages.createSelected, { count: 1 }), exact: true })
        .click();

      const readIssues = () =>
        db
          .select()
          .from(schema.issueSheetIssues)
          .where(eq(schema.issueSheetIssues.projectId, project.projectId));
      await vi.waitFor(async () => expect(await readIssues()).toHaveLength(1), SAVED);
      const [issue] = await readIssues();
      expect(issue).toMatchObject({
        issueType: "qa_failure",
        status: "open",
        targetLocale: "fr-FR",
        sourcePath: file.sourcePath,
        segmentId: PROBLEM_KEYS.numbers,
        translationKeyId: file.keyIds[PROBLEM_KEYS.numbers],
        linkKind: "content_editor_segment",
        reporterUserId: project.userId,
        metadata: { qaFinding: { findingId: finding.id, runId: run.id } },
      });
      // The finding itself stays open: the query is about it, not its answer.
      expect((await readFinding(run.id, PROBLEM_KEYS.numbers)).status).toBe("open");

      const panel = await openFinding(page, PROBLEM_KEYS.numbers);
      await panel
        .getByRole("link", { name: issue!.identifier!, exact: true })
        .click({ timeout: UI_TIMEOUT_MS });
      const openInEditor = { name: uiText(issueStatusPanelMessages.openInEditor) };
      // Our own pages open in the same tab.
      await page
        .getByRole("button", openInEditor)
        .or(page.getByRole("link", openInEditor))
        .first()
        .click({ timeout: 60_000 });
      await editorRow(page, "Your trial lasts 14 days")
        .and(page.locator("[data-focused]"))
        .waitFor({ timeout: 60_000 });
      expect(page.context().pages()).toHaveLength(1);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey qa.score
  it(
    "scores a scan from its findings, on the page and in the scorecard",
    async () => {
      const { page, project } = await provisionQaProject();
      await changeQaSettings(page, project, "tabScore", async (dialog) => {
        await dialog
          .getByRole("checkbox", { name: uiText(qaSettingsDialogMessages.scoringToggle) })
          .click();
        await dialog
          .getByRole("textbox", {
            name: uiText(qaSettingsDialogMessages.passThreshold),
            exact: true,
          })
          .fill("80");
      });

      // An error costs 5 points and a warning 1, over 15 source words: 100 × (1 − 7 ÷ 15).
      const run = await runScan(page, project);
      expect(run.summary.quality).toMatchObject({
        threshold: 80,
        score: 53.33,
        passed: false,
        wordCount: 15,
        penaltyPoints: 7,
        criticalCount: 0,
      });
      await page.getByText("53.3", { exact: true }).waitFor({ timeout: UI_TIMEOUT_MS });
      await page
        .getByText(uiText(qaOverviewMessages.qualityFailedDetail, { count: 1, threshold: "80" }))
        .waitFor();

      await page
        .getByRole("button", { name: uiText(qaProjectMessages.exportScorecard), exact: true })
        .click();
      const [download] = await Promise.all([
        page.waitForEvent("download", { timeout: 60_000 }),
        page.getByRole("menuitem", { name: uiText(qaMessages.exportCsv), exact: true }).click(),
      ]);
      const rows = parseCsvRows((await readPlaywrightDownload(download)).toString("utf8"));
      // Its columns are a fixed English format: language, score, passed, points, critical, words.
      const scores = rows.find(([first]) => first === "fr-FR");
      expect(scores?.slice(0, 6)).toEqual(["fr-FR", "53.33", "no", "7", "0", "15"]);
      const headerIndex = rows.findIndex((row) => row.includes("Key") && row.includes("Check"));
      const header = rows[headerIndex]!;
      const column = (row: string[], name: string) => row[header.indexOf(name)];
      expect(
        rows
          .slice(headerIndex + 1)
          .filter((row) => row.length === header.length)
          .map((row) => ["Key", "Check", "Severity", "Points", "Status"].map((n) => column(row, n)))
          .toSorted(),
      ).toEqual([
        [PROBLEM_KEYS.glossary, "glossary_violation", "minor", "1", "open"],
        [PROBLEM_KEYS.spelling, "spelling", "minor", "1", "open"],
        [PROBLEM_KEYS.numbers, "numbers_mismatch", "major", "5", "open"],
      ]);

      // An ignored finding costs nothing, without another scan: 100 × (1 − 2 ÷ 15) passes.
      await ignoreWithReason(page, PROBLEM_KEYS.numbers, REASON);
      await vi.waitFor(async () => {
        const [stored] = await db
          .select({ summary: schema.translationQaRuns.summary })
          .from(schema.translationQaRuns)
          .where(eq(schema.translationQaRuns.id, run.id));
        expect(stored!.summary.quality).toMatchObject({ score: 86.67, passed: true });
      }, SAVED);
      await page.getByText("86.7", { exact: true }).waitFor({ timeout: UI_TIMEOUT_MS });
      await page
        .getByText(uiText(qaOverviewMessages.qualityPassedDetail, { threshold: "80" }))
        .waitFor();
    },
    TEST_TIMEOUT_MS,
  );

  // @journey qa.ignore
  it(
    "ignores several findings together or none of them",
    async () => {
      const { page, project } = await provisionQaProject();
      const run = await runScan(page, project);
      await page
        .getByRole("checkbox", {
          name: uiText(qaMessages.selectAllOpen, { count: 3 }),
          exact: true,
        })
        .click({ timeout: UI_TIMEOUT_MS });
      const ignoreSelected = async (count: number) => {
        await page
          .getByRole("button", { name: uiText(qaMessages.ignoreSelected, { count }), exact: true })
          .click({ timeout: UI_TIMEOUT_MS });
        await page
          .getByRole("menuitem", { name: uiText(qaMessages.ignoreFalsePositive), exact: true })
          .click();
      };
      const readReviews = async () =>
        (await readRunFindings(run.id)).map(({ key, status, ignoreReason }) => ({
          key,
          status,
          ignoreReason,
        }));

      // One of the three goes away after the page listed it.
      await db
        .delete(schema.translationQaFindings)
        .where(
          and(
            eq(schema.translationQaFindings.runId, run.id),
            eq(schema.translationQaFindings.key, PROBLEM_KEYS.numbers),
          ),
        );
      await ignoreSelected(3);
      await page
        .getByText(uiText(qaMessages.bulkIgnoreFailed, { count: 3 }), { exact: true })
        .first()
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      expect(await readReviews()).toEqual([
        { key: PROBLEM_KEYS.glossary, status: "open", ignoreReason: null },
        { key: PROBLEM_KEYS.spelling, status: "open", ignoreReason: null },
      ]);

      // The page has read the list again, and keeps the other two selected.
      await ignoreSelected(2);
      const ignoreReason = uiText(qaMessages.ignoreFalsePositive);
      await vi.waitFor(async () => {
        expect(await readReviews()).toEqual([
          { key: PROBLEM_KEYS.glossary, status: "ignored", ignoreReason },
          { key: PROBLEM_KEYS.spelling, status: "ignored", ignoreReason },
        ]);
      }, SAVED);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey qa.ignore.refused
  it(
    "does not let a translator ignore a finding that must be fixed",
    async () => {
      const { page, admin, project } = await provisionQaProject(undefined, { dismissible: false });
      const run = await runScan(page, project);
      const mustFix = await readFinding(run.id, PROBLEM_KEYS.numbers);
      const dismissible = await readFinding(run.id, PROBLEM_KEYS.spelling);
      const translator = await signInMember(page, admin, "translator");

      await openProjectQa(page, project);
      await ignoreWithReason(page, PROBLEM_KEYS.numbers, REASON);
      await page
        .getByText(uiText(qaMessages.reviewError), { exact: true })
        .first()
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      expect(await readFinding(run.id, PROBLEM_KEYS.numbers)).toEqual(mustFix);

      const refused = { status: 403, body: { error: "qa_finding_must_fix" } };
      const review = { status: "ignored", reason: REASON };
      expect(
        await requestAs(translator, "PATCH", `/qa-reports/findings/${mustFix.id}`, review),
      ).toMatchObject(refused);
      // Nor along with one they may ignore, which then stays open too.
      expect(
        await requestAs(translator, "POST", "/qa-reports/findings/review", {
          ...review,
          findingIds: [dismissible.id, mustFix.id],
        }),
      ).toMatchObject(refused);
      expect(await readFinding(run.id, PROBLEM_KEYS.numbers)).toEqual(mustFix);
      expect(await readFinding(run.id, PROBLEM_KEYS.spelling)).toEqual(dismissible);

      expect(
        await requestAs(translator, "PATCH", `/qa-reports/findings/${dismissible.id}`, review),
      ).toMatchObject({ status: 200 });
      expect(await readFinding(run.id, PROBLEM_KEYS.spelling)).toMatchObject({
        status: "ignored",
        reviewedByUserId: translator.userId,
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey qa.workspace
  it(
    "shows on the workspace page only the projects the person can open",
    async () => {
      const { page, admin, project } = await provisionQaProject();
      const hidden = await provisionNativeProjectFixture(admin, "Other team E2E");
      await setProjectTeam(
        hidden.projectId,
        await createTeam(project.organizationId, "Other team"),
      );
      await seedScannedFinding(project, "shared.title");
      const { findingId, runId } = await seedScannedFinding(hidden, "hidden.title");

      const openWorkspaceQa = () =>
        openPage(page, organizationPath(project.organizationSlug, "/qa"), "page-qa");
      const projectNames = async () => {
        await page
          .getByRole("tab", { name: uiText(qaMessages.projects), exact: true })
          .click({ timeout: UI_TIMEOUT_MS });
        const rows = page
          .getByRole("table", { name: uiText(qaMessages.projects), exact: true })
          .getByRole("row")
          .filter({ has: page.getByRole("cell") });
        await rows.first().waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
        // The first cell holds the project's name, then how often it is scanned.
        const cells = await Promise.all(
          (await rows.all()).map((row) => row.getByRole("cell").first().innerText()),
        );
        return cells.map((text) => text.split("\n")[0]!.trim()).toSorted();
      };

      const translator = await signInMember(page, admin, "translator");
      await openWorkspaceQa();
      await expectListedFindings(page, ["shared.title"]);
      expect(await projectNames()).toEqual([project.projectName]);

      // Nor does the API tell them about it, or let them change it.
      const reports = await requestAs(translator, "GET", "/qa-reports");
      expect(reports.status).toBe(200);
      expect(JSON.stringify(reports.body)).toContain(project.projectId);
      expect(JSON.stringify(reports.body)).not.toContain(hidden.projectId);
      const findings = await requestAs(translator, "GET", "/qa-reports/findings?status=all");
      expect(findings.status).toBe(200);
      expect(findings.body).toMatchObject({ total: 1, findings: [{ key: "shared.title" }] });
      expect(
        await requestAs(translator, "POST", "/qa-reports/findings/review", {
          findingIds: [findingId],
          status: "ignored",
          reason: REASON,
        }),
      ).toMatchObject({ status: 400, body: { error: "qa_finding_not_found" } });
      expect((await readFinding(runId, "hidden.title")).status).toBe("open");

      // An admin sees every project's.
      await page.context().clearCookies();
      await loginAsIdentity(page, admin);
      await openWorkspaceQa();
      await expectListedFindings(page, ["shared.title", "hidden.title"]);
      expect(await projectNames()).toEqual([project.projectName, hidden.projectName].toSorted());
    },
    TEST_TIMEOUT_MS,
  );

  // @journey qa.score.ai
  it(
    "scores translations with AI, marks a serious error and asks about each text once",
    async () => {
      const estimates = schema.translationQualityEstimates;
      const findings = schema.translationQaFindings;
      const id = randomUUID().slice(0, 8);
      const major = `Payer MOCK_AI_MQM_major ${id}`;
      const { page, project } = await provisionQaProject([
        { key: "quality.clean", sourceText: "Save your changes", text: `Enregistrer ${id}` },
        { key: "quality.minor", sourceText: "Read more", text: `Lire MOCK_AI_MQM_minor ${id}` },
        { key: "quality.major", sourceText: "Pay now", text: major },
      ]);
      await db
        .update(schema.projects)
        .set({
          qaCheckPolicy: {
            ...DEFAULT_QA_POLICY,
            quality_estimate: { enabled: true, severity: "warning" },
          },
        })
        .where(eq(schema.projects.id, project.projectId));

      const run = await runScan(page, project);
      const scores = await db
        .select({ key: schema.projectTranslationKeys.key, score: estimates.score })
        .from(estimates)
        .innerJoin(
          schema.projectTranslationKeys,
          eq(schema.projectTranslationKeys.id, estimates.translationKeyId),
        )
        .where(eq(estimates.projectId, project.projectId));
      expect(Object.fromEntries(scores.map(({ key, score }) => [key, score]))).toEqual({
        "quality.clean": 97,
        "quality.minor": 75,
        "quality.major": 55,
      });

      // A project's threshold is 70 at first, so the small error is no finding.
      const message = "The AI mock calls this a major mistranslation.";
      const readErrors = (runId: string) =>
        db
          .select({
            key: findings.key,
            severity: findings.severity,
            message: findings.message,
            dimension: findings.mqmDimension,
            mqmSeverity: findings.mqmSeverity,
            words: findings.relatedTokens,
          })
          .from(findings)
          .where(and(eq(findings.runId, runId), eq(findings.checkType, "quality_estimate")));
      const expected = [
        {
          key: "quality.major",
          severity: "error",
          message,
          dimension: "accuracy",
          mqmSeverity: "major",
          words: ["MOCK_AI_MQM_major"],
        },
      ];
      expect(await readErrors(run.id)).toEqual(expected);
      const panel = await openFinding(page, "quality.major");
      await panel
        .getByText(message, { exact: true })
        .first()
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });

      // One request for the scores and one for the explanation. The next scan reuses both.
      const asked = await aiRequestsWithText(major);
      expect(asked.map(({ status }) => status)).toEqual([200, 200]);
      const secondRun = await runScan(page, project);
      expect(await readErrors(secondRun.id)).toEqual(expected);
      expect(await aiRequestsWithText(major)).toHaveLength(asked.length);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey qa.check.grammar
  it(
    "finds a grammar mistake with AI, suggests a fix and asks about each text once",
    async () => {
      const findings = schema.translationQaFindings;
      const id = randomUUID().slice(0, 8);
      const wrong = `Payer MOCK_AI_GRAMMAR maintenant ${id}`;
      const { page, project } = await provisionQaProject([
        { key: "grammar.clean", sourceText: "Save your changes", text: `Enregistrer tout ${id}` },
        { key: "grammar.wrong", sourceText: "Pay now", text: wrong },
      ]);
      const readMistakes = (runId: string) =>
        db
          .select({
            key: findings.key,
            severity: findings.severity,
            subcategory: findings.mqmSubcategory,
            words: findings.relatedTokens,
          })
          .from(findings)
          .where(and(eq(findings.runId, runId), eq(findings.checkType, "grammar")));

      // The check uses AI credit, so it is off until someone turns it on.
      const withoutGrammar = await runScan(page, project);
      expect(await readMistakes(withoutGrammar.id)).toEqual([]);
      expect(await aiRequestsWithText(wrong)).toEqual([]);

      await changeQaSettings(page, project, "tabChecks", (dialog) =>
        chooseQaLevel(
          qaLevelField(dialog, uiText(qaCheckMessages.grammar)),
          qaSettingsDialogMessages.levelWarning,
        ),
      );
      const run = await runScan(page, project);
      const expected = [
        {
          key: "grammar.wrong",
          severity: "warning",
          subcategory: "grammar",
          words: ["MOCK_AI_GRAMMAR", "corrected"],
        },
      ];
      expect(await readMistakes(run.id)).toEqual(expected);
      const panel = await openFinding(page, "grammar.wrong");
      await panel
        .getByText("The AI mock calls this a grammar mistake. Suggestion: corrected", {
          exact: true,
        })
        .first()
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });

      // The next scan reuses the answer, so an unchanged text is paid for once.
      expect(await aiRequestsWithText(wrong)).toHaveLength(1);
      const nextRun = await runScan(page, project);
      expect(await readMistakes(nextRun.id)).toEqual(expected);
      expect(await aiRequestsWithText(wrong)).toHaveLength(1);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey qa.check.typing
  it(
    "finds a grammar mistake while someone types, fixes it with one click and asks once",
    async () => {
      const id = randomUUID().slice(0, 8);
      const PAY = "Pay now";
      const clean = `Payer maintenant ${id}`;
      const wrong = `Payer MOCK_AI_GRAMMAR ${id}`;
      const fixed = `Payer corrected ${id}`;
      const { page, project, file } = await provisionQaProject(
        [
          { key: "grammar.live", sourceText: PAY, text: clean },
          { key: "grammar.other", sourceText: "Save your changes", text: `Tout enregistrer ${id}` },
        ],
        {},
        { checks: { grammar: { enabled: true, severity: "warning" } } },
      );
      await openContentEditor(page, project, file.sourcePath);
      const row = editorRow(page, PAY);
      const issues = row.getByTestId("content-editor-inline-qa");
      const suggestion = issues.getByText(
        uiText(rowChecksMessages.qaIssueSuggested, { suggestion: "corrected" }),
      );
      await typeTranslation(page, row, wrong);
      await suggestion.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      // Nothing was saved or scanned, and AI read the text once, not every word as it was typed.
      expect((await readTranslations(project.projectId))["grammar.live"]!.text).toBe(clean);
      expect(await readRuns(project.projectId)).toEqual([]);
      expect(await aiRequestsWithText(wrong)).toHaveLength(1);

      // Coming back to the string shows the mistake again without asking again.
      await openRow(editorRow(page, "Save your changes"));
      await openRow(row);
      await suggestion.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      expect(await aiRequestsWithText(wrong)).toHaveLength(1);

      await issues
        .getByRole("button", { name: uiText(rowChecksMessages.qaIssueFix), exact: true })
        .click({ timeout: UI_TIMEOUT_MS });
      await vi.waitFor(async () => expect(await rowText(row)).toBe(fixed), SAVED);
      await suggestion.waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey qa.check.characters
  it(
    "finds a wrong character in Japanese, in a scan and in the editor",
    async () => {
      const OPINION = "Tell us your opinion";
      const id = randomUUID().slice(0, 8);
      const wrong = `お客様の以見をお聞かせください ${id}`;
      const { page, project, file } = await provisionQaProject(
        [{ key: "japanese.opinion", sourceText: OPINION }],
        {},
        {
          checks: { spelling: { enabled: true, severity: "warning", ai: true } },
          targetLocales: ["ja-JP"],
        },
      );
      await seedTranslations(project, "ja-JP", {
        "japanese.opinion": { text: wrong, status: "needs_review" },
      });

      const run = await runScan(page, project);
      const findings = await readRunFindings(run.id);
      expect(
        findings.map(({ checkType, category, relatedTokens }) => [
          checkType,
          category,
          relatedTokens,
        ]),
      ).toEqual([["spelling", "spelling", ["以見", "意見"]]]);
      // AI read the spelling, so the scan does not say that it was skipped.
      expect(run.summary.skippedChecksByLocale).toEqual({});

      await openContentEditor(page, project, file.sourcePath, undefined, "ja-JP");
      const row = editorRow(page, OPINION);
      await openRow(row);
      const issues = row.getByTestId("content-editor-inline-qa");
      await issues
        .getByText(uiText(rowChecksMessages.qaIssueSuggested, { suggestion: "意見" }))
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      await issues
        .getByRole("button", { name: uiText(rowChecksMessages.qaIssueFix), exact: true })
        .click({ timeout: UI_TIMEOUT_MS });
      await vi.waitFor(
        async () => expect(await rowText(row)).toBe(wrong.replace("以見", "意見")),
        SAVED,
      );
      await issues.waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
      // The editor used the scan's answer for the saved text.
      expect(await aiRequestsWithText(wrong)).toHaveLength(1);
    },
    TEST_TIMEOUT_MS,
  );
});
