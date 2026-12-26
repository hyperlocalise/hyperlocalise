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

import { and, eq, gt, inArray, sql } from "drizzle-orm";
import type { Locator, Page } from "playwright";
import type { MessageDescriptor } from "react-intl";
import { expect, vi } from "vite-plus/test";

import { budgetsTabMessages } from "@/packages/reports/reading-reports/budgets-tab.messages";
import { contributorsTabMessages } from "@/packages/reports/reading-reports/contributors-tab.messages";
import { postEditBandsTableMessages } from "@/packages/reports/showing-figures/post-edit-bands-table.messages";
import { costEstimateTabMessages } from "@/packages/reports/reading-reports/cost-estimate-tab.messages";
import { reportsFiltersMessages } from "@/packages/reports/filtering-reports/reports-filters.messages";
import { reportSectionMessages } from "@/packages/reports/showing-figures/report-section.messages";
import { reportFormatMessages } from "@/packages/reports/showing-figures/report-format.messages";
import { timeTabMessages } from "@/packages/reports/reading-reports/time-tab.messages";
import { logTimeDialogMessages } from "@/packages/reports/logging-time/log-time-dialog.messages";
import { wordCountsTabMessages } from "@/packages/reports/reading-reports/word-counts-tab.messages";
import type { PostEditBucket } from "@/lib/go-svc/go-svc-reports-api";
import { parseCsvRows } from "@/lib/csv/parse-csv-rows";
import { db, schema } from "@/lib/database/client";
import { insertJobs } from "@/lib/job-change-events/job-writes";
import type { CompletionSource } from "@/packages/reports/measuring-work/report-units";
import { MATCH_BUCKETS, type MatchBucket } from "@/packages/reports/measuring-work/match-bands";

import { organizationPath } from "../constants";
import { openPage } from "../fixtures/browser";
import { runCron } from "./cron";
import { downloadWith } from "./glossary-interchange-fixture";
import type { NativeProjectFixture } from "./issue-sheet-fixture";
import { BACKGROUND_WORK, publicApiJson, publicApiRequest } from "./public-api";
import { uiText } from "./ui-text";

const UI_TIMEOUT_MS = 30_000;
/** Long enough before any seeded work for the 28 days a report covers by default. */
const STARTED_DAYS_AGO = 60;
const SAVE_EVENTS = ["string_segment_translation_updated", "string_segment_approved"] as const;
const FIRST_EVENT_ID = "00000000-0000-0000-0000-000000000000";

type ProjectRef = Pick<NativeProjectFixture, "organizationId" | "projectId">;

// ---------------------------------------------------------------------------------------------
// Work, dated in the past: Reports leaves out saves from the last two minutes
// ---------------------------------------------------------------------------------------------

/** The UTC day this many days ago, as `YYYY-MM-DD`. Reports counts in UTC days. */
export function utcDay(daysAgo: number) {
  return new Date(Date.now() - daysAgo * 86_400_000).toISOString().slice(0, 10);
}

/** A time on a UTC day, noon unless another is given. */
export function utcTime(day: string, time = "12:00:00") {
  return new Date(`${day}T${time}Z`);
}

/**
 * Makes a workspace one that Reports has recorded for weeks. The first run that sees a workspace
 * records nothing: it only notes where to start.
 */
export async function startReporting(organizationId: string) {
  const startedAt = utcTime(utcDay(STARTED_DAYS_AGO));
  await db
    .insert(schema.reportingWorkspaces)
    .values({ organizationId, startedAt })
    .onConflictDoUpdate({
      target: schema.reportingWorkspaces.organizationId,
      set: { startedAt },
    });
  const position = { lastEventCreatedAt: startedAt, lastEventId: FIRST_EVENT_ID, startedAt };
  await db
    .insert(schema.reportingCaptureCursors)
    .values({ organizationId, ...position })
    .onConflictDoUpdate({ target: schema.reportingCaptureCursors.organizationId, set: position });
}

/**
 * Makes the next run read the workspace's saves from the start again. A run moves on to two
 * minutes ago, so it would pass over work seeded after it, which is older than that.
 */
export async function readSavesAgain(organizationId: string) {
  await startReporting(organizationId);
}

/**
 * Makes runs pass over what people have saved in the workspace so far. A run reads saves once they
 * are two minutes old, so a slow test would otherwise count them and a fast one would not.
 */
