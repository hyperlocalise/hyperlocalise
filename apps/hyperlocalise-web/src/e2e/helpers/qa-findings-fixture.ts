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

import { and, desc, eq, sql } from "drizzle-orm";
import type { Locator, Page } from "playwright";
import type { MessageDescriptor } from "react-intl";
import { expect, vi } from "vite-plus/test";

import { qaSettingsDialogMessages } from "@/packages/qa/setting-checks/qa-settings-dialog.messages";
import { qaProjectMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/qa/qa-project.messages";
import { qaScanMessages } from "@/packages/qa/following-scans/qa-scan.messages";
import { qaFindingsTableMessages } from "@/packages/qa/reviewing-findings/qa-findings-table.messages";
import { qaCheckMessages } from "@/packages/qa/setting-checks/qa-check-label.messages";
import { qaMessages } from "@/packages/qa/reviewing-findings/qa.messages";
import { viewToolbarMessages } from "@/components/ui/view-toolbar.messages";
import { db, schema } from "@/lib/database/client";
import { DEFAULT_QA_POLICY, type QaCheckPolicy } from "@/packages/qa/setting-checks/qa-policy";
import { initialTranslationQaScanProgress } from "@/lib/qa/qa-scan-progress";

import { organizationPath } from "../constants";
import { getE2ePage, loginAsAdmin, openDialog, openPage } from "../fixtures/browser";
import {
  provisionEditorFixture,
  seedSourceFile,
  type SeededString,
} from "./content-editor-fixture";
import { attachGlossary } from "./glossary-access-fixture";
import type { NativeProjectFixture } from "./issue-sheet-fixture";
import { seedGlossary } from "./library-fixture";
import { BACKGROUND_WORK } from "./public-api";
import { escapeRegExp, uiPattern, uiText } from "./ui-text";

const UI_TIMEOUT_MS = 30_000;
const HOUR_MS = 60 * 60 * 1000;
/** `MAX_QA_SCAN_RESUMES` in lib/qa/qa-scan-recovery.ts, which loads the scan's whole runtime. */
export const RESUMES_ALLOWED = 3;

/** The string each check finds a problem in, and the check's one finding. */
export const PROBLEM_KEYS = {
  glossary: "cart.open",
  numbers: "trial.length",
  spelling: "home.welcome",
} as const;

/**
 * One string with one problem for each check, and one with none. The project's glossary wants
 * "panier" for "cart". The source texts have 15 words in all, which the quality score divides by.
 */
export const PROBLEM_STRINGS = [
  { key: PROBLEM_KEYS.glossary, sourceText: "Open your cart", text: "Ouvrez votre chariot" },
  {
    key: PROBLEM_KEYS.numbers,
    sourceText: "Your trial lasts 14 days",
    text: "Votre essai dure 15 jours",
  },
  {
    key: PROBLEM_KEYS.spelling,
    sourceText: "Welcome to your workspace",
    text: "Bienvenue dans votre espacce",
  },
  {
    key: "settings.save",
    sourceText: "Save your changes",
    text: "Enregistrez vos modifications",
  },
] as const satisfies readonly SeededString[];

/** A finding as these tests read it. */
export type StoredFinding = Awaited<ReturnType<typeof readRunFindings>>[number];

/**
 * Signs in as an admin with a project that has these strings, the glossary they break and the
 * Numbers check, which is off by default, on as an error.
 */
export async function provisionQaProject(
  strings: readonly SeededString[] = PROBLEM_STRINGS,
  numbers: Partial<QaCheckPolicy["numbers_mismatch"]> = {},
  options: { checks?: Partial<QaCheckPolicy>; targetLocales?: string[] } = {},
) {
  const page = getE2ePage();
  await page.context().clearCookies();
  const admin = await loginAsAdmin(page);
  const { project, file } = await provisionEditorFixture(admin, strings, options);
  const glossary = await seedGlossary(project.organizationId, {
    concepts: { cart: { "en-US": "cart", "fr-FR": "panier" } },
  });
  await attachGlossary(project, glossary.id);
  await db
    .update(schema.projects)
    .set({
      qaCheckPolicy: {
        ...DEFAULT_QA_POLICY,
        numbers_mismatch: { enabled: true, severity: "error", ...numbers },
        ...options.checks,
      },
    })
    .where(eq(schema.projects.id, project.projectId));
  return { page, admin, project, file };
}

// ---------------------------------------------------------------------------------------------
// Scans
// ---------------------------------------------------------------------------------------------

/** The project's scans, newest first. */
export async function readRuns(projectId: string) {
  return db
    .select()
    .from(schema.translationQaRuns)
    .where(eq(schema.translationQaRuns.projectId, projectId))
    .orderBy(desc(schema.translationQaRuns.createdAt));
}

/**
 * Which checker a scan must have used. `cli` is production's: `hl validate` in the sandbox, a page
 * at a time. When that fails, a scan still succeeds through go-svc, one string at a time, so
 * nothing but this check would show it.
 */
type ScanChecker = "cli" | "fallback";

type ScannedProject = Pick<NativeProjectFixture, "projectId" | "organizationSlug">;

/**
 * Waits until the project has one more scan than `before`, and it succeeded. Returns that scan.
 * Fails at once, with the scan's error, when the scan fails, and when it did not use `checker`.
 */
export async function waitForNextRun(
  projectId: string,
  before: number,
  checker: ScanChecker = "cli",
) {
  const run = await vi.waitFor(async () => {
    const runs = await readRuns(projectId);
    expect(runs).toHaveLength(before + 1);
    expect(["succeeded", "failed"]).toContain(runs[0]!.status);
    return runs[0]!;
  }, BACKGROUND_WORK);
  if (run.status === "failed") {
    throw new Error(`Scan ${run.id} failed with ${run.errorCode}: ${run.errorMessage}`);
  }
  const usedFallback = run.summary.fallbackSegmentCount !== undefined;
  expect(
    usedFallback ? "fallback" : "cli",
    `Scan ${run.id} checked ${run.summary.fallbackSegmentCount ?? 0} strings one at a time in go-svc. ` +
      'Look for "page validate failed" in the web container\'s log.',
  ).toBe(checker);
  return run;
}

/** Runs a scan from the project's QA page, waits for it, and shows its results. */
export async function runScan(page: Page, project: ScannedProject, checker?: ScanChecker) {
  const { length: before } = await readRuns(project.projectId);
  await openProjectQa(page, project);
  await page
    .getByRole("button", {
      // Before the first scan, the notice on the page has the button.
      name: uiText(before === 0 ? qaScanMessages.runFirstScan : qaProjectMessages.run),
      exact: true,
    })
    .click({ timeout: UI_TIMEOUT_MS });
  const run = await waitForNextRun(project.projectId, before, checker);
  await openProjectQa(page, project);
  return run;
}

/**
 * Adds a scan that go-svc has saved as running and that no workflow works on, and returns its id.
 * It last made progress an hour ago unless `lastProgressAt` says otherwise. The scheduled job
 * restarts a scan after 20 minutes without progress, up to `RESUMES_ALLOWED` times.
 */
export async function seedStuckScan(
  project: NativeProjectFixture,
  {
    resumeCount = 0,
    lastProgressAt = new Date(Date.now() - HOUR_MS),
  }: { resumeCount?: number; lastProgressAt?: Date } = {},
) {
  const [settings] = await db
    .select({ checkPolicy: schema.projects.qaCheckPolicy })
    .from(schema.projects)
    .where(eq(schema.projects.id, project.projectId));
  const [stuck] = await db
    .insert(schema.translationQaRuns)
    .values({
      organizationId: project.organizationId,
      projectId: project.projectId,
      trigger: "manual",
      status: "running",
      createdByUserId: project.userId,
      checkPolicy: settings!.checkPolicy ?? DEFAULT_QA_POLICY,
      leaseId: randomUUID(),
      progress: initialTranslationQaScanProgress(),
      resumeCount,
      summary: { byCheckType: {}, bySeverity: {}, byLocale: {} },
      startedAt: lastProgressAt,
      updatedAt: lastProgressAt,
    })
    .returning({ id: schema.translationQaRuns.id });
  return stuck!.id;
}

/** A scan's findings by string key. */
export async function readRunFindings(runId: string) {
  return db
    .select({
      id: schema.translationQaFindings.id,
      key: schema.translationQaFindings.key,
      checkType: schema.translationQaFindings.checkType,
      category: schema.translationQaFindings.category,
      relatedTokens: schema.translationQaFindings.relatedTokens,
      severity: schema.translationQaFindings.severity,
      status: schema.translationQaFindings.status,
      ignoreReason: schema.translationQaFindings.ignoreReason,
      reviewedByUserId: schema.translationQaFindings.reviewedByUserId,
      targetText: schema.translationQaFindings.targetText,
    })
    .from(schema.translationQaFindings)
    .where(eq(schema.translationQaFindings.runId, runId))
    .orderBy(schema.translationQaFindings.key);
}

/** The scan's only finding on a string. */
export async function readFinding(runId: string, key: string) {
  const findings = (await readRunFindings(runId)).filter((finding) => finding.key === key);
  expect(findings, `findings on ${key}`).toHaveLength(1);
  return findings[0]!;
}

/** How many findings a string has that are still open, in any scan. */
export async function countOpenFindings(projectId: string, key: string) {
  return db.$count(
    schema.translationQaFindings,
    and(
      eq(schema.translationQaFindings.projectId, projectId),
      eq(schema.translationQaFindings.key, key),
      eq(schema.translationQaFindings.status, "open"),
    ),
  );
}

/** Changes a string's stored French translation, as an import or another person would. */
export async function changeTranslation(translationKeyId: string, text: string) {
  await db
    .update(schema.projectTranslations)
    .set({ text })
    .where(
      and(
        eq(schema.projectTranslations.translationKeyId, translationKeyId),
        eq(schema.projectTranslations.targetLocale, "fr-FR"),
      ),
    );
}

/**
 * Moves the project's scans a day back, so that its next daily scan is due: a project gets one
 * scheduled scan a day, and none within 20 hours of the last scan.
 */
export async function moveScansBackOneDay(projectId: string) {
  const { translationQaRuns: runs, projects } = schema;
  await db
    .update(runs)
    .set({
      createdAt: sql`${runs.createdAt} - interval '1 day'`,
      completedAt: sql`${runs.completedAt} - interval '1 day'`,
    })
    .where(eq(runs.projectId, projectId));
  await db
    .update(projects)
    .set({ qaScanLastRunAt: sql`${projects.qaScanLastRunAt} - interval '1 day'` })
    .where(eq(projects.id, projectId));
}

/** Adds a finished scan with one open spelling finding, without running it. */
export async function seedScannedFinding(project: NativeProjectFixture, key: string) {
  const { runId, findingIds } = await seedScannedFindings(project, [key]);
  return { runId, findingId: findingIds[0]! };
}

/**
 * Adds a file with these strings, and a finished scan with an open spelling finding on each, without
 * running it. The page only lets people select a finding whose string still has the text it was
 * found in.
 */
export async function seedScannedFindings(project: NativeProjectFixture, keys: readonly string[]) {
  const { organizationId, projectId } = project;
  const now = new Date();
  const count = keys.length;
  const texts = { sourceText: "Workspace", targetText: "Espacce" };
  const { keyIds } = await seedSourceFile(
    project,
    `locales/en/scanned-${randomUUID()}.json`,
    keys.map((key) => ({ key, sourceText: texts.sourceText, text: texts.targetText })),
  );
  const [run] = await db
    .insert(schema.translationQaRuns)
    .values({
      organizationId,
      projectId,
      trigger: "manual",
      status: "succeeded",
      segmentCount: count,
      findingCount: count,
      warningCount: count,
      summary: {
        byCheckType: { spelling: count },
        bySeverity: { warning: count },
        byLocale: { "fr-FR": count },
      },
      startedAt: now,
      completedAt: now,
    })
    .returning({ id: schema.translationQaRuns.id });
  const findings = await db
    .insert(schema.translationQaFindings)
    .values(
      keys.map((key) => ({
        runId: run!.id,
        organizationId,
        projectId,
        translationKeyId: keyIds[key]!,
        key,
        targetLocale: "fr-FR",
        checkType: "spelling",
        severity: "warning" as const,
        category: "spelling",
        message: '"espacce" may be misspelled.',
        ...texts,
      })),
    )
    .returning({ id: schema.translationQaFindings.id });
  return { runId: run!.id, findingIds: findings.map(({ id }) => id) };
}

// ---------------------------------------------------------------------------------------------
// The QA page
// ---------------------------------------------------------------------------------------------

export function openProjectQa(page: Page, project: ScannedProject) {
  return openPage(
    page,
    organizationPath(project.organizationSlug, `/projects/${project.projectId}/qa`),
    "page-project-qa",
  );
}

/** The level of a check in the open QA settings. */
export function qaLevelField(dialog: Locator, check: string) {
  return dialog.getByRole("combobox", {
    name: uiText(qaSettingsDialogMessages.levelLabel, { check }),
    exact: true,
  });
}

/** Chooses a level in the open QA settings. Each level goes on with what it means. */
export async function chooseQaLevel(field: Locator, level: MessageDescriptor) {
  await field.click();
  const option = field
    .page()
    .getByRole("option", { name: new RegExp(`^${escapeRegExp(uiText(level))}`) });
  await option.click();
  await option.waitFor({ state: "hidden" });
}

/** Opens the project's QA settings at a tab, changes them with `change`, and saves them. */
export async function changeQaSettings(
  page: Page,
  project: NativeProjectFixture,
  tab: "tabChecks" | "tabScore",
  change: (dialog: Awaited<ReturnType<typeof openDialog>>) => Promise<void>,
) {
  await openProjectQa(page, project);
  const dialog = await openDialog(
    page,
    page.getByRole("button", { name: uiText(qaProjectMessages.openSettings), exact: true }),
    uiText(qaSettingsDialogMessages.title),
  );
  await dialog.getByRole("tab", { name: uiText(qaSettingsDialogMessages[tab]) }).click();
  await change(dialog);
  await dialog.getByRole("button", { name: uiText(qaSettingsDialogMessages.saveSettings) }).click();
  await dialog.waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
}

function findingsList(page: Page) {
  return page.getByRole("group", { name: uiText(qaFindingsTableMessages.listLabel), exact: true });
}

/** The row of a string's finding, on the project's or the workspace's QA page. */
export function findingRow(page: Page, key: string) {
  return findingsList(page)
    .getByRole("listitem")
    .filter({ has: page.getByText(key, { exact: true }) });
}

/** The checkbox that selects a string's finding. */
export function findingCheckbox(page: Page, key: string) {
  return findingRow(page, key).getByRole("checkbox");
}

/** Opens a string's finding and returns the panel with its details and actions. */
export async function openFinding(page: Page, key: string) {
  const toggle = findingRow(page, key).locator("button[aria-expanded]");
  await toggle.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
  if ((await toggle.getAttribute("aria-expanded")) !== "true") {
    await toggle.click();
  }
  const panel = page.getByRole("complementary", {
    name: uiText(qaFindingsTableMessages.detailsLabel),
    exact: true,
  });
  await panel.getByText(key, { exact: true }).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
  return panel;
}

/**
 * Waits until the findings list shows these strings and no others, and the page counts them. A
 * finding that was just handled stays in the list with Undo, and doesn't count.
 */
export async function expectListedFindings(page: Page, keys: readonly string[]) {
  const listed = findingsList(page)
    .getByRole("listitem")
    .filter({
      hasNot: page.getByRole("button", { name: uiPattern(qaFindingsTableMessages.undoFor) }),
    });
  await page
    .getByRole("status")
    .filter({ hasText: uiText(qaMessages.resultCount, { count: keys.length }) })
    .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
  for (const key of keys) {
    await findingRow(page, key).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
  }
  await vi.waitFor(
    async () => {
      expect(await listed.count()).toBe(keys.length);
    },
    { timeout: UI_TIMEOUT_MS, interval: 250 },
  );
}

/** Shows the findings with this review status. The page starts with the open ones. */
export async function showFindingStatus(page: Page, status: "open" | "ignored" | "all") {
  const option = page
    .getByRole("group", { name: uiText(viewToolbarMessages.builtInViews), exact: true })
    .getByRole("button", { name: uiText(qaMessages[status]), exact: true });
  await option.click({ timeout: UI_TIMEOUT_MS });
  await vi.waitFor(async () => expect(await option.getAttribute("aria-pressed")).toBe("true"));
}

/** Filters the findings with an option of the column beside them. */
export async function filterFindings(page: Page, field: "severity" | "check", option: string) {
  const section = page.getByRole("region", {
    name: uiText(field === "check" ? qaCheckMessages.check : qaMessages[field]),
    exact: true,
  });
  const button = section
    .getByRole("button")
    .filter({ has: page.getByText(option, { exact: true }) });
  // The column starts with the largest counts.
  const showAll = section.locator("button[aria-expanded='false']");
  await section.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
  if ((await button.count()) === 0 && (await showAll.count()) > 0) await showAll.click();
  await button.click({ timeout: UI_TIMEOUT_MS });
  await vi.waitFor(async () => expect(await button.getAttribute("aria-pressed")).toBe("true"));
}

/** Ignores a string's only finding with a reason typed by hand. It must be listed. */
export async function ignoreWithReason(page: Page, key: string, reason: string) {
  const panel = await openFinding(page, key);
  await panel.getByRole("button", { name: uiText(qaMessages.ignore), exact: true }).click();
  await page
    .getByRole("menuitem", { name: uiText(qaMessages.ignoreOther), exact: true })
    .click({ timeout: UI_TIMEOUT_MS });
  await panel.getByRole("textbox", { name: uiText(qaMessages.reason) }).fill(reason);
  await panel.getByRole("button", { name: uiText(qaMessages.saveIgnore), exact: true }).click();
}
