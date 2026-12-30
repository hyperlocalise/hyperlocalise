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
import "dotenv/config";

import { randomUUID } from "node:crypto";

import { eq, sql } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";

import { createProjectTestFixture } from "@/api/routes/project/project.fixture";
import { db, schema } from "@/lib/database/client";

import { captureJobStatus, recordAnalysis, recordCompletions } from "./capture";
import {
  analysesOfTakenStrings,
  ensureSummaryBuilt,
  markSummaryStrings,
  refreshPendingSummary,
  refreshStrings,
  SUMMARY_VERSION,
} from "./summary";

const projectFixture = createProjectTestFixture();

beforeAll(async () => {
  await db.$client.query("select 1");
});

afterEach(async () => {
  await projectFixture.cleanup();
});

const UNITS = ["words", "strings", "characters", "characters_with_spaces"];
const MEASURES = [
  ...UNITS.map((unit) => `source_${unit}`),
  ...UNITS.map((unit) => `arrived_${unit}`),
  "arrived_uncounted",
  ...UNITS.map((unit) => `arrived_done_${unit}`),
  ...UNITS.map((unit) => `abandoned_${unit}`),
  ...UNITS.map((unit) => `finished_${unit}`),
  ...UNITS.map((unit) => `finished_by_person_${unit}`),
  ...UNITS.map((unit) => `finished_unchanged_${unit}`),
];
const KEY = "project_id, job_id, source_locale, target_locale, step, bucket, source, payable, day";
const SUMS = MEASURES.map((measure) => `sum(${measure})::integer as ${measure}`).join(", ");

function unitValues(row: string) {
  return {
    words: `coalesce(${row}.words, 0)`,
    strings: "1",
    characters: `coalesce(${row}.characters, 0)`,
    characters_with_spaces: `coalesce(${row}.characters_with_spaces, 0)`,
  } as Record<string, string>;
}

/** The summary rows, totalled by key, as the recount totals them. */
async function summaryRows(organizationId: string) {
  const result = await db.execute(sql`
    select ${sql.raw(KEY)}, ${sql.raw(SUMS)} from (
      select project_id, job_id, source_locale, target_locale, step, bucket, source, payable,
        day::text, ${sql.raw(MEASURES.join(", "))}
      from reporting_daily_by_task where organization_id = ${organizationId}
    ) rows group by ${sql.raw(KEY)} order by ${sql.raw(KEY)}
  `);
  return result.rows;
}

/**
 * What the summary should hold, recounted from every raw row in one query and written
 * differently from the refresh (a window function picks each text's earliest analysis).
 */
async function recountedRows(organizationId: string) {
  const arrival = unitValues("a");
  const finished = unitValues("f");
  const arrivalMeasures = MEASURES.map((measure) => {
    const unit = UNITS.find((name) => measure.endsWith(`_${name}`)) ?? "";
    if (measure === "arrived_uncounted") return "case when a.words is null then 1 else 0 end";
    if (measure.startsWith("source_")) return `case when a.first then ${arrival[unit]} else 0 end`;
    if (measure.startsWith("arrived_done_"))
      return `case when a.done then ${arrival[unit]} else 0 end`;
    if (measure.startsWith("abandoned_"))
      return `case when a.abandoned then ${arrival[unit]} else 0 end`;
    if (measure.startsWith("arrived_")) return arrival[unit];
    return "0";
  });
  const finishedMeasures = MEASURES.map((measure) => {
    const unit = UNITS.find((name) => measure.endsWith(`_${name}`)) ?? "";
    if (measure.startsWith("finished_by_person_"))
      return `case when f.by_person then ${finished[unit]} else 0 end`;
    if (measure.startsWith("finished_unchanged_"))
      return `case when f.unchanged then ${finished[unit]} else 0 end`;
    if (measure.startsWith("finished_")) return finished[unit];
    return "0";
  });
  const result = await db.execute(sql`
    with arrivals as (
      select a.*, (a.created_at at time zone 'UTC')::date::text as day,
        row_number() over (
          partition by a.job_id, a.segment_id, a.source_revision, a.step
          order by a.created_at, a.target_locale, a.id
        ) = 1 as first,
        exists (
          select 1 from reporting_activity d
          where d.kind = 'completion' and d.analysis_id = a.id and d.step = a.step
        ) as done,
        not exists (
          select 1 from reporting_activity d
          where d.kind = 'completion' and d.analysis_id = a.id and d.step = a.step
        ) and not (a.job_id is null or coalesce(j.status in ('queued', 'running', 'waiting_for_review'), false))
          as abandoned
      from reporting_analyses a left join jobs j on j.id = a.job_id
      where a.organization_id = ${organizationId} and a.is_current and a.project_id is not null
    ), finishes as (
      select c.project_id, s.job_id, s.source_locale, c.target_locale, c.step, s.bucket, s.billable,
        coalesce(c.source, 'unknown') as source,
        (c.created_at at time zone 'UTC')::date::text as day, s.words, s.characters,
        s.characters_with_spaces, c.actor_user_id is not null as by_person,
        coalesce(c.unchanged, false) as unchanged
      from reporting_activity c join reporting_analyses s on s.id = c.analysis_id
      where c.organization_id = ${organizationId} and c.kind = 'completion' and c.project_id is not null
    )
    select ${sql.raw(KEY)}, ${sql.raw(SUMS)} from (
      select a.project_id, a.job_id, a.source_locale, a.target_locale, a.step, a.bucket,
        '' as source, a.billable as payable, a.day,
        ${sql.raw(arrivalMeasures.map((value, index) => `${value} as ${MEASURES[index]}`).join(", "))}
      from arrivals a
      union all
      select f.project_id, f.job_id, f.source_locale, f.target_locale, f.step, f.bucket,
        f.source, f.billable, f.day,
        ${sql.raw(finishedMeasures.map((value, index) => `${value} as ${MEASURES[index]}`).join(", "))}
      from finishes f
    ) facts group by ${sql.raw(KEY)} order by ${sql.raw(KEY)}
  `);
  return result.rows;
}