export async function skipSavesSoFar(organizationId: string) {
  const now = new Date();
  const position = { lastEventCreatedAt: now, lastEventId: FIRST_EVENT_ID, startedAt: now };
  await db
    .insert(schema.reportingCaptureCursors)
    .values({ organizationId, ...position })
    .onConflictDoUpdate({ target: schema.reportingCaptureCursors.organizationId, set: position });
}

/** One save of a string by a person, as the editor records it. */
export type SeededSave = {
  userId: string;
  keyId: string;
  at: Date;
  locale?: string;
  text?: string;
  /**
   * What the save is: text the person typed (when left out), machine text they kept as it was, or
   * text an AI agent saved, which no person finished.
   */
  work?: "typed" | "kept_machine_text" | "agent";
};

/**
 * Seeds saves of draft translations as the editor writes them: the translation, its version in
 * the history and the event in the activity log that Reports reads.
 */
export async function seedSaves(
  { organizationId, projectId }: ProjectRef,
  saves: readonly SeededSave[],
) {
  for (const save of saves) {
    const targetLocale = save.locale ?? "fr-FR";
    const text = save.text ?? `Translation ${randomUUID().slice(0, 8)}`;
    const byAgent = save.work === "agent";
    const actor = { actorKind: byAgent ? "agent" : "user", actorUserId: save.userId } as const;
    const written = {
      text,
      status: "draft",
      provenance: byAgent ? "agent" : "manual",
      origin: save.work && save.work !== "typed" ? "machine" : "human",
    } as const;
    await db.transaction(async (tx) => {
      const [translation] = await tx
        .insert(schema.projectTranslations)
        .values({
          organizationId,
          projectId,
          translationKeyId: save.keyId,
          targetLocale,
          ...written,
        })
        .onConflictDoUpdate({
          target: [
            schema.projectTranslations.translationKeyId,
            schema.projectTranslations.targetLocale,
          ],
          set: written,
        })
        .returning({ id: schema.projectTranslations.id });
      const [revision] = await tx
        .insert(schema.projectTranslationRevisions)
        .values({
          organizationId,
          projectId,
          translationId: translation!.id,
          translationKeyId: save.keyId,
          targetLocale,
          ...written,
          ...actor,
          createdAt: save.at,
        })
        .returning({ id: schema.projectTranslationRevisions.id });
      await tx.insert(schema.organizationActivityEvents).values({
        organizationId,
        ...actor,
        eventType: "string_segment_translation_updated",
        targetKind: "string_segment",
        targetId: save.keyId,
        payload: {
          projectId,
          segmentId: save.keyId,
          targetLocale,
          nextStatus: "draft",
          revisionId: revision!.id,
        },
        createdAt: save.at,
      });
    });
  }
}

/**
 * Moves the work people did in the editor to an earlier time, keeping its order: the newest save
 * lands on `at`. Waits for `approvals` first, which reach the activity log through a queue.
 */
export async function moveWorkBack(
  { organizationId, projectId }: ProjectRef,
  { at, approvals }: { at: Date; approvals: number },
) {
  const events = schema.organizationActivityEvents;
  const revisions = schema.projectTranslationRevisions;
  const saves = and(
    eq(events.organizationId, organizationId),
    inArray(events.eventType, [...SAVE_EVENTS]),
  );
  const rows = await vi.waitFor(async () => {
    const found = await db
      .select({ eventType: events.eventType, createdAt: events.createdAt })
      .from(events)
      .where(saves);
    expect(found.filter(({ eventType }) => eventType === "string_segment_approved")).toHaveLength(
      approvals,
    );
    return found;
  }, BACKGROUND_WORK);
  const newest = Math.max(...rows.map(({ createdAt }) => createdAt.getTime()));
  const back = sql`make_interval(secs => ${(newest - at.getTime()) / 1_000}::double precision)`;
  await db.transaction(async (tx) => {
    await tx
      .update(events)
      .set({ createdAt: sql`${events.createdAt} - ${back}` })
      .where(saves);
    await tx
      .update(revisions)
      .set({ createdAt: sql`${revisions.createdAt} - ${back}` })
      .where(and(eq(revisions.organizationId, organizationId), eq(revisions.projectId, projectId)));
  });
}

