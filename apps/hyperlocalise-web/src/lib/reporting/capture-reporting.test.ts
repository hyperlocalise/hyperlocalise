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

import { createHash, randomUUID } from "node:crypto";

import { and, eq, sql } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";

import { createProjectTestFixture } from "@/api/routes/project/project.fixture";
import { db, schema } from "@/lib/database/client";
import { ensureRepositorySourceFile } from "@/lib/file-storage/records";
import { saveNativeProjectContentEditorTranslation } from "@/lib/projects/content-editor/native-content-editor-service";
import { upsertProjectTranslationKeysFromEntries } from "@/lib/projects/translations/project-translation-service";
import { normalizeTranslationMemorySourceText } from "@/lib/translation/normalizeTranslationMemorySourceText";

import {
  analysisScopeLockKey,
  captureAnalysis,
  captureCompletions,
  captureJobStatus,
  captureTaskOverrides,
  isMemoryUnavailableError,
  MemoryScoreCache,
  recordAnalysis,
  resolveReportingRate,
  scoreAgainstMemory,
  sourceSimilarity,
} from "./capture";

/** The project's memories, as the app reads them; one test makes the read fail. */
const memoryMocks = vi.hoisted(() => ({
  listAttachedProjectMemories:
    vi.fn<
      (projectId: string) => Promise<{ memoryIds: string[]; penalties: Record<string, number> }>
    >(),
}));

vi.mock("@/lib/memory/ensure-default-native-project-memory", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/lib/memory/ensure-default-native-project-memory")>();
  memoryMocks.listAttachedProjectMemories.mockImplementation(actual.listAttachedProjectMemories);
  return { ...actual, listAttachedProjectMemories: memoryMocks.listAttachedProjectMemories };
});

const projectFixture = createProjectTestFixture();
const SOURCE_PATH = "locales/en.json";

beforeAll(async () => {
  await db.$client.query("select 1");
});

afterEach(async () => {
  await projectFixture.cleanup();
});

async function createProjectWithTranslationKey() {
  const { organization, project, user } = await projectFixture.createStoredProjectFixture();
  const sourceFile = await ensureRepositorySourceFile({
    organizationId: organization.id,
    projectId: project.id,
    sourcePath: SOURCE_PATH,
  });
  await upsertProjectTranslationKeysFromEntries({
    organizationId: organization.id,
    projectId: project.id,
    repositorySourceFileId: sourceFile.id,
    entries: [{ key: "greeting", text: "Hello world", context: null }],
  });
  const [translationKey] = await db
    .select({
      id: schema.projectTranslationKeys.id,
      sourceText: schema.projectTranslationKeys.sourceText,
    })
    .from(schema.projectTranslationKeys)
    .where(eq(schema.projectTranslationKeys.repositorySourceFileId, sourceFile.id))
    .limit(1);
  return { organization, project, user, translationKey: translationKey! };
}