/** What the project rows should hold, recounted from every raw row with window functions. */
async function recountedProjectRows(organizationId: string) {
  const arrival = unitValues("a");
  const finished = unitValues("f");
  const arrivalMeasures = MEASURES.map((measure) => {
    const unit = UNITS.find((name) => measure.endsWith(`_${name}`)) ?? "";
    if (measure === "arrived_uncounted") return "case when a.words is null then 1 else 0 end";
    if (measure.startsWith("source_")) return `case when a.first then ${arrival[unit]} else 0 end`;
    if (measure.startsWith("arrived_done_"))
      return `case when a.done then ${arrival[unit]} else 0 end`;
    if (measure.startsWith("abandoned_"))
      return `case when a.abandoned then ${arrival[unit]} else 0 end`;
    if (measure.startsWith("arrived_")) return arrival[unit];
    return "0";
  });
  const finishedMeasures = MEASURES.map((measure) => {
    const unit = UNITS.find((name) => measure.endsWith(`_${name}`)) ?? "";
    if (measure.startsWith("finished_by_person_"))
      return `case when f.by_person then ${finished[unit]} else 0 end`;
    if (measure.startsWith("finished_unchanged_"))
      return `case when f.unchanged then ${finished[unit]} else 0 end`;
    if (measure.startsWith("finished_")) return finished[unit];
    return "0";
  });
  const result = await db.execute(sql`
    with current as (
      select a.*, (a.created_at at time zone 'UTC')::date::text as day,
        exists (
          select 1 from reporting_activity d
          where d.kind = 'completion' and d.analysis_id = a.id and d.step = a.step
        ) as own_done,
        (a.job_id is null or coalesce(j.status in ('queued', 'running', 'waiting_for_review'), false))
          as own_open
      from reporting_analyses a left join jobs j on j.id = a.job_id
      where a.organization_id = ${organizationId} and a.is_current and a.project_id is not null
    ), arrivals as (
      select c.*,
        row_number() over (
          partition by c.project_id, c.segment_id, c.source_revision, c.target_locale, c.step
          order by c.created_at, c.id
        ) = 1 as counted,
        row_number() over (
          partition by c.project_id, c.segment_id, c.source_revision, c.step
          order by c.created_at, c.target_locale, c.id
        ) = 1 as first,
        bool_or(c.own_done) over (
          partition by c.project_id, c.segment_id, c.source_revision, c.target_locale, c.step
        ) as done,
        not bool_or(c.own_done) over (
          partition by c.project_id, c.segment_id, c.source_revision, c.target_locale, c.step
        ) and not bool_or(c.own_open) over (
          partition by c.project_id, c.segment_id, c.source_revision, c.target_locale, c.step
        ) as abandoned
      from current c
    ), finishes as (
      select c.project_id, c.target_locale, c.step, s.bucket, coalesce(c.source, 'unknown') as source,
        (c.created_at at time zone 'UTC')::date::text as day, s.words, s.characters,
        s.characters_with_spaces, c.actor_user_id is not null as by_person,
        coalesce(c.unchanged, false) as unchanged
      from reporting_activity c join reporting_analyses s on s.id = c.analysis_id
      where c.organization_id = ${organizationId} and c.kind = 'completion' and c.project_id is not null
    )
    select project_id, target_locale, step, bucket, source, day, ${sql.raw(SUMS)} from (
      select a.project_id, a.target_locale, a.step, a.bucket, '' as source, a.day,
        ${sql.raw(arrivalMeasures.map((value, index) => `${value} as ${MEASURES[index]}`).join(", "))}
      from arrivals a where a.counted
      union all
      select f.project_id, f.target_locale, f.step, f.bucket, f.source, f.day,
        ${sql.raw(finishedMeasures.map((value, index) => `${value} as ${MEASURES[index]}`).join(", "))}
      from finishes f
    ) facts group by 1, 2, 3, 4, 5, 6 order by 1, 2, 3, 4, 5, 6
  `);
  return result.rows;
}

/** Refreshes what writes marked, then checks the summary against a full recount. */
async function expectSummaryMatchesRecount(organizationId: string, maxStrings?: number) {
  await refreshPendingSummary({ organizationIds: [organizationId], maxStrings });
  const queued = await db
    .select()
    .from(schema.reportingSummaryStrings)
    .where(eq(schema.reportingSummaryStrings.organizationId, organizationId));
  expect(queued).toEqual([]);
  expect(await summaryRows(organizationId)).toEqual(await recountedRows(organizationId));
  // The by-project table counts each string once per text, language and step, on its earliest
  // current analysis, done if any task finished it and abandoned if no open task holds it; its
  // source counts each text once across tasks and languages. Finished rows are the task rows'.
  const byProject = await db.execute(sql`
    select project_id, target_locale, step, bucket, source, day::text, ${sql.raw(SUMS)}
    from reporting_daily_by_project where organization_id = ${organizationId}
    group by 1, 2, 3, 4, 5, 6 order by 1, 2, 3, 4, 5, 6`);
  expect(byProject.rows).toEqual(await recountedProjectRows(organizationId));
  // The current rows hold each string once per language and step, by its newest current
  // analysis whatever task holds it, with that analysis's own source language.
  const current = await db.execute(sql`
    select project_id, source_locale, target_locale, step, bucket,
      arrived_words, arrived_strings, arrived_done_words, arrived_done_strings, arrived_uncounted
    from reporting_current_by_project where organization_id = ${organizationId}
    order by 1, 2, 3, 4, 5`);
  const fromAnalyses = await db.execute(sql`
    select a.project_id, a.source_locale, a.target_locale,
      a.step, a.bucket, sum(coalesce(a.words, 0))::integer as arrived_words,
      count(*)::integer as arrived_strings,
      sum(case when a.done then coalesce(a.words, 0) else 0 end)::integer as arrived_done_words,
      sum(case when a.done then 1 else 0 end)::integer as arrived_done_strings,
      sum(case when a.words is null then 1 else 0 end)::integer as arrived_uncounted
    from (
      select distinct on (a.segment_id, a.target_locale, a.step) a.*,
        exists (select 1 from reporting_activity d where d.kind = 'completion'
          and d.analysis_id = a.id and d.step = a.step) as done
      from reporting_analyses a
      where a.organization_id = ${organizationId} and a.is_current and a.project_id is not null
      order by a.segment_id, a.target_locale, a.step, a.created_at desc, a.id desc
    ) a
    group by 1, 2, 3, 4, 5 order by 1, 2, 3, 4, 5`);
  expect(current.rows).toEqual(fromAnalyses.rows);
}

const day = (date: string) => new Date(`${date}T10:00:00Z`);

async function createWorkspace() {
  const { organization, project, user } = await projectFixture.createStoredProjectFixture();
  const save = (input: {
    segment: string;
    text: string;
    locale: string;
    on?: string;
    jobId?: string;
    projectId?: string;
    step?: "translation" | "review";
    billable?: boolean;
  }) =>
    recordAnalysis({
      organizationId: organization.id,
      projectId: input.projectId ?? project.id,
      jobId: input.jobId,
      sourceLocale: "en",
      targetLocale: input.locale,
      sourceEntries: { [input.segment]: input.text },
      step: input.step,
      billable: input.billable,
      occurredAt: input.on ? { [input.segment]: day(input.on) } : undefined,
    });
  const finish = (input: {
    segment: string;
    text: string;
    locale: string;
    on?: string;
    jobId?: string;
    step?: "translation" | "review";
    byPerson?: boolean;
  }) =>
    recordCompletions({
      organizationId: organization.id,
      jobId: input.jobId,
      targetLocale: input.locale,
      sourceEntries: { [input.segment]: input.text },
      step: input.step,
      provenance: input.byPerson ? "human" : "automated",
      actorUserId: input.byPerson ? user.id : null,
      occurredAt: input.on ? { [input.segment]: day(input.on) } : undefined,
    });
  const createJob = async (projectId = project.id) => {
    const [job] = await db
      .insert(schema.jobs)
      .values({
        id: `job_${randomUUID()}`,
        organizationId: organization.id,
        projectId,
        createdByUserId: user.id,
        kind: "translation",
        status: "running",
        workflowRunId: `run_${randomUUID()}`,
        inputPayload: {},
      })
      .returning();
    return job!;
  };
  return { organization, project, user, save, finish, createJob };
}