/** A day's work is what the workspace did this recently: earlier days were moved back already. */
const TODAY_HOURS = 12;

/**
 * Makes everything people did in the workspace just now, tasks included, the work of an earlier
 * UTC day, so that a flow can span several days: do a day's work, move it back, record it, then do
 * the next day's. The newest save lands on noon of that day and the rest keeps its order. Go from
 * the earliest day to the latest. Waits for `approvals` first, the approvals of this day alone,
 * which reach the activity log through a queue.
 */
export async function moveTodayTo(
  organizationId: string,
  { daysAgo, approvals }: { daysAgo: number; approvals: number },
) {
  const events = schema.organizationActivityEvents;
  const since = new Date(Date.now() - TODAY_HOURS * 3_600_000);
  const saves = await vi.waitFor(async () => {
    const found = await db
      .select({ eventType: events.eventType, createdAt: events.createdAt })
      .from(events)
      .where(
        and(
          eq(events.organizationId, organizationId),
          inArray(events.eventType, [...SAVE_EVENTS]),
          gt(events.createdAt, since),
        ),
      );
    expect(found.filter(({ eventType }) => eventType === "string_segment_approved")).toHaveLength(
      approvals,
    );
    return found;
  }, BACKGROUND_WORK);
  const newest = Math.max(...saves.map(({ createdAt }) => createdAt.getTime()));
  const secondsBack = (newest - utcTime(utcDay(daysAgo)).getTime()) / 1_000;
  await db.transaction(async (tx) => {
    // Reports reads when a string was saved, when a task was made and ended, and by whom.
    for (const [table, column] of [
      [events, events.createdAt],
      [schema.projectTranslationRevisions, schema.projectTranslationRevisions.createdAt],
      [schema.jobChangeEvents, schema.jobChangeEvents.occurredAt],
      [schema.jobs, schema.jobs.createdAt],
      [schema.jobs, schema.jobs.completedAt],
    ] as const) {
      await tx.execute(sql`
        update ${table}
        set ${sql.identifier(column.name)} = ${column} - make_interval(secs => ${secondsBack}::double precision)
        where ${table.organizationId} = ${organizationId} and ${column} > ${since}
      `);
    }
  });
}

/** Makes the next run read the saves dated after noon of this UTC day, and none before. */
export async function readSavesSince(organizationId: string, daysAgo: number) {
  await db
    .update(schema.reportingCaptureCursors)
    .set({ lastEventCreatedAt: utcTime(utcDay(daysAgo), "12:00:01"), lastEventId: FIRST_EVENT_ID })
    .where(eq(schema.reportingCaptureCursors.organizationId, organizationId));
}

/** How a task for people is stored, by what Reports calls its step. */
const TASK_STEPS = {
  translate: { kind: "translation", workflowTaskStep: "translate" },
  post_edit: { kind: "proofread", workflowTaskStep: "edit" },
  proofread: { kind: "proofread", workflowTaskStep: "proofread" },
} as const;

export type SeededTask = {
  ownerUserId: string;
  keyIds: readonly string[];
  title: string;
  step: keyof typeof TASK_STEPS;
  targetLocales?: readonly string[];
  /** The vendor team the task was given to. */
  ownerTeamId?: string;
  dueAt?: Date;
  /** When the task was finished. It is open when left out. */
  completedAt?: Date;
};

/**
 * Gives a person a task on these strings, in French unless other languages are named, made before
 * any seeded work: a save counts for a task only when the task was there. A save of a string in a
 * post-edit or proofread task is review work.
 */
export async function seedReportTask({ organizationId, projectId }: ProjectRef, input: SeededTask) {
  const taskId = `job_${randomUUID()}`;
  const { kind, workflowTaskStep } = TASK_STEPS[input.step];
  await db.transaction(async (tx) => {
    await insertJobs(tx, {
      values: {
        id: taskId,
        organizationId,
        projectId,
        ownerUserId: input.ownerUserId,
        ownerTeamId: input.ownerTeamId,
        assigneeType: "user",
        kind,
        status: input.completedAt ? "succeeded" : "waiting_for_review",
        createdAt: utcTime(utcDay(STARTED_DAYS_AGO - 1)),
        dueAt: input.dueAt,
        completedAt: input.completedAt,
        inputPayload: {
          sourceLocale: "en-US",
          targetLocales: [...(input.targetLocales ?? ["fr-FR"])],
          metadata: { title: input.title, workflowTaskStep },
        },
      },
    });
    await tx.insert(schema.translationJobDetails).values({ jobId: taskId, type: "keys" });
    await tx
      .insert(schema.translationJobKeys)
      .values(input.keyIds.map((translationKeyId) => ({ jobId: taskId, translationKeyId })));
  });
  return taskId;
}