describe("reporting capture", () => {
  it("scores source similarity without requiring an exact match", () => {
    expect(sourceSimilarity("Hello world", "Hello world")).toBe(100);
    expect(sourceSimilarity("Hello world", "Hello worlds")).toBeGreaterThan(80);
    expect(sourceSimilarity("Hello", "")).toBe(0);
  });

  it("preserves existing CAT job linkage and records billable work", async () => {
    const { organization, project, user, translationKey } = await createProjectWithTranslationKey();
    const [job] = await db
      .insert(schema.jobs)
      .values({
        id: `job_${randomUUID()}`,
        organizationId: organization.id,
        projectId: project.id,
        createdByUserId: user.id,
        kind: "translation",
        status: "running",
        workflowRunId: `run_${randomUUID()}`,
        inputPayload: {},
      })
      .returning();
    await db.insert(schema.projectTranslations).values({
      organizationId: organization.id,
      projectId: project.id,
      translationKeyId: translationKey.id,
      targetLocale: "fr-FR",
      text: "Bonjour",
      status: "draft",
      provenance: "translation_job",
      sourceJobId: job.id,
    });

    const saved = await saveNativeProjectContentEditorTranslation({
      organizationId: organization.id,
      projectId: project.id,
      sourcePath: SOURCE_PATH,
      targetLocale: "fr-FR",
      translationKeyId: translationKey.id,
      text: "Bonjour le monde",
      actorUserId: user.id,
    });
    expect(saved?.status).toBe("draft");

    const [translation] = await db
      .select({
        sourceJobId: schema.projectTranslations.sourceJobId,
        provenance: schema.projectTranslations.provenance,
      })
      .from(schema.projectTranslations)
      .where(
        and(
          eq(schema.projectTranslations.translationKeyId, translationKey.id),
          eq(schema.projectTranslations.targetLocale, "fr-FR"),
        ),
      );
    expect(translation).toMatchObject({
      sourceJobId: job.id,
      provenance: "manual",
    });

    const [analysis] = await db
      .select({
        jobId: schema.reportingAnalyses.jobId,
        billable: schema.reportingAnalyses.billable,
        isCurrent: schema.reportingAnalyses.isCurrent,
      })
      .from(schema.reportingAnalyses)
      .where(
        and(
          eq(schema.reportingAnalyses.organizationId, organization.id),
          eq(schema.reportingAnalyses.segmentId, translationKey.id),
          eq(schema.reportingAnalyses.jobId, job.id),
        ),
      );
    expect(analysis).toMatchObject({
      jobId: job.id,
      billable: true,
      isCurrent: true,
    });

    const completions = await db
      .select({ id: schema.reportingActivity.id })
      .from(schema.reportingActivity)
      .where(
        and(
          eq(schema.reportingActivity.organizationId, organization.id),
          eq(schema.reportingActivity.kind, "completion"),
          eq(schema.reportingActivity.jobId, job.id),
        ),
      );
    expect(completions).toHaveLength(1);
  });

  it("records manual CAT work without a job instead of skipping reporting", async () => {
    const { organization, project, user, translationKey } = await createProjectWithTranslationKey();

    await saveNativeProjectContentEditorTranslation({
      organizationId: organization.id,
      projectId: project.id,
      sourcePath: SOURCE_PATH,
      targetLocale: "fr-FR",
      translationKeyId: translationKey.id,
      text: "Bonjour",
      actorUserId: user.id,
    });

    const analyses = await db
      .select({
        jobId: schema.reportingAnalyses.jobId,
        billable: schema.reportingAnalyses.billable,
      })
      .from(schema.reportingAnalyses)
      .where(
        and(
          eq(schema.reportingAnalyses.organizationId, organization.id),
          eq(schema.reportingAnalyses.segmentId, translationKey.id),
        ),
      );
    expect(analyses).toEqual([{ jobId: null, billable: true }]);

    await saveNativeProjectContentEditorTranslation({
      organizationId: organization.id,
      projectId: project.id,
      sourcePath: SOURCE_PATH,
      targetLocale: "fr-FR",
      translationKeyId: translationKey.id,
      text: "Bonjour encore",
      actorUserId: user.id,
    });
    const afterRetry = await db
      .select({
        id: schema.reportingAnalyses.id,
        isCurrent: schema.reportingAnalyses.isCurrent,
      })
      .from(schema.reportingAnalyses)
      .where(
        and(
          eq(schema.reportingAnalyses.organizationId, organization.id),
          eq(schema.reportingAnalyses.segmentId, translationKey.id),
        ),
      );
    expect(afterRetry).toHaveLength(1);
    expect(afterRetry[0]?.isCurrent).toBe(true);

    const completions = await db
      .select({ id: schema.reportingActivity.id })
      .from(schema.reportingActivity)
      .where(
        and(
          eq(schema.reportingActivity.organizationId, organization.id),
          eq(schema.reportingActivity.kind, "completion"),
        ),
      );
    expect(completions).toHaveLength(1);
    const costs = await db
      .select({ id: schema.reportingCosts.id })
      .from(schema.reportingCosts)
      .where(eq(schema.reportingCosts.organizationId, organization.id));
    expect(costs).toHaveLength(1);
  });

  it("matches approved memory entries", async () => {
    const { organization, project, user } = await projectFixture.createStoredProjectFixture();
    const [memory] = await db
      .insert(schema.memories)
      .values({
        organizationId: organization.id,
        createdByUserId: user.id,
        name: "Reporting TM",
      })
      .returning();
    await db.insert(schema.projectMemories).values({
      organizationId: organization.id,
      projectId: project.id,
      memoryId: memory.id,
    });
    await db.insert(schema.memoryEntries).values({
      memoryId: memory.id,
      sourceLocale: "en-US",
      targetLocale: "fr-FR",
      sourceText: "Hello world",
      normalizedSourceText: normalizeTranslationMemorySourceText("Hello world"),
      targetText: "Bonjour le monde",
      reviewStatus: "approved",
    });
    await db.insert(schema.memoryEntries).values({
      memoryId: memory.id,
      sourceLocale: "en-US",
      targetLocale: "fr-FR",
      sourceText: "Hello worlds",
      normalizedSourceText: normalizeTranslationMemorySourceText("Hello worlds"),
      targetText: "Bonjour les mondes",
      reviewStatus: "approved",
    });

    expect(
      (
        await scoreAgainstMemory({
          memoryIds: [memory.id],
          sourceLocale: "en-US",
          targetLocale: "fr-FR",
          sourceTexts: ["Hello world"],
        })
      ).get("Hello world"),
    ).toBe(100);
    expect(
      (
        await scoreAgainstMemory({
          memoryIds: [memory.id],
          sourceLocale: "en-US",
          targetLocale: "fr-FR",
          sourceTexts: ["Hello worlds!"],
        })
      ).get("Hello worlds!"),
    ).toBeGreaterThan(80);

    await captureAnalysis({
      organizationId: organization.id,
      projectId: project.id,
      sourceLocale: "en-US",
      targetLocale: "fr-FR",
      sourceEntries: { greeting: "Hello world", other: "Hello worlds!" },
      billable: true,
    });
    const rows = await db
      .select({
        segmentId: schema.reportingAnalyses.segmentId,
        matchScore: schema.reportingAnalyses.matchScore,
      })
      .from(schema.reportingAnalyses)
      .where(eq(schema.reportingAnalyses.organizationId, organization.id));
    expect(rows.find((row) => row.segmentId === "greeting")?.matchScore).toBe(100);
    expect(rows.find((row) => row.segmentId === "other")?.matchScore).toBeGreaterThan(80);
    expect(
      (
        await scoreAgainstMemory({
          memoryIds: [memory.id],
          sourceLocale: "en-US",
          targetLocale: "fr-FR",
          sourceTexts: ["hello world"],
        })
      ).get("hello world"),
      // Case is kept: one letter's case is one edit of eleven.
    ).toBe(90);
    expect(
      (
        await scoreAgainstMemory({
          memoryIds: [memory.id],
          sourceLocale: "en-US",
          targetLocale: "fr-FR",
          sourceTexts: ["Hello brave world"],
        })
      ).get("Hello brave world"),
    ).toBeGreaterThan(50);
  });

  it("records an exact match translated in the string's own context as in context (101)", async () => {
    const { organization, project, user } = await projectFixture.createStoredProjectFixture();
    const [memory] = await db
      .insert(schema.memories)
      .values({ organizationId: organization.id, createdByUserId: user.id, name: "Context TM" })
      .returning();
    await db.insert(schema.projectMemories).values({
      organizationId: organization.id,
      projectId: project.id,
      memoryId: memory.id,
    });
    // A homograph: one source text, a unit per context.
    for (const [segmentKey, context, targetText] of [
      ["dialog.close", "Button that closes the dialog", "Fermer"],
      ["distance.close", "Adjective: near", "Proche"],
    ]) {
      await db.insert(schema.memoryEntries).values({
        memoryId: memory.id,
        sourceLocale: "en-US",
        targetLocale: "fr-FR",
        sourceText: "Close",
        normalizedSourceText: normalizeTranslationMemorySourceText("Close"),
        targetText,
        reviewStatus: "approved",
        metadata: { segmentKey, context },
      });
    }

    await captureAnalysis({
      organizationId: organization.id,
      projectId: project.id,
      sourceLocale: "en-US",
      targetLocale: "fr-FR",
      sourceEntries: { verb: "Close", adjective: "Close", footer: "Close" },
      segmentContexts: {
        verb: { segmentKey: "dialog.close", context: "Button that closes the dialog" },
        adjective: { segmentKey: "distance.close", context: "Adjective: near" },
        footer: { segmentKey: "footer.close", context: null },
      },
    });
    const rows = await db
      .select({
        segmentId: schema.reportingAnalyses.segmentId,
        matchScore: schema.reportingAnalyses.matchScore,
        bucket: schema.reportingAnalyses.bucket,
      })
      .from(schema.reportingAnalyses)
      .where(eq(schema.reportingAnalyses.organizationId, organization.id));
    const byId = new Map(rows.map((row) => [row.segmentId, row]));
    expect(byId.get("verb")).toMatchObject({ matchScore: 101, bucket: "101" });
    // The second "Close" in the run is a repetition of the first, whatever its context.
    expect(byId.get("adjective")).toMatchObject({ matchScore: 101, bucket: "repetition" });
    expect(byId.get("footer")).toMatchObject({ matchScore: 100, bucket: "repetition" });
  });

  it("scores a string saved alone the same as one in a larger group", async () => {
    const { organization, project, user } = await projectFixture.createStoredProjectFixture();
    const [memory] = await db
      .insert(schema.memories)
      .values({ organizationId: organization.id, createdByUserId: user.id, name: "Reporting TM" })
      .returning();
    await db.insert(schema.projectMemories).values({
      organizationId: organization.id,
      projectId: project.id,
      memoryId: memory.id,
    });
    await db.insert(schema.memoryEntries).values({
      memoryId: memory.id,
      sourceLocale: "en-US",
      targetLocale: "fr-FR",
      sourceText: "Download the translated files once every language has been approved",
      normalizedSourceText: normalizeTranslationMemorySourceText(
        "Download the translated files once every language has been approved",
      ),
      targetText: "Téléchargez les fichiers traduits",
      reviewStatus: "approved",
    });
    // Every word misspelled, so a keyword search finds nothing; the characters still match 80%.
    const typos = "Dxwnlxad txe traxslaxed fxles oxce exery lxnguxge hxs beex appxoved";
    const scoreOf = async (sourceEntries: Record<string, string>) => {
      await captureAnalysis({
        organizationId: organization.id,
        projectId: project.id,
        sourceLocale: "en-US",
        targetLocale: "fr-FR",
        sourceEntries,
      });
      const [row] = await db
        .select({ matchScore: schema.reportingAnalyses.matchScore })
        .from(schema.reportingAnalyses)
        .where(
          and(
            eq(schema.reportingAnalyses.organizationId, organization.id),
            eq(schema.reportingAnalyses.segmentId, Object.keys(sourceEntries)[0]),
          ),
        );
      return row?.matchScore;
    };

    expect(await scoreOf({ alone: typos })).toBe(80);
    expect(
      await scoreOf({ grouped: typos, b: "Save and close", c: "Open", d: "Cancel", e: "Delete" }),
    ).toBe(80);
  });

  it("scores a memory larger than one slice the same as one loaded whole", async () => {
    const { organization, user } = await projectFixture.createStoredProjectFixture();
    const [memory] = await db
      .insert(schema.memories)
      .values({ organizationId: organization.id, createdByUserId: user.id, name: "Sliced TM" })
      .returning();
    const sources = [
      "Download the translated files once every language has been approved",
      "Save your changes before you leave this page",
      "Invite team members to collaborate on translations",
      "Your subscription renews on the first day of every month",
      "Connect a repository to pick up new strings",
    ];
    await db.insert(schema.memoryEntries).values(
      sources.map((sourceText) => ({
        memoryId: memory.id,
        sourceLocale: "en-US",
        targetLocale: "fr-FR",
        sourceText,
        normalizedSourceText: normalizeTranslationMemorySourceText(sourceText),
        targetText: "Traduction",
        reviewStatus: "approved" as const,
      })),
    );
    const input = {
      memoryIds: [memory.id],
      sourceLocale: "en-US",
      targetLocale: "fr-FR",
      sourceTexts: [
        "Dxwnlxad txe traxslaxed fxles oxce exery lxnguxge hxs beex appxoved",
        "Save your changes before you leave the page",
        "Invite team members to collaborate on translations",
        "Quarterly invoices are emailed to the billing contact",
        "Connect a repository",
      ],
    };

    const whole = await scoreAgainstMemory(input);
    expect(whole.get(input.sourceTexts[0])).toBe(80);
    expect(whole.get(input.sourceTexts[2])).toBe(100);
    for (const sliceEntries of [1, 2, 3]) {
      expect(await scoreAgainstMemory(input, { sliceEntries })).toEqual(whole);
    }
    expect(
      await scoreAgainstMemory(
        { ...input, sourceTexts: [input.sourceTexts[0]] },
        { sliceEntries: 2 },
      ),
    ).toEqual(new Map([[input.sourceTexts[0], 80]]));
  });

  it("loads a memory once for scores that share it, through the cache", async () => {
    const { organization, user } = await projectFixture.createStoredProjectFixture();
    const [memory] = await db
      .insert(schema.memories)
      .values({ organizationId: organization.id, createdByUserId: user.id, name: "Cached TM" })
      .returning();
    await db.insert(schema.memoryEntries).values({
      memoryId: memory.id,
      sourceLocale: "en-US",
      targetLocale: "fr-FR",
      sourceText: "Hello world",
      normalizedSourceText: normalizeTranslationMemorySourceText("Hello world"),
      targetText: "Bonjour le monde",
      reviewStatus: "approved",
    });
    const input = { memoryIds: [memory.id], sourceLocale: "en-US", targetLocale: "fr-FR" };
    const cache = new MemoryScoreCache();
    const selects = vi.spyOn(db, "select");

    // An exact match is looked up without loading the memory; the close one loads it.
    const first = await scoreAgainstMemory(
      { ...input, sourceTexts: ["Hello world", "Hello wrld"] },
      { cache },
    );
    const loadsAfterFirst = selects.mock.calls.length;
    const second = await scoreAgainstMemory(
      { ...input, sourceTexts: ["Hello worlds", "Hello", "world", "Hello there world"] },
      { cache },
    );
    expect(selects.mock.calls.length).toBe(loadsAfterFirst);
    selects.mockRestore();
    expect(first.get("Hello world")).toBe(100);
    expect(second).toEqual(
      await scoreAgainstMemory({
        ...input,
        sourceTexts: ["Hello worlds", "Hello", "world", "Hello there world"],
      }),
    );
  });

  it("keeps one current analysis when captures of different source texts compete", async () => {
    const { organization, project } = await projectFixture.createStoredProjectFixture();
    const scope = {
      organizationId: organization.id,
      projectId: project.id,
      sourceLocale: "en-US",
      targetLocale: "fr-FR",
    };
    const currentRows = () =>
      db
        .select({ id: schema.reportingAnalyses.id })
        .from(schema.reportingAnalyses)
        .where(
          and(
            eq(schema.reportingAnalyses.organizationId, organization.id),
            eq(schema.reportingAnalyses.segmentId, "greeting"),
            eq(schema.reportingAnalyses.isCurrent, true),
          ),
        );
    // Hold the scope's lock from another connection, so both captures reach it before either writes.
    const holder = await db.$client.connect();
    await holder.query("begin");
    await holder.query("select pg_advisory_xact_lock(hashtextextended($1, 0))", [
      analysisScopeLockKey({ ...scope, step: "translation" }),
    ]);
    const {
      rows: [{ pid: holderPid }],
    } = await holder.query<{ pid: number }>("select pg_backend_pid() as pid");
    const captures = ["Save changes", "Save all changes"].map((text) =>
      captureAnalysis({ ...scope, sourceEntries: { greeting: text } }),
    );
    // Wait until both captures are blocked on the lock, rather than sleeping.
    for (;;) {
      const { rows } = await db.$client.query<{ count: number }>(
        "select count(*)::integer as count from pg_stat_activity where $1::integer = any(pg_blocking_pids(pid))",
        [holderPid],
      );
      if ((rows[0]?.count ?? 0) >= 2) break;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    expect(await currentRows()).toEqual([]);

    await holder.query("commit");
    holder.release();
    await Promise.all(captures);
    expect(await currentRows()).toHaveLength(1);
  });

  it("credits the person who post-edits a string a job already completed", async () => {
    const { organization, project, user } = await projectFixture.createStoredProjectFixture();
    const scope = {
      organizationId: organization.id,
      targetLocale: "fr-FR",
      sourceEntries: { greeting: "Hello world" },
    };
    await captureAnalysis({
      ...scope,
      projectId: project.id,
      sourceLocale: "en-US",
      billable: true,
    });
    await captureCompletions({ ...scope, provenance: "automated", source: "ai" });
    await captureCompletions({
      ...scope,
      provenance: "human",
      actorUserId: user.id,
      source: "person",
      unchanged: { greeting: false },
    });

    // The person rewrote the job's text, so the finished text is theirs, and changed.
    const completions = await db
      .select({
        actorUserId: schema.reportingActivity.actorUserId,
        source: schema.reportingActivity.source,
        unchanged: schema.reportingActivity.unchanged,
      })
      .from(schema.reportingActivity)
      .where(
        and(
          eq(schema.reportingActivity.organizationId, organization.id),
          eq(schema.reportingActivity.kind, "completion"),
        ),
      );
    expect(completions).toEqual([{ actorUserId: user.id, source: "person", unchanged: false }]);
  });

  it("dates a string a person finished after a job by the person's save, and marks both days", async () => {
    const { organization, project, user } = await projectFixture.createStoredProjectFixture();
    const scope = {
      organizationId: organization.id,
      targetLocale: "fr-FR",
      sourceEntries: { greeting: "Hello world" },
    };
    const jobDay = new Date("2026-10-01T10:00:00Z");
    const personDay = new Date("2026-10-20T10:00:00Z");
    await captureAnalysis({
      ...scope,
      projectId: project.id,
      sourceLocale: "en-US",
      occurredAt: { greeting: jobDay },
    });
    await captureCompletions({
      ...scope,
      provenance: "automated",
      source: "ai",
      occurredAt: { greeting: jobDay },
    });
    await db.delete(schema.reportingSummaryStrings);
    await captureCompletions({
      ...scope,
      provenance: "human",
      actorUserId: user.id,
      source: "person",
      unchanged: { greeting: false },
      occurredAt: { greeting: personDay },
    });

    // The rewrite is the person's work on their day, so a week's "AI" and "people" bars both move.
    const [completion] = await db
      .select({ createdAt: schema.reportingActivity.createdAt })
      .from(schema.reportingActivity)
      .where(
        and(
          eq(schema.reportingActivity.organizationId, organization.id),
          eq(schema.reportingActivity.kind, "completion"),
        ),
      );
    expect(completion.createdAt).toEqual(personDay);
    const marked = await db
      .select({ segmentId: schema.reportingSummaryStrings.segmentId })
      .from(schema.reportingSummaryStrings)
      .where(eq(schema.reportingSummaryStrings.organizationId, organization.id));
    expect(marked).toEqual([{ segmentId: "greeting" }]);
  });

  it("keeps a deleted task's id on its finished work, costs and time, and drops its pricing", async () => {
    const { organization, project, user } = await projectFixture.createStoredProjectFixture();
    const [task] = await db
      .insert(schema.jobs)
      .values({
        id: `job_${randomUUID()}`,
        organizationId: organization.id,
        projectId: project.id,
        createdByUserId: user.id,
        kind: "proofread",
        status: "waiting_for_review",
        inputPayload: {},
      })
      .returning();
    const scope = {
      organizationId: organization.id,
      jobId: task.id,
      targetLocale: "fr-FR",
      sourceEntries: { greeting: "Hello world" },
      step: "review" as const,
    };
    await captureAnalysis({ ...scope, projectId: project.id, sourceLocale: "en", billable: true });
    await captureCompletions({ ...scope, provenance: "human", actorUserId: user.id });
    await db.insert(schema.reportingTimeEntries).values({
      organizationId: organization.id,
      projectId: project.id,
      jobId: task.id,
      contributorId: user.id,
      step: "review",
      targetLocale: "fr-FR",
      workDate: new Date(),
      minutes: 30,
    });
    await db.insert(schema.reportingTaskRates).values({
      organizationId: organization.id,
      jobId: task.id,
      step: "review",
      overrideUsd: "50.00000000",
    });

    await db.delete(schema.jobs).where(eq(schema.jobs.id, task.id));

    // History stays the task's, shown as "Deleted task"; its pricing goes with the task.
    const jobIds = async (
      table:
        | typeof schema.reportingActivity
        | typeof schema.reportingCosts
        | typeof schema.reportingTimeEntries,
    ) =>
      (
        await db
          .select({ jobId: table.jobId })
          .from(table)
          .where(eq(table.organizationId, organization.id))
      ).map((row) => row.jobId);
    expect(await jobIds(schema.reportingActivity)).toEqual([task.id]);
    expect(await jobIds(schema.reportingCosts)).toEqual([task.id]);
    expect(await jobIds(schema.reportingTimeEntries)).toEqual([task.id]);
    expect(
      await db
        .select()
        .from(schema.reportingTaskRates)
        .where(eq(schema.reportingTaskRates.organizationId, organization.id)),
    ).toEqual([]);
  });

  it("names a memory that cannot be read when a strict write fails, and records without a band otherwise", async () => {
    const { organization, project } = await projectFixture.createStoredProjectFixture();
    const input = {
      organizationId: organization.id,
      projectId: project.id,
      sourceLocale: "en-US",
      targetLocale: "fr-FR",
      sourceEntries: { greeting: "Hello world" },
    };
    memoryMocks.listAttachedProjectMemories.mockRejectedValueOnce(new Error("memory down"));
    const failure = await recordAnalysis(input).catch((error: unknown) => error);
    expect(isMemoryUnavailableError(failure)).toBe(true);
    expect((failure as Error).message).toContain("memory down");
    // Any other failure is not one: the caller must not record strings without bands for it.
    expect(isMemoryUnavailableError(new Error("connection reset"))).toBe(false);

    // The forgiving write records the strings with no band instead.
    memoryMocks.listAttachedProjectMemories.mockRejectedValueOnce(new Error("memory down"));
    await captureAnalysis(input);
    const analyses = await db
      .select({ bucket: schema.reportingAnalyses.bucket })
      .from(schema.reportingAnalyses)
      .where(eq(schema.reportingAnalyses.organizationId, organization.id));
    expect(analyses).toEqual([{ bucket: "unavailable" }]);
  });

  it("keeps analysis capture from failing the caller", async () => {
    await expect(
      captureAnalysis({
        organizationId: randomUUID(),
        projectId: `project_${randomUUID()}`,
        sourceLocale: "en-US",
        targetLocale: "fr-FR",
        sourceEntries: { source: "Hello" },
      }),
    ).resolves.toBeUndefined();
  });

  it("posts a fixed task fee once when the job has succeeded", async () => {
    const { organization, project, user } = await projectFixture.createStoredProjectFixture();
    const [running] = await db
      .insert(schema.jobs)
      .values({
        id: `job_${randomUUID()}`,
        organizationId: organization.id,
        projectId: project.id,
        createdByUserId: user.id,
        kind: "translation",
        status: "running",
        inputPayload: {},
      })
      .returning();
    const [succeeded] = await db
      .insert(schema.jobs)
      .values({
        id: `job_${randomUUID()}`,
        organizationId: organization.id,
        projectId: project.id,
        createdByUserId: user.id,
        kind: "translation",
        status: "succeeded",
        completedAt: new Date("2026-06-02T12:00:00Z"),
        inputPayload: {},
      })
      .returning();
    const [runningRate, succeededRate] = await db
      .insert(schema.reportingTaskRates)
      .values([
        {
          organizationId: organization.id,
          jobId: running!.id,
          step: "translation",
          overrideUsd: "80",
        },
        {
          organizationId: organization.id,
          jobId: succeeded!.id,
          step: "translation",
          overrideUsd: "250",
        },
        {
          organizationId: organization.id,
          jobId: succeeded!.id,
          step: "review",
        },
      ])
      .returning();

    await captureTaskOverrides(running!.id);
    await captureTaskOverrides(succeeded!.id);
    await captureTaskOverrides(succeeded!.id);
    await captureJobStatus({
      jobId: succeeded!.id,
      status: "succeeded",
    });

    const costs = await db
      .select({
        jobId: schema.reportingCosts.jobId,
        operationKey: schema.reportingCosts.operationKey,
        amountUsd: schema.reportingCosts.amountUsd,
        kind: schema.reportingCosts.kind,
        basis: schema.reportingCosts.basis,
        step: schema.reportingCosts.step,
      })
      .from(schema.reportingCosts)
      .where(eq(schema.reportingCosts.organizationId, organization.id));
    expect(costs).toEqual([
      {
        jobId: succeeded!.id,
        operationKey: `task-override:${succeededRate!.id}`,
        amountUsd: "250.00000000",
        kind: "human",
        basis: "manual",
        step: "translation",
      },
    ]);
    expect(runningRate).toBeDefined();
  });

  it("keeps job status capture from failing the caller", async () => {
    await expect(
      captureJobStatus({
        jobId: `job_${randomUUID()}`,
        status: "running",
      }),
    ).resolves.toBeUndefined();

    const { organization, project, user } = await projectFixture.createStoredProjectFixture();
    const workflowRunId = `run_${randomUUID()}`;
    const [job] = await db
      .insert(schema.jobs)
      .values({
        id: `job_${randomUUID()}`,
        organizationId: organization.id,
        projectId: project.id,
        createdByUserId: user.id,
        kind: "translation",
        status: "running",
        workflowRunId,
        inputPayload: {},
      })
      .returning();

    const selectSpy = vi.spyOn(db, "select").mockImplementation(() => {
      throw new Error("reporting unavailable");
    });
    try {
      await expect(
        captureJobStatus({
          jobId: job.id,
          status: "running",
        }),
      ).resolves.toBeUndefined();
    } finally {
      selectSpy.mockRestore();
    }
  });

  it("prices a person's work in the rate's own unit", async () => {
    const { organization, project, user } = await projectFixture.createStoredProjectFixture();
    await db.insert(schema.reportingBudgets).values({
      organizationId: organization.id,
      projectId: project.id,
      budget: "1000.00000000",
      rateCardName: "Per character",
    });
    await db.insert(schema.reportingRates).values({
      organizationId: organization.id,
      name: "Per character",
      sourceLocale: "en",
      targetLocale: "ja-JP",
      step: "translation",
      basis: "character",
      rate: "0.05000000",
      percentages: { new: 100 },
    });
    const sourceEntries = { greeting: "Hello world" };
    await captureAnalysis({
      organizationId: organization.id,
      projectId: project.id,
      sourceLocale: "en",
      targetLocale: "ja-JP",
      sourceEntries,
      billable: true,
    });
    await captureCompletions({
      organizationId: organization.id,
      targetLocale: "ja-JP",
      sourceEntries,
      provenance: "human",
      actorUserId: user.id,
    });

    const [cost] = await db
      .select({ amountUsd: schema.reportingCosts.amountUsd, basis: schema.reportingCosts.basis })
      .from(schema.reportingCosts)
      .where(
        and(
          eq(schema.reportingCosts.organizationId, organization.id),
          eq(schema.reportingCosts.kind, "human"),
        ),
      );
    // "Hello world": 10 characters without spaces at $0.05.
    expect(cost).toEqual({ amountUsd: "0.50000000", basis: "rate" });
  });

  it("prices a post-edit line by how much the person changed the given text, else by memory band", async () => {
    const { organization, project, user } = await projectFixture.createStoredProjectFixture();
    await db.insert(schema.reportingBudgets).values({
      organizationId: organization.id,
      projectId: project.id,
      budget: "1000.00000000",
      rateCardName: "Post-edit",
    });
    // $1 a word; a light edit (95-99) is paid at 30%, new work at 100%.
    await db.insert(schema.reportingRates).values({
      organizationId: organization.id,
      name: "Post-edit",
      sourceLocale: "en",
      targetLocale: "fr-FR",
      step: "translation",
      basis: "word",
      pricing: "post_edit",
      rate: "1.00000000",
      percentages: { "95-99": 30, new: 100 },
    });
    const sourceEntries = { edited: "Hello world", scratch: "Good morning" };
    await captureAnalysis({
      organizationId: organization.id,
      projectId: project.id,
      sourceLocale: "en",
      targetLocale: "fr-FR",
      sourceEntries,
      billable: true,
    });
    await captureCompletions({
      organizationId: organization.id,
      targetLocale: "fr-FR",
      sourceEntries,
      provenance: "human",
      actorUserId: user.id,
      postEditScores: { edited: 97 },
    });

    const completions = await db
      .select({
        operationKey: schema.reportingActivity.operationKey,
        postEditScore: schema.reportingActivity.postEditScore,
        postEditBucket: schema.reportingActivity.postEditBucket,
        segmentId: schema.reportingAnalyses.segmentId,
      })
      .from(schema.reportingActivity)
      .innerJoin(
        schema.reportingAnalyses,
        eq(schema.reportingAnalyses.id, schema.reportingActivity.analysisId),
      )
      .where(eq(schema.reportingActivity.organizationId, organization.id));
    expect(
      Object.fromEntries(
        completions.map((row) => [row.segmentId, [row.postEditScore, row.postEditBucket]]),
      ),
    ).toEqual({ edited: [97, "95-99"], scratch: [null, null] });

    const costs = await db
      .select({
        operationKey: schema.reportingCosts.operationKey,
        amountUsd: schema.reportingCosts.amountUsd,
      })
      .from(schema.reportingCosts)
      .where(
        and(
          eq(schema.reportingCosts.organizationId, organization.id),
          eq(schema.reportingCosts.kind, "human"),
        ),
      );
    const costOf = (segmentId: string) => {
      const completion = completions.find((row) => row.segmentId === segmentId)!;
      const key = completion.operationKey.replace(/^completion:/, "human:");
      return costs.find((cost) => cost.operationKey === key)?.amountUsd;
    };
    // Two words: a light edit at 30%, and work with no given text by its memory band (new).
    expect(costOf("edited")).toBe("0.60000000");
    expect(costOf("scratch")).toBe("2.00000000");
  });

  it("reprices a person's later save of the same string", async () => {
    const { organization, project, user } = await projectFixture.createStoredProjectFixture();
    await db.insert(schema.reportingBudgets).values({
      organizationId: organization.id,
      projectId: project.id,
      budget: "1000.00000000",
      rateCardName: "Post-edit",
    });
    await db.insert(schema.reportingRates).values({
      organizationId: organization.id,
      name: "Post-edit",
      sourceLocale: "en",
      targetLocale: "fr-FR",
      step: "translation",
      basis: "word",
      pricing: "post_edit",
      rate: "1.00000000",
      percentages: { "95-99": 30, new: 100 },
    });
    const sourceEntries = { greeting: "Hello world" };
    const scope = {
      organizationId: organization.id,
      targetLocale: "fr-FR",
      sourceEntries,
      provenance: "human" as const,
      actorUserId: user.id,
    };
    await captureAnalysis({
      ...scope,
      projectId: project.id,
      sourceLocale: "en",
      billable: true,
    });
    await captureCompletions({
      ...scope,
      postEditScores: { greeting: 97 },
      occurredAt: { greeting: new Date("2026-06-02T10:00:00Z") },
    });
    await captureCompletions({
      ...scope,
      postEditScores: { greeting: 50 },
      occurredAt: { greeting: new Date("2026-06-03T10:00:00Z") },
    });

    const [completion] = await db
      .select({
        postEditScore: schema.reportingActivity.postEditScore,
        postEditBucket: schema.reportingActivity.postEditBucket,
      })
      .from(schema.reportingActivity)
      .where(eq(schema.reportingActivity.organizationId, organization.id));
    expect(completion).toEqual({ postEditScore: 50, postEditBucket: "50-74" });
    const [cost] = await db
      .select({ amountUsd: schema.reportingCosts.amountUsd })
      .from(schema.reportingCosts)
      .where(
        and(
          eq(schema.reportingCosts.organizationId, organization.id),
          eq(schema.reportingCosts.kind, "human"),
        ),
      );
    // Two words, 50-74 has no share so it is paid in full, replacing the earlier 30% light-edit price.
    expect(cost?.amountUsd).toBe("2.00000000");
  });

  describe("pricing finished work", () => {
    const WORDS = "Hello world";
    const humanCosts = (organizationId: string) =>
      db
        .select({ amountUsd: schema.reportingCosts.amountUsd, basis: schema.reportingCosts.basis })
        .from(schema.reportingCosts)
        .where(
          and(
            eq(schema.reportingCosts.organizationId, organizationId),
            eq(schema.reportingCosts.kind, "human"),
          ),
        );
    const line = (
      organizationId: string,
      name: string,
      basis: "word" | "hour",
      rate: string,
      percentages: Record<string, number> = { new: 100 },
    ) => ({
      organizationId,
      name,
      sourceLocale: "en",
      targetLocale: "fr-FR",
      step: "review" as const,
      basis,
      rate,
      percentages,
    });
    const createTask = async (organizationId: string, projectId: string, userId: string) => {
      const [task] = await db
        .insert(schema.jobs)
        .values({
          id: `job_${randomUUID()}`,
          organizationId,
          projectId,
          createdByUserId: userId,
          kind: "proofread",
          status: "waiting_for_review",
          inputPayload: {},
        })
        .returning();
      return task!;
    };

    it("prices work at the task's own card, set after its strings arrived, not the budget's", async () => {
      const { organization, project, user } = await projectFixture.createStoredProjectFixture();
      const task = await createTask(organization.id, project.id, user.id);
      // The budget's card pays review by the hour; the task's card, set once the quote was read,
      // pays per word. Before, the strings kept the hourly line they arrived under and the work
      // was recorded at $0.
      await db.insert(schema.reportingBudgets).values({
        organizationId: organization.id,
        projectId: project.id,
        budget: "1000.00000000",
        rateCardName: "Hourly",
      });
      await db
        .insert(schema.reportingRates)
        .values([
          line(organization.id, "Hourly", "hour", "60.00000000"),
          line(organization.id, "Task card", "word", "0.50000000"),
        ]);
      const scope = {
        organizationId: organization.id,
        jobId: task.id,
        targetLocale: "fr-FR",
        sourceEntries: { greeting: WORDS },
        step: "review" as const,
      };
      await captureAnalysis({
        ...scope,
        projectId: project.id,
        sourceLocale: "en",
        billable: true,
      });
      await db.insert(schema.reportingTaskRates).values({
        organizationId: organization.id,
        jobId: task.id,
        step: "review",
        rateCardName: "Task card",
        pricedAt: sql`clock_timestamp()`,
      });
      await captureCompletions({ ...scope, provenance: "human", actorUserId: user.id });

      expect(await humanCosts(organization.id)).toEqual([
        { amountUsd: "1.00000000", basis: "rate" },
      ]);
    });

    it("prices nothing per string under an hourly task card, whatever the budget's card pays", async () => {
      const { organization, project, user } = await projectFixture.createStoredProjectFixture();
      const task = await createTask(organization.id, project.id, user.id);
      await db.insert(schema.reportingBudgets).values({
        organizationId: organization.id,
        projectId: project.id,
        budget: "1000.00000000",
        rateCardName: "Per word",
      });
      await db
        .insert(schema.reportingRates)
        .values([
          line(organization.id, "Per word", "word", "0.10000000"),
          line(organization.id, "Hourly", "hour", "60.00000000"),
        ]);
      const scope = {
        organizationId: organization.id,
        jobId: task.id,
        targetLocale: "fr-FR",
        sourceEntries: { greeting: WORDS },
        step: "review" as const,
      };
      await captureAnalysis({
        ...scope,
        projectId: project.id,
        sourceLocale: "en",
        billable: true,
      });
      await db.insert(schema.reportingTaskRates).values({
        organizationId: organization.id,
        jobId: task.id,
        step: "review",
        rateCardName: "Hourly",
        pricedAt: sql`clock_timestamp()`,
      });
      await captureCompletions({ ...scope, provenance: "human", actorUserId: user.id });

      // The task's time is what the hourly line prices; its strings cost nothing on their own.
      expect(await humanCosts(organization.id)).toEqual([]);
    });

    it("pays work whose match band could not be worked out as new work, as the estimate does", async () => {
      const { organization, project, user } = await projectFixture.createStoredProjectFixture();
      await db.insert(schema.reportingBudgets).values({
        organizationId: organization.id,
        projectId: project.id,
        budget: "1000.00000000",
        rateCardName: "Per word",
      });
      await db
        .insert(schema.reportingRates)
        .values(line(organization.id, "Per word", "word", "0.10000000", { new: 50, "100": 0 }));
      // Recorded while the memory could not be read: no score, so no band.
      await db.insert(schema.reportingAnalyses).values({
        organizationId: organization.id,
        projectId: project.id,
        step: "review",
        segmentId: "greeting",
        sourceRevision: createHash("sha256").update(WORDS).digest("hex"),
        sourceLocale: "en",
        targetLocale: "fr-FR",
        words: 2,
        billable: true,
        bucket: "unavailable",
      });
      await captureCompletions({
        organizationId: organization.id,
        targetLocale: "fr-FR",
        sourceEntries: { greeting: WORDS },
        step: "review",
        provenance: "human",
        actorUserId: user.id,
      });

      // 2 words at $0.10, paid at the new band's 50%.
      expect(await humanCosts(organization.id)).toEqual([
        { amountUsd: "0.10000000", basis: "rate" },
      ]);
    });
  });

  it("treats a rate line taken off its card as no rate", async () => {
    const { organization, project } = await projectFixture.createStoredProjectFixture();
    await db.insert(schema.reportingBudgets).values({
      organizationId: organization.id,
      projectId: project.id,
      budget: "1000.00000000",
      rateCardName: "Standard",
    });
    const line = {
      organizationId: organization.id,
      name: "Standard",
      sourceLocale: "en",
      targetLocale: "fr-FR",
      step: "translation" as const,
      basis: "word" as const,
      rate: "0.12000000",
    };
    await db.insert(schema.reportingRates).values({ ...line, createdAt: new Date("2026-01-01") });
    const input = {
      organizationId: organization.id,
      projectId: project.id,
      sourceLocale: "en",
      targetLocale: "fr-FR",
      step: "translation" as const,
    };
    expect(await resolveReportingRate(input)).toMatchObject({ rate: "0.12000000" });
    await db
      .insert(schema.reportingRates)
      .values({ ...line, retired: true, createdAt: new Date("2026-02-01") });
    expect(await resolveReportingRate(input)).toBeNull();
  });
});