describe("reporting daily summary", () => {
  it.each([
    ["all marked strings at once", undefined],
    ["one string at a time", 1],
  ])(
    "stays equal to a full recount through saves, finishes, edits and deletions, %s",
    async (_, maxStrings) => {
      const { organization, project, save, finish, createJob } = await createWorkspace();
      const check = () => expectSummaryMatchesRecount(organization.id, maxStrings);

      await save({ segment: "s1", text: "Hello world", locale: "fr-FR", on: "2026-06-01" });
      await check();
      await save({ segment: "s1", text: "Hello world", locale: "de-DE", on: "2026-06-02" });
      await check();
      await save({
        segment: "s2",
        text: "Good morning, everyone",
        locale: "fr-FR",
        on: "2026-06-02",
        billable: true,
      });
      await check();

      // Finishing a string changes the day it was finished and the day it arrived.
      await finish({ segment: "s1", text: "Hello world", locale: "fr-FR", on: "2026-06-02" });
      await check();
      await finish({
        segment: "s2",
        text: "Good morning, everyone",
        locale: "fr-FR",
        on: "2026-06-03",
        byPerson: true,
      });
      await check();

      // A person post-edits a string already finished automatically: the earlier day moves the
      // words from automatic to people.
      await finish({
        segment: "s1",
        text: "Hello world",
        locale: "fr-FR",
        on: "2026-06-04",
        byPerson: true,
      });
      await check();

      // An edit: the old French version stops being current; its German copy now holds the
      // source count of the old text.
      await save({ segment: "s1", text: "Hello there, world", locale: "fr-FR", on: "2026-06-05" });
      await check();

      // A save dated before an existing copy of the same text takes over its source count.
      await save({ segment: "s3", text: "Welcome", locale: "ja-JP", on: "2026-06-03" });
      await check();
      await save({ segment: "s3", text: "Welcome", locale: "fr-FR", on: "2026-06-01" });
      await check();

      // A re-save of the same text keeps its row and day.
      await save({
        segment: "s2",
        text: "Good morning, everyone",
        locale: "fr-FR",
        on: "2026-06-06",
        billable: true,
      });
      await check();

      // Review is counted separately from translation.
      await save({
        segment: "s2",
        text: "Good morning, everyone",
        locale: "fr-FR",
        on: "2026-06-06",
        step: "review",
      });
      await finish({
        segment: "s2",
        text: "Good morning, everyone",
        locale: "fr-FR",
        on: "2026-06-07",
        step: "review",
        byPerson: true,
      });
      await check();

      // Task work recorded at the time it happens, then the task is deleted.
      const job = await createJob();
      await save({ segment: "s4", text: "Release notes for 4.2", locale: "fr-FR", jobId: job.id });
      await check();
      await finish({
        segment: "s4",
        text: "Release notes for 4.2",
        locale: "fr-FR",
        jobId: job.id,
      });
      await check();
      await db.delete(schema.jobs).where(eq(schema.jobs.id, job.id));
      await check();

      // Going back to an earlier text makes that version current again.
      await save({ segment: "s1", text: "Hello world", locale: "fr-FR", on: "2026-06-08" });
      await check();

      // A string finished automatically and later re-saved as a person's paid work, with no new
      // completion: the day it was finished moves its words to payable.
      await save({ segment: "s6", text: "Thank you", locale: "fr-FR", on: "2026-06-02" });
      await finish({ segment: "s6", text: "Thank you", locale: "fr-FR", on: "2026-06-03" });
      await check();
      await save({
        segment: "s6",
        text: "Thank you",
        locale: "fr-FR",
        on: "2026-06-09",
        billable: true,
      });
      await check();

      // A string whose words cannot be counted (an ICU message that does not parse).
      await save({
        segment: "s5",
        text: "{count, plural, one {",
        locale: "fr-FR",
        on: "2026-06-08",
      });
      await check();

      const rows = await summaryRows(organization.id);
      expect(rows.length).toBeGreaterThan(8);
      expect(rows.every((row) => row.project_id === project.id)).toBe(true);
    },
  );

  it("keeps each person's finished work by post-edit band", async () => {
    const { organization, project, user, save } = await createWorkspace();
    await save({ segment: "p1", text: "Hello world", locale: "fr-FR", on: "2026-06-01" });
    await save({
      segment: "p2",
      text: "Good morning, everyone",
      locale: "fr-FR",
      on: "2026-06-01",
    });
    await save({ segment: "p3", text: "Thanks", locale: "fr-FR", on: "2026-06-01" });
    await recordCompletions({
      organizationId: organization.id,
      targetLocale: "fr-FR",
      sourceEntries: { p1: "Hello world", p2: "Good morning, everyone" },
      provenance: "human",
      actorUserId: user.id,
      unchanged: { p1: true },
      postEditScores: { p1: 100, p2: 62 },
      occurredAt: { p1: day("2026-06-02"), p2: day("2026-06-02") },
    });
    // Automated work has no person: it stays out of the people's rows.
    await recordCompletions({
      organizationId: organization.id,
      targetLocale: "fr-FR",
      sourceEntries: { p3: "Thanks" },
      provenance: "automated",
      occurredAt: { p3: day("2026-06-02") },
    });
    await expectSummaryMatchesRecount(organization.id);
    const rows = await db.execute(sql`
      select project_id, actor_user_id::text, target_locale, step, post_edit_bucket, day::text,
        finished_words, finished_strings, finished_unchanged_words
      from reporting_daily_by_person where organization_id = ${organization.id}
      order by post_edit_bucket`);
    expect(rows.rows).toEqual([
      {
        project_id: project.id,
        actor_user_id: user.id,
        target_locale: "fr-FR",
        step: "translation",
        post_edit_bucket: "100",
        day: "2026-06-02",
        finished_words: 2,
        finished_strings: 1,
        finished_unchanged_words: 2,
      },
      {
        project_id: project.id,
        actor_user_id: user.id,
        target_locale: "fr-FR",
        step: "translation",
        post_edit_bucket: "50-74",
        day: "2026-06-02",
        finished_words: 3,
        finished_strings: 1,
        finished_unchanged_words: 0,
      },
    ]);
  });

  it("removes a deleted project's rows with it", async () => {
    const { organization, project, save, finish } = await createWorkspace();
    await save({ segment: "s1", text: "Hello world", locale: "fr-FR", on: "2026-06-01" });
    await finish({ segment: "s1", text: "Hello world", locale: "fr-FR", on: "2026-06-02" });
    await expectSummaryMatchesRecount(organization.id);
    expect((await summaryRows(organization.id)).length).toBeGreaterThan(0);

    await db.delete(schema.projects).where(eq(schema.projects.id, project.id));
    expect(await summaryRows(organization.id)).toEqual([]);
    expect(await recountedRows(organization.id)).toEqual([]);
  });

  /** Marks a project's strings, whatever wrote them. */
  const markStrings = (organizationId: string, projectId: string, segmentIds: string[]) =>
    markSummaryStrings(db, organizationId, projectId, segmentIds);
  const markedStrings = async (projectId: string) =>
    (
      await db
        .select({ segmentId: schema.reportingSummaryStrings.segmentId })
        .from(schema.reportingSummaryStrings)
        .where(eq(schema.reportingSummaryStrings.projectId, projectId))
        .orderBy(schema.reportingSummaryStrings.segmentId)
    ).map((mark) => mark.segmentId);
  const summaryProject = async (projectId: string) =>
    (
      await db
        .select()
        .from(schema.reportingSummaryProjects)
        .where(eq(schema.reportingSummaryProjects.projectId, projectId))
    )[0];

  /** Runs `inside` while another transaction, which ran `hold`, is still open. */
  async function whileHeld(
    hold: (tx: Parameters<Parameters<typeof db.transaction>[0]>[0]) => Promise<unknown>,
    inside: () => Promise<void>,
  ) {
    let release!: () => void;
    const released = new Promise<void>((resolve) => (release = resolve));
    let held!: () => void;
    const holding = new Promise<void>((resolve) => (held = resolve));
    const holder = db.transaction(async (tx) => {
      await hold(tx);
      held();
      await released;
    });
    try {
      await Promise.race([holding, holder]);
      await inside();
    } finally {
      release();
      await holder;
    }
  }

  it("does not wait for a write in progress, and counts it once it is saved", async () => {
    const { organization, project, save } = await createWorkspace();
    await save({ segment: "s1", text: "Hello world", locale: "fr-FR", on: "2026-06-01" });
    await expectSummaryMatchesRecount(organization.id);
    await markStrings(organization.id, project.id, ["s1"]);
    const before = await summaryRows(organization.id);
    await whileHeld(
      async (tx) => {
        await tx
          .update(schema.reportingAnalyses)
          .set({ billable: true })
          .where(eq(schema.reportingAnalyses.projectId, project.id));
        await markSummaryStrings(tx, organization.id, project.id, ["s1"]);
      },
      async () => {
        expect(
          await refreshStrings({ organizationId: organization.id, projectId: project.id }),
        ).toEqual({ outcome: "refreshed", strings: 1, more: false });
        expect(await summaryRows(organization.id)).toEqual(before);
      },
    );
    expect(await markedStrings(project.id)).toEqual(["s1"]);
    await expectSummaryMatchesRecount(organization.id);
    expect(await summaryRows(organization.id)).not.toEqual(before);
  });

  it("passes over a project another refresh is working on", async () => {
    const { organization, project, save } = await createWorkspace();
    await save({ segment: "s1", text: "Hello world", locale: "fr-FR", on: "2026-06-01" });
    const input = { organizationId: organization.id, projectId: project.id };
    const lockKey = `reporting-summary:${organization.id}:${project.id}`;
    await whileHeld(
      (tx) => tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${lockKey}, 0))`),
      async () => {
        expect(await refreshStrings(input)).toEqual({ outcome: "busy" });
        expect(await refreshPendingSummary({ organizationIds: [organization.id] })).toMatchObject({
          stringsRefreshed: 0,
          projectsSkipped: 1,
        });
      },
    );
    expect(await markedStrings(project.id)).toEqual(["s1"]);
    await expectSummaryMatchesRecount(organization.id);
  });

  it("leaves a project marked after the run started to the next run", async () => {
    const { organization, project, save } = await createWorkspace();
    await save({ segment: "s1", text: "Hello world", locale: "fr-FR", on: "2026-06-01" });
    await expectSummaryMatchesRecount(organization.id);
    await markStrings(organization.id, project.id, ["s1"]);
    // As a write that marks the string while the run is under way would stamp it.
    await db
      .update(schema.reportingSummaryStrings)
      .set({ markedAt: sql`now() + interval '1 minute'` })
      .where(eq(schema.reportingSummaryStrings.projectId, project.id));
    expect(await refreshPendingSummary({ organizationIds: [organization.id] })).toMatchObject({
      stringsRefreshed: 0,
    });
    expect(await markedStrings(project.id)).toEqual(["s1"]);
  });

  it("leaves a project with many marks until its running job ends, for an hour at most", async () => {
    const { organization, project, save, finish, createJob } = await createWorkspace();
    const job = await createJob();
    const run = () => refreshPendingSummary({ organizationIds: [organization.id], holdMarks: 3 });
    const string = (segment: string) => ({
      segment,
      text: `Hello ${segment}`,
      locale: "fr-FR",
      on: "2026-06-01",
      jobId: job.id,
    });
    // Few marks are counted at once, job or not.
    await save(string("s1"));
    expect(await run()).toMatchObject({ stringsRefreshed: 1 });

    for (const segment of ["s1", "s2", "s3"]) await save(string(segment));
    await finish(string("s1"));
    expect(await run()).toMatchObject({ stringsRefreshed: 0, projectsSkipped: 0 });
    expect(new Set(await markedStrings(project.id))).toEqual(new Set(["s1", "s2", "s3"]));

    // A job that runs on does not leave the summary old.
    await db
      .update(schema.reportingSummaryStrings)
      .set({ markedAt: sql`now() - interval '61 minutes'` })
      .where(eq(schema.reportingSummaryStrings.projectId, project.id));
    expect(await run()).toMatchObject({ stringsRefreshed: 3 });

    for (const segment of ["s1", "s2", "s3"]) await finish(string(segment));
    await markStrings(organization.id, project.id, ["s1", "s2", "s3"]);
    expect(await run()).toMatchObject({ stringsRefreshed: 0 });
    // People work on a task that waits for review, for days: it holds nothing back.
    await db
      .update(schema.jobs)
      .set({ status: "waiting_for_review" })
      .where(eq(schema.jobs.id, job.id));
    expect(await run()).toMatchObject({ stringsRefreshed: 3 });
    await expectSummaryMatchesRecount(organization.id);
  });

  it("keeps rebuilding a project while a job is running in it", async () => {
    const { organization, project, save, createJob } = await createWorkspace();
    const job = await createJob();
    for (const segment of ["s1", "s2", "s3"])
      await save({ segment, text: "Hello", locale: "fr-FR", on: "2026-06-01", jobId: job.id });
    await db
      .insert(schema.reportingSummaryProjects)
      .values({ organizationId: organization.id, projectId: project.id, rebuilding: true });
    expect(
      await refreshPendingSummary({ organizationIds: [organization.id], holdMarks: 3 }),
    ).toMatchObject({ stringsRefreshed: 3 });
    await expectSummaryMatchesRecount(organization.id);
  });

  it("gives up on a refresh that runs too long, takes fewer strings next time and starts with other projects", async () => {
    const { organization, project, user, save } = await createWorkspace();
    const segments = ["s1", "s2", "s3", "s4"];
    for (const segment of segments)
      await save({ segment, text: `Hello ${segment}`, locale: "fr-FR", on: "2026-06-01" });
    await expectSummaryMatchesRecount(organization.id);
    const before = await summaryRows(organization.id);
    // Something to change in the summary rows: every string becomes paid work.
    await db
      .update(schema.reportingAnalyses)
      .set({ billable: true })
      .where(eq(schema.reportingAnalyses.projectId, project.id));
    await markStrings(organization.id, project.id, segments);
    const run = (maxStrings?: number) =>
      refreshPendingSummary({
        organizationIds: [organization.id],
        statementTimeoutMs: 200,
        maxStrings,
      });
    await whileHeld(
      (tx) =>
        tx.execute(sql`
          select 1 from reporting_daily_by_task where project_id = ${project.id} for update`),
      async () => {
        expect(await run(4)).toMatchObject({ stringsRefreshed: 0, projectsSkipped: 1 });
        expect((await summaryProject(project.id))?.stringLimit).toBe(2);
        expect(await run(4)).toMatchObject({ stringsRefreshed: 0, projectsSkipped: 1 });
        expect(await summaryProject(project.id)).toMatchObject({
          stringLimit: 1,
          timedOutAt: expect.any(Date),
        });
        // Nothing changed, and nothing was forgotten.
        expect(await summaryRows(organization.id)).toEqual(before);
        expect(await markedStrings(project.id)).toEqual(segments);
      },
    );
    const [other] = await db
      .insert(schema.projects)
      .values({
        id: `project_${randomUUID()}`,
        organizationId: organization.id,
        createdByUserId: user.id,
        name: "Other",
      })
      .returning();
    await save({ segment: "o1", text: "Hi", locale: "fr-FR", projectId: other!.id });
    // The other project's mark is newer, yet it goes first: stopping after one refresh leaves
    // the project that timed out waiting.
    const stop = new AbortController();
    const signal = {
      get aborted() {
        return stop.signal.aborted;
      },
    } as AbortSignal;
    const counted = db.transaction.bind(db);
    const transaction = vi.spyOn(db, "transaction").mockImplementation(async (run, config) => {
      const result = await counted(run, config);
      stop.abort();
      return result;
    });
    try {
      await refreshPendingSummary({ organizationIds: [organization.id], signal });
    } finally {
      transaction.mockRestore();
    }
    expect(await markedStrings(other!.id)).toEqual([]);
    expect(await markedStrings(project.id)).toEqual(segments);

    await expectSummaryMatchesRecount(organization.id);
    expect((await summaryProject(project.id))?.timedOutAt).toBeNull();
  });

  it("builds the whole summary once for a workspace that has none", async () => {
    const { organization, save, finish } = await createWorkspace();
    await save({ segment: "s1", text: "Hello world", locale: "fr-FR", on: "2026-06-01" });
    await save({ segment: "s2", text: "Good morning", locale: "fr-FR", on: "2026-06-03" });
    await finish({ segment: "s1", text: "Hello world", locale: "fr-FR", on: "2026-06-04" });
    // As if the summary had never been built: no rows, no marks.
    await db
      .delete(schema.reportingSummaryStrings)
      .where(eq(schema.reportingSummaryStrings.organizationId, organization.id));

    expect(await ensureSummaryBuilt({ organizationIds: [organization.id] })).toBe(1);
    await expectSummaryMatchesRecount(organization.id);
    const [workspace] = await db
      .select()
      .from(schema.reportingWorkspaces)
      .where(eq(schema.reportingWorkspaces.organizationId, organization.id));
    expect(workspace?.summaryVersion).toBe(SUMMARY_VERSION);
    expect(await ensureSummaryBuilt({ organizationIds: [organization.id] })).toBe(0);
  });

  it("keeps the last numbers during a rebuild, then replaces them once every string is counted", async () => {
    const { organization, project, save, finish } = await createWorkspace();
    for (const segment of ["s1", "s2", "s3"])
      await save({ segment, text: `Hello ${segment}`, locale: "fr-FR", on: "2026-06-01" });
    await finish({ segment: "s1", text: "Hello s1", locale: "fr-FR", on: "2026-06-02" });
    await expectSummaryMatchesRecount(organization.id);
    // Rows an earlier version left: wrong numbers, and nothing known of how strings were counted.
    await db
      .update(schema.reportingDailyByTask)
      .set({ arrivedWords: 999 })
      .where(eq(schema.reportingDailyByTask.projectId, project.id));
    await db.execute(sql`
      delete from reporting_counted_analyses where analysis_id in (
        select id from reporting_analyses where project_id = ${project.id})`);
    await db
      .update(schema.reportingWorkspaces)
      .set({ summaryVersion: SUMMARY_VERSION - 1 })
      .where(eq(schema.reportingWorkspaces.organizationId, organization.id));
    const before = await summaryRows(organization.id);

    expect(await ensureSummaryBuilt({ organizationIds: [organization.id] })).toBe(1);
    const input = { organizationId: organization.id, projectId: project.id, maxStrings: 2 };
    expect(await refreshStrings(input)).toEqual({ outcome: "refreshed", strings: 2, more: true });
    expect(await summaryRows(organization.id)).toEqual(before);
    expect((await summaryProject(project.id))?.rebuilding).toBe(true);
    // Work recorded meanwhile, on a string already counted, is in the new numbers too.
    await finish({ segment: "s2", text: "Hello s2", locale: "fr-FR", on: "2026-06-03" });

    await expectSummaryMatchesRecount(organization.id, 2);
    expect((await summaryProject(project.id))?.rebuilding).toBe(false);
  });

  it("finishes a rebuild in refreshes of their own, which count no strings again when one runs too long", async () => {
    const { organization, project, save } = await createWorkspace();
    await save({ segment: "s1", text: "Hello world", locale: "fr-FR", on: "2026-06-01" });
    await expectSummaryMatchesRecount(organization.id);
    const rebuilds = await db.execute(sql`
      update reporting_workspaces set summary_version = null
      where organization_id = ${organization.id}`);
    expect(rebuilds.rowCount).toBe(1);
    await ensureSummaryBuilt({ organizationIds: [organization.id] });
    const input = { organizationId: organization.id, projectId: project.id };
    expect(await refreshStrings(input)).toEqual({ outcome: "refreshed", strings: 1, more: true });
    await whileHeld(
      (tx) =>
        tx.execute(sql`
          select 1 from reporting_daily_by_task where project_id = ${project.id} for update`),
      async () => {
        expect(
          await refreshPendingSummary({
            organizationIds: [organization.id],
            statementTimeoutMs: 200,
          }),
        ).toMatchObject({ projectsSkipped: 1 });
      },
    );
    expect(await summaryProject(project.id)).toMatchObject({
      rebuilding: true,
      stringLimit: null,
      timedOutAt: expect.any(Date),
    });
    expect(await markedStrings(project.id)).toEqual([]);
    await expectSummaryMatchesRecount(organization.id);
    expect((await summaryProject(project.id))?.rebuilding).toBe(false);
  });

  /** A project with a string for each day, whose rebuild has counted them all. */
  async function rebuildWithCountedStrings(days: string[]) {
    const workspace = await createWorkspace();
    const { organization, project, save } = workspace;
    for (const [index, on] of days.entries())
      await save({ segment: `s${index}`, text: `Hello ${index} world`, locale: "fr-FR", on });
    await expectSummaryMatchesRecount(organization.id);
    // A number something else made wrong, which only a finished rebuild repairs.
    await db
      .update(schema.reportingDailyByTask)
      .set({ arrivedWords: 999 })
      .where(eq(schema.reportingDailyByTask.projectId, project.id));
    await db
      .update(schema.reportingSummaryProjects)
      .set({ rebuilding: true })
      .where(eq(schema.reportingSummaryProjects.projectId, project.id));
    const step = () =>
      refreshStrings({
        organizationId: organization.id,
        projectId: project.id,
        analysesPerStep: 1,
      });
    const rebuiltRows = async () =>
      (
        await db
          .select({ id: schema.reportingSummaryRebuiltRows.id })
          .from(schema.reportingSummaryRebuiltRows)
          .where(eq(schema.reportingSummaryRebuiltRows.projectId, project.id))
      ).length;
    return { ...workspace, step, rebuiltRows };
  }

  it("keeps each step of finishing a rebuild, so a run that is cut off continues there", async () => {
    const { organization, project, step, rebuiltRows } = await rebuildWithCountedStrings([
      "2026-06-01",
      "2026-06-02",
      "2026-06-02",
      "2026-06-05",
    ]);
    const before = await summaryRows(organization.id);
    const stop = new AbortController();
    stop.abort();
    const added = { outcome: "refreshed", strings: 0, more: true };
    let rows = 0;
    // The two strings of one moment go together, and the last step finds nothing after them.
    for (let steps = 0; steps < 4; steps += 1) {
      expect(await step()).toEqual(added);
      // A run without time left changes nothing.
      await refreshPendingSummary({ organizationIds: [organization.id], signal: stop.signal });
      expect(await rebuiltRows()).toBeGreaterThanOrEqual(rows);
      rows = await rebuiltRows();
      // Reports keeps its last numbers meanwhile.
      expect(await summaryRows(organization.id)).toEqual(before);
    }
    expect(rows).toBeGreaterThan(0);
    expect(await step()).toEqual({ outcome: "refreshed", strings: 0, more: false });
    expect(await rebuiltRows()).toBe(0);
    expect(await summaryProject(project.id)).toMatchObject({
      rebuilding: false,
      rebuiltUntil: null,
    });
    await expectSummaryMatchesRecount(organization.id);
  });

  it("counts strings that change between the steps of a rebuild", async () => {
    const { organization, project, save, finish, step } = await rebuildWithCountedStrings([
      "2026-06-01",
      "2026-06-03",
      "2026-06-05",
    ]);
    await step();
    await step();
    // One behind the rebuild, one ahead of it, and new ones on both sides.
    await finish({ segment: "s0", text: "Hello 0 world", locale: "fr-FR", on: "2026-06-06" });
    await finish({ segment: "s2", text: "Hello 2 world", locale: "fr-FR", on: "2026-06-06" });
    await save({ segment: "s1", text: "Changed text here", locale: "fr-FR", on: "2026-06-04" });
    await save({ segment: "early", text: "Good morning", locale: "fr-FR", on: "2026-06-02" });
    await save({ segment: "late", text: "Good evening", locale: "fr-FR", on: "2026-06-07" });
    expect(await step()).toMatchObject({ strings: 5, more: true });
    await expectSummaryMatchesRecount(organization.id);
    expect((await summaryProject(project.id))?.rebuilding).toBe(false);
  });

  it("adds up from the start when a rebuild is started again", async () => {
    const { organization, project, step, rebuiltRows } = await rebuildWithCountedStrings([
      "2026-06-01",
      "2026-06-03",
    ]);
    await step();
    expect(await rebuiltRows()).toBeGreaterThan(0);
    await db.execute(sql`
      update reporting_workspaces set summary_version = null
      where organization_id = ${organization.id}`);
    await ensureSummaryBuilt({ organizationIds: [organization.id] });
    expect((await summaryProject(project.id))?.rebuiltUntil).toBeNull();
    await expectSummaryMatchesRecount(organization.id);
    expect(await rebuiltRows()).toBe(0);
  });

  it("keeps a rebuild that another run starts while a refresh is under way", async () => {
    const { organization, project, save } = await createWorkspace();
    await save({ segment: "s1", text: "Hello world", locale: "fr-FR", on: "2026-06-01" });
    await expectSummaryMatchesRecount(organization.id);
    await db
      .update(schema.reportingAnalyses)
      .set({ billable: true })
      .where(eq(schema.reportingAnalyses.projectId, project.id));
    await markStrings(organization.id, project.id, ["s1"]);
    const input = { organizationId: organization.id, projectId: project.id };
    let refresh!: ReturnType<typeof refreshStrings>;
    await whileHeld(
      (tx) =>
        tx.execute(sql`
          select 1 from reporting_daily_by_task where project_id = ${project.id} for update`),
      async () => {
        // It reads that no rebuild is under way, then waits for the held rows.
        refresh = refreshStrings(input);
        for (;;) {
          const [waiting] = (
            await db.execute<{ count: number }>(sql`
              select count(*)::integer as count from pg_stat_activity
              where cardinality(pg_blocking_pids(pid)) > 0
                and query like '%reporting_daily_by_task%' and datname = current_database()`)
          ).rows;
          if ((waiting?.count ?? 0) > 0) break;
          await new Promise((resolve) => setTimeout(resolve, 20));
        }
        await db
          .update(schema.reportingSummaryProjects)
          .set({ rebuilding: true })
          .where(eq(schema.reportingSummaryProjects.projectId, project.id));
      },
    );
    expect(await refresh).toMatchObject({ outcome: "refreshed", strings: 1 });
    expect((await summaryProject(project.id))?.rebuilding).toBe(true);
  });

  it("counts the strings of days marked by an older version", async () => {
    const { organization, project, save, finish } = await createWorkspace();
    await save({ segment: "s1", text: "Hello world", locale: "fr-FR", on: "2026-06-01" });
    await save({ segment: "s2", text: "Good morning", locale: "fr-FR", on: "2026-06-02" });
    await save({ segment: "s3", text: "Good evening", locale: "fr-FR", on: "2026-06-03" });
    await finish({ segment: "s2", text: "Good morning", locale: "fr-FR", on: "2026-06-05" });
    await db
      .delete(schema.reportingSummaryStrings)
      .where(eq(schema.reportingSummaryStrings.organizationId, organization.id));
    await db.insert(schema.reportingSummaryQueue).values(
      // The day a string arrived, and the day another was finished.
      ["2026-06-01", "2026-06-05"].map((markedDay) => ({
        organizationId: organization.id,
        projectId: project.id,
        day: markedDay,
      })),
    );
    expect(await refreshPendingSummary({ organizationIds: [organization.id] })).toMatchObject({
      stringsRefreshed: 2,
    });
    const left = await db
      .select()
      .from(schema.reportingSummaryQueue)
      .where(eq(schema.reportingSummaryQueue.organizationId, organization.id));
    expect(left).toEqual([]);
    const days = (await summaryRows(organization.id)).map((row) => row.day);
    expect(days).toEqual(["2026-06-01", "2026-06-02", "2026-06-05"]);
  });

  it("looks the taken strings up one by one, whatever the planner expects of a join", async () => {
    const { organization, project, save } = await createWorkspace();
    await save({ segment: "taken", text: "Hello world", locale: "fr-FR" });
    await save({ segment: "taken", text: "Hello world", locale: "de-DE" });
    await save({ segment: "left", text: "Good morning", locale: "fr-FR" });
    const ofProject = analysesOfTakenStrings({
      organizationId: organization.id,
      projectId: project.id,
    });
    await db.transaction(async (tx) => {
      await tx.execute(sql`
        create temp table reporting_summary_taken (
          segment_id text primary key, segment_no integer generated always as identity
        ) on commit drop
      `);
      await tx.execute(sql`insert into reporting_summary_taken (segment_id) values ('taken')`);
      const found = await tx.execute<{ target_locale: string }>(ofProject);
      expect(found.rows.map((row) => row.target_locale).sort()).toEqual(["de-DE", "fr-FR"]);

      // Makes the planner avoid lookups wherever the query leaves it a choice, as it did in
      // production, where it read millions of analyses to find those of 2,000 strings.
      await tx.execute(sql`select set_config('enable_nestloop', 'off', true)`);
      const plan = await tx.execute<{ "QUERY PLAN": string }>(sql`explain ${ofProject}`);
      const lines = plan.rows.map((row) => row["QUERY PLAN"]).join("\n");
      expect(lines).toContain("Nested Loop");
      expect(lines).not.toMatch(/(Merge|Hash) Join/);
      expect(lines).toMatch(/segment_id = t\.segment_id/);
    });
  });

  it("counts a string once in the project's current rows, however many tasks hold it", async () => {
    const { organization, project, save, finish, createJob } = await createWorkspace();
    const first = await createJob();
    const second = await createJob();
    await save({ segment: "greeting", text: "Hello world", locale: "fr-FR", jobId: first.id });
    await finish({ segment: "greeting", text: "Hello world", locale: "fr-FR", jobId: first.id });
    await save({ segment: "greeting", text: "Hello world", locale: "fr-FR", jobId: second.id });
    await expectSummaryMatchesRecount(organization.id);
    const current = await db
      .select({
        strings: schema.reportingCurrentByProject.arrivedStrings,
        done: schema.reportingCurrentByProject.arrivedDoneStrings,
      })
      .from(schema.reportingCurrentByProject)
      .where(eq(schema.reportingCurrentByProject.projectId, project.id));
    // The newest arrival is the second task's, which nobody has finished yet.
    expect(current).toEqual([{ strings: 1, done: 0 }]);
  });

  it("counts a string once in the project's rows however many tasks hold it, each task its own", async () => {
    const { organization, project, save, finish, createJob } = await createWorkspace();
    const first = await createJob();
    const second = await createJob();
    // Two tasks hold the same string in two languages; the first finished it in one.
    for (const locale of ["fr-FR", "de-DE"]) {
      await save({
        segment: "greeting",
        text: "Hello world",
        locale,
        jobId: first.id,
        on: "2026-06-01",
      });
      await save({
        segment: "greeting",
        text: "Hello world",
        locale,
        jobId: second.id,
        on: "2026-06-02",
      });
    }
    await finish({
      segment: "greeting",
      text: "Hello world",
      locale: "fr-FR",
      jobId: first.id,
      on: "2026-06-03",
    });
    await expectSummaryMatchesRecount(organization.id);

    const byTask = await db.execute<{ day: string; arrived: number; done: number }>(sql`
      select day::text, sum(arrived_words)::integer as arrived, sum(arrived_done_words)::integer as done
      from reporting_daily_by_task where project_id = ${project.id} and source = ''
      group by 1 order by 1`);
    expect(byTask.rows).toEqual([
      { day: "2026-06-01", arrived: 4, done: 2 },
      { day: "2026-06-02", arrived: 4, done: 0 },
    ]);
    // The project counts the string once per language, on the day it first arrived, done in the
    // language a task finished; its two words of source count once, not once per task.
    const byProject = await db.execute<{
      day: string;
      source: number;
      arrived: number;
      done: number;
    }>(sql`
      select day::text, sum(source_words)::integer as source, sum(arrived_words)::integer as arrived,
        sum(arrived_done_words)::integer as done
      from reporting_daily_by_project where project_id = ${project.id} and source = ''
      group by 1 order by 1`);
    expect(byProject.rows).toEqual([{ day: "2026-06-01", source: 2, arrived: 4, done: 2 }]);
  });

  it("leaves a cancelled task's unfinished strings out of Progress until another task finishes them", async () => {
    const { organization, project, save, finish, createJob } = await createWorkspace();
    const cancelled = await createJob();
    await save({
      segment: "greeting",
      text: "Hello world",
      locale: "fr-FR",
      jobId: cancelled.id,
      on: "2026-06-01",
    });
    await expectSummaryMatchesRecount(organization.id);
    const project_rows = () =>
      db.execute<{ arrived: number; done: number; abandoned: number }>(sql`
        select sum(arrived_words)::integer as arrived, sum(arrived_done_words)::integer as done,
          sum(abandoned_words)::integer as abandoned
        from reporting_daily_by_project where project_id = ${project.id} and source = ''`);
    expect((await project_rows()).rows[0]).toEqual({ arrived: 2, done: 0, abandoned: 0 });

    // Cancelled: nobody will finish the string in this task, so it leaves what Progress divides by.
    await db
      .update(schema.jobs)
      .set({ status: "cancelled", completedAt: new Date() })
      .where(eq(schema.jobs.id, cancelled.id));
    await captureJobStatus({
      jobId: cancelled.id,
      status: "cancelled",
    });
    await expectSummaryMatchesRecount(organization.id);
    expect((await project_rows()).rows[0]).toEqual({ arrived: 2, done: 0, abandoned: 2 });

    // Another task takes the string on, now: open again for the project as soon as it arrives,
    // before anyone finishes it.
    const next = await createJob();
    await save({ segment: "greeting", text: "Hello world", locale: "fr-FR", jobId: next.id });
    await expectSummaryMatchesRecount(organization.id);
    expect((await project_rows()).rows[0]).toEqual({ arrived: 2, done: 0, abandoned: 0 });

    // It finishes it: done for the project.
    await finish({
      segment: "greeting",
      text: "Hello world",
      locale: "fr-FR",
      jobId: next.id,
      on: "2026-06-06",
    });
    await expectSummaryMatchesRecount(organization.id);
    expect((await project_rows()).rows[0]).toEqual({ arrived: 2, done: 2, abandoned: 0 });
  });

  it("leaves a string out of Progress on the day it first arrived when the last task holding it ends", async () => {
    const { organization, project, save, createJob } = await createWorkspace();
    const first = await createJob();
    const last = await createJob();
    await save({
      segment: "greeting",
      text: "Hello world",
      locale: "fr-FR",
      jobId: first.id,
      on: "2026-06-01",
    });
    await save({
      segment: "greeting",
      text: "Hello world",
      locale: "fr-FR",
      jobId: last.id,
      on: "2026-06-02",
    });
    const cancel = async (jobId: string) => {
      await db
        .update(schema.jobs)
        .set({ status: "cancelled", completedAt: new Date() })
        .where(eq(schema.jobs.id, jobId));
      await captureJobStatus({ jobId, status: "cancelled" });
      await expectSummaryMatchesRecount(organization.id);
    };
    const projectRows = async () =>
      (
        await db.execute<{ day: string; abandoned: number }>(sql`
          select day::text, sum(abandoned_words)::integer as abandoned
          from reporting_daily_by_project where project_id = ${project.id} and source = ''
          group by 1 order by 1`)
      ).rows;

    // The later task still holds the string, so it stays open for the project.
    await cancel(first.id);
    expect(await projectRows()).toEqual([{ day: "2026-06-01", abandoned: 0 }]);
    // Ending the later task changes the row of the earlier task's day, where the string counts.
    await cancel(last.id);
    expect(await projectRows()).toEqual([{ day: "2026-06-01", abandoned: 2 }]);
  });

  it("counts a deleted task's unfinished strings as abandoned on the next run", async () => {
    const { organization, project, save, createJob } = await createWorkspace();
    const task = await createJob();
    await save({
      segment: "greeting",
      text: "Hello world",
      locale: "fr-FR",
      jobId: task.id,
      on: "2026-06-01",
    });
    await expectSummaryMatchesRecount(organization.id);
    await db.delete(schema.jobs).where(eq(schema.jobs.id, task.id));
    expect(await markedStrings(project.id)).toEqual([]);
    await expectSummaryMatchesRecount(organization.id);
    const rows = await db.execute<{ arrived: number; abandoned: number }>(sql`
      select sum(arrived_words)::integer as arrived, sum(abandoned_words)::integer as abandoned
      from reporting_daily_by_project where project_id = ${project.id} and source = ''`);
    expect(rows.rows[0]).toEqual({ arrived: 2, abandoned: 2 });
    // Counted once, not on every run.
    expect(await refreshPendingSummary({ organizationIds: [organization.id] })).toMatchObject({
      stringsRefreshed: 0,
    });
  });

  it("counts a task's unfinished strings by its status when nothing marked the change", async () => {
    const { organization, project, save, finish, createJob } = await createWorkspace();
    const task = await createJob();
    const done = { segment: "s1", text: "Hello world", locale: "fr-FR", jobId: task.id };
    await save({ ...done, on: "2026-06-01" });
    await finish({ ...done, on: "2026-06-01" });
    await save({ ...done, segment: "s2", text: "Good morning everyone", on: "2026-06-01" });
    const scope = { organizationIds: [organization.id] };
    const projectRow = async () =>
      (
        await db.execute<{ arrived: number; done: number; abandoned: number }>(sql`
          select sum(arrived_words)::integer as arrived, sum(arrived_done_words)::integer as done,
            sum(abandoned_words)::integer as abandoned
          from reporting_daily_by_project where project_id = ${project.id} and source = ''`)
      ).rows[0];
    await expectSummaryMatchesRecount(organization.id);
    expect(await projectRow()).toEqual({ arrived: 5, done: 2, abandoned: 0 });

    for (const { status, abandoned } of [
      { status: "failed", abandoned: 3 },
      { status: "waiting_for_review", abandoned: 0 },
      { status: "succeeded", abandoned: 3 },
      { status: "queued", abandoned: 0 },
    ] as const) {
      await db.update(schema.jobs).set({ status }).where(eq(schema.jobs.id, task.id));
      expect(await markedStrings(project.id)).toEqual([]);
      await expectSummaryMatchesRecount(organization.id);
      expect(await projectRow()).toEqual({ arrived: 5, done: 2, abandoned });
      // Counted once, not on every run.
      expect(await refreshPendingSummary(scope)).toMatchObject({ stringsRefreshed: 0 });
    }
  });

  it("does not mark a changed task's strings again while its project waits", async () => {
    const { organization, project, save, createJob } = await createWorkspace();
    const ended = await createJob();
    // Still running, so the project waits.
    await createJob();
    for (const segment of ["s1", "s2"])
      await save({ segment, text: "Hello world", locale: "fr-FR", jobId: ended.id });
    await expectSummaryMatchesRecount(organization.id);
    await db.update(schema.jobs).set({ status: "failed" }).where(eq(schema.jobs.id, ended.id));

    const held = { organizationIds: [organization.id], holdMarks: 2 };
    expect(await refreshPendingSummary(held)).toMatchObject({ stringsRefreshed: 0 });
    expect(await markedStrings(project.id)).toHaveLength(2);
    expect(await refreshPendingSummary(held)).toMatchObject({ stringsRefreshed: 0 });
    expect(await markedStrings(project.id)).toHaveLength(2);
    await expectSummaryMatchesRecount(organization.id);
  });

  it("deletes a task whose string also has a content editor analysis of the same text", async () => {
    const { organization, save, createJob } = await createWorkspace();
    const job = await createJob();
    await save({ segment: "s1", text: "Hello world", locale: "fr-FR", on: "2026-06-01" });
    await save({ segment: "s1", text: "Hello world", locale: "fr-FR", jobId: job.id });

    await db.delete(schema.jobs).where(eq(schema.jobs.id, job.id));
    await expectSummaryMatchesRecount(organization.id);
  });

  it("starts a workspace's reporting at its first record", async () => {
    const { organization, save } = await createWorkspace();
    await save({ segment: "s1", text: "Hello world", locale: "fr-FR", on: "2026-06-01" });
    const [workspace] = await db
      .select()
      .from(schema.reportingWorkspaces)
      .where(eq(schema.reportingWorkspaces.organizationId, organization.id));
    expect(workspace?.startedAt).toBeInstanceOf(Date);
  });
});