/** Gives a person an open task to translate these strings into French. */
export async function seedTranslateTask(
  project: ProjectRef,
  input: Pick<SeededTask, "ownerUserId" | "keyIds" | "title">,
) {
  return seedReportTask(project, { ...input, step: "translate" });
}

type CaptureAnswer = {
  results: { stopped: string | null; summary: Record<string, unknown> };
};

/** Runs the scheduled job that records people's work and rebuilds the numbers Reports shows. */
export async function captureWork() {
  const { results } = await runCron<CaptureAnswer>("reporting-capture");
  expect(results.stopped).toBeNull();
  expect(results.summary).not.toHaveProperty("error");
}

/** Where finished text came from. Unknown would be a bug: a job always knows. */
export type WorkSource = CompletionSource | "unknown";

/**
 * A job's work in Reports: each of its strings by language and key, and where the finished text came
 * from. Null for a string it has not finished.
 */
export type JobWork = Record<string, Record<string, WorkSource | null>>;

/** Reads the strings Reports holds as this job's work from the records the job wrote. */
export async function readJobWork(jobId: string): Promise<JobWork> {
  const rows = await db
    .select({
      locale: schema.reportingAnalyses.targetLocale,
      key: schema.reportingAnalyses.segmentId,
      completionId: schema.reportingActivity.id,
      source: schema.reportingActivity.source,
    })
    .from(schema.reportingAnalyses)
    .leftJoin(
      schema.reportingActivity,
      and(
        eq(schema.reportingActivity.analysisId, schema.reportingAnalyses.id),
        eq(schema.reportingActivity.kind, "completion"),
      ),
    )
    .where(
      and(eq(schema.reportingAnalyses.jobId, jobId), eq(schema.reportingAnalyses.isCurrent, true)),
    );
  const work: JobWork = {};
  for (const { locale, key, completionId, source } of rows) {
    // A second completion of a string would show up here as a second row.
    expect(work[locale]?.[key], `${locale} ${key} is recorded once`).toBeUndefined();
    (work[locale] ??= {})[key] = completionId ? (source ?? "unknown") : null;
  }
  return work;
}

// ---------------------------------------------------------------------------------------------
// The numbers, in one shape for the page, its CSV and the API
// ---------------------------------------------------------------------------------------------

/** A line of Word counts. Bands without words are left out. */
export type WordLine = {
  project: string;
  locale: string;
  bands: Partial<Record<MatchBucket, number>>;
  total: number;
};

/** A line of Contributors. */
export type PersonLine = {
  person: string;
  languages: string[];
  finished: number;
  unchanged: number;
  minutes: number;
};

/** A line of the Time report. */
export type TimeLine = { task: string; locale: string; minutes: number; people: number };

type ApiAnswer = {
  activity: {
    current: {
      source: number;
      arrived: number;
      arrivedDone: number;
      abandoned: number;
      finished: number;
      reviewed: number;
      finishedBySource: Record<CompletionSource, number>;
    };
  };
  wordCounts: {
    rows: {
      projectName: string;
      targetLocale: string;
      bands: Partial<Record<MatchBucket, number>>;
      total: number;
    }[];
  };
  contributors: { rows: PersonLine[] };
  time: {
    logged: {
      rows: { jobTitle: string; targetLocale: string; minutes: number; people: number }[];
    };
  };
};

/** What go-svc and public-api answer for a report. */
export type ReportAnswer<Report extends keyof ApiAnswer> = Pick<ApiAnswer, Report>;

const BAND_LABELS = Object.fromEntries(
  MATCH_BUCKETS.map((bucket) => [bucket, uiText(reportFormatMessages[`band_${bucket}`])]),
) as Record<MatchBucket, string>;

function count(text: string | undefined) {
  const value = Number((text ?? "").replaceAll(",", ""));
  if (!text || Number.isNaN(value)) throw new Error(`Not a number in a report: "${text}"`);
  return value;
}

function wordLine(
  project: string,
  locale: string,
  total: number,
  bandOf: (bucket: MatchBucket) => number,
): WordLine {
  const bands = MATCH_BUCKETS.map((bucket) => [bucket, bandOf(bucket)] as const);
  return {
    project,
    locale,
    bands: Object.fromEntries(bands.filter(([, words]) => words > 0)),
    total,
  };
}

const byText =
  <Line>(text: (line: Line) => string) =>
  (left: Line, right: Line) =>
    text(left) < text(right) ? -1 : 1;

/** Word counts in a fixed order: by project, then language. */
export function sortWords(lines: readonly WordLine[]) {
  return [...lines].sort(byText((line) => `${line.project} ${line.locale}`));
}

export function sortPeople(lines: readonly PersonLine[]) {
  return lines
    .map((line) => ({ ...line, languages: [...line.languages].sort() }))
    .sort(byText((line) => line.person));
}

/** A table's rows, each by column heading, without the row of totals. */
async function readTable(table: Locator): Promise<Record<string, string>[]> {
  const [head = [], ...rows] = await table.evaluate((element) =>
    [...element.querySelectorAll("tr")]
      // Only the row of totals has a cell across columns.
      .filter((row) => !row.querySelector("td[colspan]:not([colspan='1'])"))
      .map((row) =>
        [...row.children].map((cell) => {
          // Without the initials of an avatar, which a person's name follows.
          const shown = cell.cloneNode(true) as Element;
          // Languages by their codes, also where the name shows beside the code.
          for (const language of shown.querySelectorAll(
            '[data-slot="language"], [data-slot="language-list"]',
          )) {
            const codes = [...language.querySelectorAll(".font-mono")];
            if (codes.length > 0) {
              language.replaceWith(codes.map(({ textContent }) => textContent).join(", "));
            }
          }
          for (const hidden of shown.querySelectorAll("[aria-hidden=true]")) hidden.remove();
          return shown.textContent ?? "";
        }),
      ),
  );
  return rows.map((row) => Object.fromEntries(head.map((name, index) => [name, row[index] ?? ""])));
}

/** Minutes from a duration the page shows, such as "1 h 30 m". */
function minutesOf(text: string | undefined) {
  const [hours, minutes] = (text ?? "").match(/\d+/g) ?? [];
  if (!hours || !minutes) throw new Error(`Not a duration in a report: "${text}"`);
  return Number(hours) * 60 + Number(minutes);
}

/** Opens Reports on one report. `query` is the page's own, such as `project` and `language`. */
export async function openReport(
  page: Page,
  organizationSlug: string,
  tab: "activity" | "words" | "contributors" | "time" | "estimate" | "budgets",
  query: Record<string, string> = {},
) {
  await openPage(
    page,
    organizationPath(organizationSlug, `/reports?${new URLSearchParams({ tab, ...query })}`),
    "page-reports",
  );
}

/** Waits for a figure at the top of a report, found by its label. */
export async function expectFigure(page: Page, label: string, value: string) {
  await page
    .locator('[data-slot="stat"]')
    .filter({ has: page.getByText(label, { exact: true }) })
    .getByText(value, { exact: true })
    .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
}

/** Waits for a figure that is an estimate, which has a sign before the number. */
export function expectEstimate(page: Page, label: string, value: string) {
  return expectFigure(page, label, `~${value}`);
}

/** The rows of a CSV, each by column heading. */
function csvRows(content: string): Record<string, string>[] {
  const [head = [], ...rows] = parseCsvRows(content);
  return rows.map((row) => Object.fromEntries(head.map((name, index) => [name, row[index] ?? ""])));
}

/** Clicks the open report's Download CSV and returns its rows by column heading. */
export async function downloadRows(page: Page) {
  const { body } = await downloadWith(
    page,
    page.getByRole("button", { name: uiText(reportSectionMessages.downloadCsv) }),
  );
  return csvRows(body.toString("utf8"));
}

/** The lines of the Word counts table. */
export async function readWordsTable(page: Page) {
  const rows = await readTable(
    page.getByRole("table", { name: uiText(wordCountsTabMessages.tableLabel), exact: true }),
  );
  return sortWords(
    rows.map((row) =>
      wordLine(
        row[uiText(wordCountsTabMessages.projectColumn)]!,
        row[uiText(wordCountsTabMessages.languageColumn)]!,
        count(row[uiText(wordCountsTabMessages.totalColumn)]),
        // Two bands have a column only when some work is in them.
        (bucket) => (BAND_LABELS[bucket] in row ? count(row[BAND_LABELS[bucket]]) : 0),
      ),
    ),
  );
}

/** The lines of the CSV of the open Word counts report. */
export async function downloadWords(page: Page) {
  const rows = await downloadRows(page);
  return sortWords(
    rows.map((row) =>
      wordLine(row.projectName!, row.targetLocale!, count(row.total), (bucket) =>
        bucket in row ? count(row[bucket]) : 0,
      ),
    ),
  );
}

/** The lines of a `words` report from an API. */
export function wordsOf({ wordCounts }: ReportAnswer<"wordCounts">) {
  return sortWords(
    wordCounts.rows.map((row) =>
      wordLine(row.projectName, row.targetLocale, row.total, (bucket) => row.bands[bucket] ?? 0),
    ),
  );
}

/** The lines of the Contributors table. */
export async function readPeopleTable(page: Page) {
  const rows = await readTable(
    page.getByRole("table", { name: uiText(contributorsTabMessages.tableLabel), exact: true }),
  );
  return sortPeople(
    rows.map((row) => ({
      person: row[uiText(contributorsTabMessages.personColumn)]!,
      languages: row[uiText(contributorsTabMessages.languagesColumn)]!.split(", "),
      finished: count(row[uiText(contributorsTabMessages.finishedColumn)]),
      unchanged: count(row[uiText(contributorsTabMessages.unchangedColumn)]),
      minutes: minutesOf(row[uiText(contributorsTabMessages.timeColumn)]),
    })),
  );
}

/** The lines of the CSV of the open Contributors report. */
export async function downloadPeople(page: Page) {
  const rows = await downloadRows(page);
  return sortPeople(
    rows.map((row) => ({
      person: row.Person!,
      languages: row.Languages!.split(" "),
      finished: count(row["Finished (words)"]),
      unchanged: count(row["Unchanged (words)"]),
      minutes: count(row["Minutes logged"]),
    })),
  );
}

/** What a person finished and what it cost, in US dollars. */
export type PaidLine = { person: string; finished: number; spentUsd: number };

const sortPaid = (lines: readonly PaidLine[]) => [...lines].sort(byText((line) => line.person));

/** An amount in US dollars from the page ("$1,234.50", or "~$1,234.50" for an estimate) or a CSV ("1234.50000000"). */
function usd(text: string | undefined) {
  return count(text?.replace(/^~?\$/, ""));
}

/** Each person's finished words and their cost in the open Contributors report. */
export async function readPaidTable(page: Page): Promise<PaidLine[]> {
  const table = page.getByRole("table", {
    name: uiText(contributorsTabMessages.tableLabel),
    exact: true,
  });
  await table.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
  const rows = await readTable(table);
  return sortPaid(
    rows.map((row) => ({
      person: row[uiText(contributorsTabMessages.personColumn)]!,
      finished: count(row[uiText(contributorsTabMessages.finishedColumn)]),
      spentUsd: usd(row[uiText(contributorsTabMessages.spentColumn)]),
    })),
  );
}

/** Each person's finished words and their cost in the CSV of the open Contributors report. */
export async function downloadPaid(page: Page): Promise<PaidLine[]> {
  const rows = await downloadRows(page);
  return sortPaid(
    rows.map((row) => ({
      person: row.Person!,
      finished: count(row["Finished (words)"]),
      spentUsd: usd(row["Spent (USD)"]),
    })),
  );
}

/** A line of the cost estimate: the rate card that prices it, its words and their cost. */
export type EstimateLine = { pricedBy: string; words: number; costUsd: number };

/** The rows of the open cost estimate as shown, without the shares paid and the total. */
export async function readEstimateRows(page: Page) {
  const table = page.getByRole("table", {
    name: uiText(costEstimateTabMessages.tableLabel),
    exact: true,
  });
  await table.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
  const cell = (row: Record<string, string>, heading: Parameters<typeof uiText>[0]) =>
    row[uiText(heading)]!;
  return (await readTable(table)).map((row) => ({
    language: cell(row, costEstimateTabMessages.languageColumn),
    words: cell(row, reportFormatMessages.unitWords),
    weighted: cell(row, costEstimateTabMessages.weightedColumn),
    rate: cell(row, costEstimateTabMessages.rateColumn),
    pricedBy: cell(row, costEstimateTabMessages.pricedByColumn),
    cost: cell(row, costEstimateTabMessages.costColumn),
  }));
}

/** The lines of the open cost estimate, by rate card. Every line must have a cost. */
export async function readEstimateTable(page: Page): Promise<EstimateLine[]> {
  const rows = await readEstimateRows(page);
  return rows
    .map(({ pricedBy, words, cost }) => ({ pricedBy, words: count(words), costUsd: usd(cost) }))
    .sort(byText((line) => line.pricedBy));
}

/** Finished words by post-edit band, as the page names the bands. Bands without words are left out. */
export type PostEditLines = Partial<Record<PostEditBucket, number>>;

/** The lightest edit first; "" is work with no given text to compare. */
const POST_EDIT_BUCKETS = ["100", "95-99", "85-94", "75-84", "50-74", "new", ""] as const;

const POST_EDIT_LABELS = Object.fromEntries(
  POST_EDIT_BUCKETS.map((bucket) => [
    bucket,
    uiText(postEditBandsTableMessages[`postEdit_${bucket || "none"}` as const]),
  ]),
) as Record<PostEditBucket, string>;

/** The Post-edit analysis under the open Contributors report. */
export async function readPostEditTable(page: Page): Promise<PostEditLines> {
  const table = page.getByRole("table", {
    name: uiText(postEditBandsTableMessages.postEditTableLabel),
    exact: true,
  });
  await table.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
  const rows = await readTable(table);
  return Object.fromEntries(
    rows.map((row) => {
      const label = row[uiText(postEditBandsTableMessages.bandColumn)]!;
      const bucket = POST_EDIT_BUCKETS.find((band) => POST_EDIT_LABELS[band] === label);
      if (bucket === undefined) throw new Error(`Not a post-edit band: "${label}"`);
      return [bucket, count(row[uiText(postEditBandsTableMessages.unitsColumn)])];
    }),
  );
}

/** Each person's words by post-edit band in the CSV of the open Contributors report. */
export async function downloadPostEdit(page: Page): Promise<Record<string, PostEditLines>> {
  const rows = await downloadRows(page);
  return Object.fromEntries(
    rows.map((row) => [
      row.Person!,
      Object.fromEntries(
        POST_EDIT_BUCKETS.flatMap((bucket) => {
          const words = row[`Post-edit ${bucket || "none"}`];
          return words === undefined || count(words) === 0 ? [] : [[bucket, count(words)]];
        }),
      ),
    ]),
  );
}

/** A line of the Budgets report, in US dollars. Null for work that is not priced at all. */
export type BudgetLine = {
  budget: number;
  spent: number;
  toCome: number | null;
  /** Some unfinished work has no price, so what is to come is not exact. */
  incomplete: boolean;
  forecast: number;
  remaining: number;
  status: string;
};

/** The line of one project in the open Budgets report. */
export async function readBudget(page: Page, projectName: string): Promise<BudgetLine> {
  const table = page.getByRole("table", {
    name: uiText(budgetsTabMessages.tableLabel),
    exact: true,
  });
  await table.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
  const row = (await readTable(table)).find(
    (line) => line[uiText(budgetsTabMessages.projectColumn)] === projectName,
  );
  if (!row) throw new Error(`No budget of ${projectName}`);
  const cell = (message: MessageDescriptor) => row[uiText(message)]!.trim();
  const toCome = cell(budgetsTabMessages.toComeColumn);
  const amount = toCome.replace(/\*$/, "").trim();
  return {
    budget: usd(cell(budgetsTabMessages.budgetColumn)),
    spent: usd(cell(budgetsTabMessages.spentColumn)),
    toCome: amount === uiText(budgetsTabMessages.notPriced) ? null : usd(amount),
    incomplete: toCome.endsWith("*"),
    forecast: usd(cell(budgetsTabMessages.forecastColumn)),
    remaining: usd(cell(budgetsTabMessages.remainingColumn)),
    status: cell(budgetsTabMessages.statusColumn),
  };
}

/** Waits until Reports has counted this many strings of each task, which a workflow does. */
export async function waitForTaskAnalysis(taskIds: readonly string[], strings: number) {
  await vi.waitFor(async () => {
    const analyses = schema.reportingAnalyses;
    const rows = await db
      .select({ taskId: analyses.jobId })
      .from(analyses)
      .where(inArray(analyses.jobId, [...taskIds]));
    for (const id of taskIds) {
      expect(rows.filter(({ taskId }) => taskId === id)).toHaveLength(strings);
    }
  }, BACKGROUND_WORK);
}

/** The lines of a `contributors` report from an API. */
export function peopleOf({ contributors }: ReportAnswer<"contributors">) {
  return sortPeople(
    contributors.rows.map(({ person, languages, finished, unchanged, minutes }) => ({
      person,
      languages,
      finished,
      unchanged,
      minutes,
    })),
  );
}

/** The lines of the Time table. */
export async function readTimeTable(page: Page): Promise<TimeLine[]> {
  const rows = await readTable(
    page.getByRole("table", { name: uiText(timeTabMessages.tableLabel), exact: true }),
  );
  return rows.map((row) => ({
    task: row[uiText(logTimeDialogMessages.taskColumn)]!,
    locale: row[uiText(logTimeDialogMessages.languageColumn)]!,
    minutes: minutesOf(row[uiText(timeTabMessages.timeColumn)]),
    people: count(row[uiText(timeTabMessages.peopleColumn)]),
  }));
}

/** The lines of the CSV of the open Time report. */
export async function downloadTime(page: Page): Promise<TimeLine[]> {
  const rows = await downloadRows(page);
  return rows.map((row) => ({
    task: row.jobTitle!,
    locale: row.targetLocale!,
    minutes: count(row.minutes),
    people: count(row.people),
  }));
}

/** The lines of a `time` report from an API. */
export function timeOf({ time }: ReportAnswer<"time">): TimeLine[] {
  return time.logged.rows.map(({ jobTitle, targetLocale, minutes, people }) => ({
    task: jobTitle,
    locale: targetLocale,
    minutes,
    people,
  }));
}

// ---------------------------------------------------------------------------------------------
// Raw rows, which only the public API and MCP give
// ---------------------------------------------------------------------------------------------

/** A row of a raw report: its first day, the breakdowns asked for and the measures. */
export type RawRow = Record<string, string | number | null>;

/** A task in the `delivery` report. */
export type DeliveryJob = {
  jobId: string;
  title: string;
  taskStep: string;
  targetLocales: string[];
  personName: string | null;
  vendorName: string | null;
  dueAt: string;
  completedAt: string | null;
  delivery: string | null;
  hoursLate: number | null;
};

export type RawAnswer = {
  volume: { rows: RawRow[]; totals: RawRow };
  "mt-usage": { rows: RawRow[]; totals: RawRow };
  delivery: { groups: RawRow[]; totals: RawRow; jobs: DeliveryJob[] };
};

function rawReportPath(report: keyof RawAnswer, query: Record<string, string>) {
  return `/v1/reports/${report}?${new URLSearchParams(query)}`;
}

/** Reads a raw report from the public API as JSON. */
export async function readRawReport<Report extends keyof RawAnswer>(
  apiKey: string,
  report: Report,
  query: Record<string, string>,
): Promise<RawAnswer[Report]> {
  const answer = await publicApiJson<Record<string, RawAnswer[Report]>>(
    apiKey,
    rawReportPath(report, query),
  );
  return answer[report === "mt-usage" ? "mtUsage" : report]!;
}

/** Reads the CSV of a raw report from the public API: its rows by column heading. */
export async function readRawCsv(
  apiKey: string,
  report: keyof RawAnswer,
  query: Record<string, string>,
) {
  const response = await publicApiRequest(
    apiKey,
    rawReportPath(report, { ...query, format: "csv" }),
  );
  const body = await response.text();
  expect(response.status, body).toBe(200);
  expect(response.headers.get("content-type")).toContain("text/csv");
  return csvRows(body);
}

/** What a report's CSV must hold for these rows of its JSON: the same cells, empty for null. */
export function asCsvRows(rows: readonly RawRow[]) {
  return rows.map((row) =>
    Object.fromEntries(Object.entries(row).map(([name, value]) => [name, String(value ?? "")])),
  );
}
