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

import { and, eq, sql } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it } from "vite-plus/test";

import { createProjectTestFixture } from "@/api/routes/project/project.fixture";
import { insertStoredSourceFile } from "@/api/routes/public-jobs/public-jobs.fixture";
import { db, schema } from "@/lib/database/client";
import { ensureRepositorySourceFile } from "@/lib/file-storage/records";
import { upsertProjectTranslationKeysFromEntries } from "@/lib/projects/translations/project-translation-service";

import { refreshPendingSummary } from "./summary";
import {
  keyTaskSpansForStrings,
  personTasksForString,
  withKeyTasks,
  analyseTaskLanguage,
  analyseTaskStrings,
  openPersonTaskForString,
  personTaskAt,
  personTaskForSave,
} from "./task-analysis";
import { setTaskAnalysisStatus } from "./task-analysis-status";

const projectFixture = createProjectTestFixture();
const SOURCE_PATH = "locales/en.json";

/** The words a task's review has arrived with, in the summary the Reports page reads. */
async function summaryWords(jobId: string) {
  const [row] = await db
    .select({
      words: sql<number>`coalesce(sum(${schema.reportingDailyByTask.arrivedWords}), 0)::int`,
    })
    .from(schema.reportingDailyByTask)
    .where(
      and(
        eq(schema.reportingDailyByTask.jobId, jobId),
        eq(schema.reportingDailyByTask.step, "review"),
      ),
    );
  return row.words;
}

beforeAll(async () => {
  await db.$client.query("select 1");
});

afterEach(async () => {
  await projectFixture.cleanup();
});

/** A project with one file of two visible strings and one hidden one, and a version of the file. */
async function createFileWithStrings() {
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
    entries: [
      { key: "greeting", text: "Hello world", context: null },
      { key: "farewell", text: "Goodbye for now", context: null },
      { key: "hidden", text: "Not shown", context: null },
    ],
  });
  await db
    .update(schema.projectTranslationKeys)
    .set({ isHidden: true })
    .where(
      and(
        eq(schema.projectTranslationKeys.repositorySourceFileId, sourceFile.id),
        eq(schema.projectTranslationKeys.key, "hidden"),
      ),
    );
  const storedFile = await insertStoredSourceFile({
    organizationId: organization.id,
    projectId: project.id,
    filename: "en.json",
    contentType: "application/json",
    sourceKind: "repository_file",
    metadata: { sourcePath: SOURCE_PATH },
  });
  const [version] = await db
    .insert(schema.repositorySourceFileVersions)
    .values({
      repositorySourceFileId: sourceFile.id,
      organizationId: organization.id,
      projectId: project.id,
      sourcePath: SOURCE_PATH,
      storedFileId: storedFile.id,
    })
    .returning();
  const createPersonTask = async (input: {
    kind: "translation" | "proofread";
    targetLocales?: string[];
    createdAt?: Date;
  }) => {
    const [job] = await db
      .insert(schema.jobs)
      .values({
        id: `job_${randomUUID()}`,
        organizationId: organization.id,
        projectId: project.id,
        createdByUserId: user.id,
        kind: input.kind,
        status: "waiting_for_review",
        inputPayload: {
          sourceLocale: "en-US",
          targetLocales: input.targetLocales ?? ["fr-FR"],
          metadata: { title: `${input.kind} task` },
        },
        ...(input.createdAt ? { createdAt: input.createdAt } : {}),
      })
      .returning();
    await db
      .insert(schema.translationJobDetails)
      .values({ jobId: job!.id, type: "file", sourceFileVersionId: version!.id });
    return job!;
  };
  return { organization, project, sourceFile, createPersonTask };
}

describe("analyseTaskStrings", () => {
  it("records a task's visible strings as arrived for each language, once", async () => {
    const { organization, project, sourceFile, createPersonTask } = await createFileWithStrings();
    const task = await createPersonTask({ kind: "proofread", targetLocales: ["fr-FR", "de-DE"] });
    const input = {
      organizationId: organization.id,
      projectId: project.id,
      jobId: task.id,
      step: "review" as const,
      sourceLocale: "en-US",
      targetLocales: ["fr-FR", "de-DE"],
      repositorySourceFileId: sourceFile.id,
    };
    expect(await analyseTaskStrings(input)).toEqual({ strings: 2 });
    // Running again, as a retried step would, adds nothing.
    expect((await analyseTaskStrings(input)).strings).toBe(2);

    const analyses = await db
      .select()
      .from(schema.reportingAnalyses)
      .where(eq(schema.reportingAnalyses.jobId, task.id));
    expect(analyses).toHaveLength(4);
    expect(analyses.every((row) => row.step === "review" && row.billable && row.isCurrent)).toBe(
      true,
    );
    expect(new Set(analyses.map((row) => row.targetLocale))).toEqual(new Set(["fr-FR", "de-DE"]));
    expect(analyses.map((row) => row.words).sort((a, b) => (a ?? 0) - (b ?? 0))).toEqual([
      2, 2, 3, 3,
    ]);
  });

  it("marks the task's strings, so the scheduled run shows its strings in its report", async () => {
    const { organization, project, sourceFile, createPersonTask } = await createFileWithStrings();
    const task = await createPersonTask({ kind: "proofread" });
    const { strings } = await analyseTaskStrings({
      organizationId: organization.id,
      projectId: project.id,
      jobId: task.id,
      step: "review",
      sourceLocale: "en-US",
      targetLocales: ["fr-FR"],
      repositorySourceFileId: sourceFile.id,
    });
    // Recorded, but the summary the report reads does not have it until the scheduled run.
    expect(await summaryWords(task.id)).toBe(0);
    const marks = await db
      .selectDistinct({ segmentId: schema.reportingSummaryStrings.segmentId })
      .from(schema.reportingSummaryStrings)
      .where(eq(schema.reportingSummaryStrings.projectId, project.id));
    expect(marks).toHaveLength(strings);

    await refreshPendingSummary({ organizationIds: [organization.id] });
    expect(await summaryWords(task.id)).toBe(5);
  });
});

describe("analyseTaskStrings for a task made of chosen strings", () => {
  it("records only the task's own visible strings", async () => {
    const { organization, project, sourceFile, createPersonTask } = await createFileWithStrings();
    const task = await createPersonTask({ kind: "proofread" });
    await db
      .update(schema.translationJobDetails)
      .set({ type: "keys", sourceFileVersionId: null })
      .where(eq(schema.translationJobDetails.jobId, task.id));
    const keys = await db
      .select({ id: schema.projectTranslationKeys.id, key: schema.projectTranslationKeys.key })
      .from(schema.projectTranslationKeys)
      .where(eq(schema.projectTranslationKeys.repositorySourceFileId, sourceFile.id));
    const idOf = (key: string) => keys.find((row) => row.key === key)!.id;
    // "farewell" stays out of the task; "hidden" is in it but hidden.
    await db.insert(schema.translationJobKeys).values([
      { jobId: task.id, translationKeyId: idOf("greeting") },
      { jobId: task.id, translationKeyId: idOf("hidden") },
    ]);

    const result = await analyseTaskStrings({
      organizationId: organization.id,
      projectId: project.id,
      jobId: task.id,
      step: "review",
      sourceLocale: "en-US",
      targetLocales: ["fr-FR"],
      repositorySourceFileId: null,
    });

    expect(result.strings).toBe(1);
    const analyses = await db
      .select({
        segmentId: schema.reportingAnalyses.segmentId,
        words: schema.reportingAnalyses.words,
      })
      .from(schema.reportingAnalyses)
      .where(eq(schema.reportingAnalyses.jobId, task.id));
    expect(analyses).toEqual([{ segmentId: idOf("greeting"), words: 2 }]);
  });
});

describe("personTasksForString with a task made of chosen strings", () => {
  it("covers a string's approvals by a proofread task holding it, never by an AI run", async () => {
    const { organization, project, sourceFile, createPersonTask } = await createFileWithStrings();
    const [key] = await db
      .select({ id: schema.projectTranslationKeys.id })
      .from(schema.projectTranslationKeys)
      .where(
        and(
          eq(schema.projectTranslationKeys.repositorySourceFileId, sourceFile.id),
          eq(schema.projectTranslationKeys.key, "greeting"),
        ),
      );
    const proofread = await createPersonTask({ kind: "proofread" });
    // A queued or cancelled AI run has no workflow run either, like a task for people.
    const aiRun = await createPersonTask({ kind: "translation" });
    for (const job of [proofread, aiRun]) {
      await db
        .update(schema.translationJobDetails)
        .set({ type: "keys", sourceFileVersionId: null })
        .where(eq(schema.translationJobDetails.jobId, job.id));
      await db
        .insert(schema.translationJobKeys)
        .values({ jobId: job.id, translationKeyId: key!.id });
    }
    const lookup = {
      organizationId: organization.id,
      projectId: project.id,
      repositorySourceFileId: sourceFile.id,
      translationKeyId: key!.id,
      targetLocale: "fr-FR",
    };

    expect(
      (await personTasksForString({ ...lookup, step: "review" })).map((task) => task.id),
    ).toEqual([proofread.id]);
    expect(await personTasksForString({ ...lookup, step: "translation" })).toEqual([]);
  });

  it("covers a string's translations by a translate task for people holding it", async () => {
    const { organization, project, sourceFile, createPersonTask } = await createFileWithStrings();
    const [key] = await db
      .select({ id: schema.projectTranslationKeys.id })
      .from(schema.projectTranslationKeys)
      .where(
        and(
          eq(schema.projectTranslationKeys.repositorySourceFileId, sourceFile.id),
          eq(schema.projectTranslationKeys.key, "greeting"),
        ),
      );
    const translateTask = await createPersonTask({ kind: "translation" });
    const aiRun = await createPersonTask({ kind: "translation" });
    await db
      .update(schema.jobs)
      .set({
        inputPayload: {
          sourceLocale: "en-US",
          targetLocales: ["fr-FR"],
          metadata: { workflowTaskStep: "translate" },
        },
      })
      .where(eq(schema.jobs.id, translateTask.id));
    for (const job of [translateTask, aiRun]) {
      await db
        .update(schema.translationJobDetails)
        .set({ type: "keys", sourceFileVersionId: null })
        .where(eq(schema.translationJobDetails.jobId, job.id));
      await db
        .insert(schema.translationJobKeys)
        .values({ jobId: job.id, translationKeyId: key!.id });
    }
    const lookup = {
      organizationId: organization.id,
      projectId: project.id,
      repositorySourceFileId: sourceFile.id,
      translationKeyId: key!.id,
      targetLocale: "fr-FR",
    };

    expect(
      (await personTasksForString({ ...lookup, step: "translation" })).map((task) => task.id),
    ).toEqual([translateTask.id]);
    expect(await personTasksForString({ ...lookup, step: "review" })).toEqual([]);

    // The batch read used by editor saves finds the same task, at the translation step only.
    const spans = await keyTaskSpansForStrings(organization.id, [key!.id]);
    expect(spans.get(key!.id)?.map((span) => [span.id, span.step])).toEqual([
      [translateTask.id, "translation"],
    ]);
    const base = { projectId: project.id, targetLocale: "fr-FR" };
    expect(
      withKeyTasks([], spans.get(key!.id), { ...base, step: "translation" }).map((t) => t.id),
    ).toEqual([translateTask.id]);
    expect(withKeyTasks([], spans.get(key!.id), { ...base, step: "review" })).toEqual([]);
    // A string in no file is still covered by the key task.
    expect(
      (
        await personTasksForString({ ...lookup, repositorySourceFileId: null, step: "translation" })
      ).map((task) => task.id),
    ).toEqual([translateTask.id]);
  });
});

describe("keyTaskSpansForStrings", () => {
  it("leaves out a task waiting on an earlier job, as personTasksForString does", async () => {
    const { organization, sourceFile, createPersonTask } = await createFileWithStrings();
    const [key] = await db
      .select({ id: schema.projectTranslationKeys.id })
      .from(schema.projectTranslationKeys)
      .where(eq(schema.projectTranslationKeys.repositorySourceFileId, sourceFile.id))
      .limit(1);
    const earlier = await createPersonTask({ kind: "translation" });
    const waiting = await createPersonTask({ kind: "proofread" });
    const open = await createPersonTask({ kind: "proofread" });
    await db
      .update(schema.jobs)
      .set({ afterJobId: earlier.id, status: "queued" })
      .where(eq(schema.jobs.id, waiting.id));
    for (const job of [waiting, open]) {
      await db
        .update(schema.translationJobDetails)
        .set({ type: "keys", sourceFileVersionId: null })
        .where(eq(schema.translationJobDetails.jobId, job.id));
      await db
        .insert(schema.translationJobKeys)
        .values({ jobId: job.id, translationKeyId: key!.id });
    }

    const spans = await keyTaskSpansForStrings(organization.id, [key!.id]);
    expect(spans.get(key!.id)?.map((span) => span.id)).toEqual([open.id]);
  });
});

describe("analyseTaskLanguage", () => {
  it("notes its progress on the task's analysis, and records without bands when asked", async () => {
    const { organization, project, sourceFile, createPersonTask } = await createFileWithStrings();
    const task = await createPersonTask({ kind: "proofread", targetLocales: ["fr-FR", "de-DE"] });
    const state = { organizationId: organization.id, jobId: task.id, step: "review" as const };
    await setTaskAnalysisStatus({ ...state, status: "pending" });
    const input = {
      ...state,
      projectId: project.id,
      sourceLocale: "en-US",
      repositorySourceFileId: sourceFile.id,
    };
    await analyseTaskLanguage({ ...input, targetLocale: "fr-FR" });
    expect(
      await db
        .select()
        .from(schema.reportingTaskAnalyses)
        .where(eq(schema.reportingTaskAnalyses.jobId, task.id)),
    ).toMatchObject([{ step: "review", status: "pending", strings: 2, incomplete: false }]);

    // The memory could not be read for the second language: its strings still arrive, without a band.
    await analyseTaskLanguage({ ...input, targetLocale: "de-DE", withoutMemory: true });
    const buckets = await db
      .select({
        targetLocale: schema.reportingAnalyses.targetLocale,
        bucket: schema.reportingAnalyses.bucket,
      })
      .from(schema.reportingAnalyses)
      .where(eq(schema.reportingAnalyses.jobId, task.id));
    const bucketsOf = (locale: string) =>
      buckets.filter((row) => row.targetLocale === locale).map((row) => row.bucket);
    expect(bucketsOf("de-DE")).toEqual(["unavailable", "unavailable"]);
    expect(bucketsOf("fr-FR")).toEqual(["new", "new"]);
  });
});

describe("openPersonTaskForString", () => {
  it("finds the newest open task for people covering the file, language and step", async () => {
    const { organization, project, sourceFile, createPersonTask } = await createFileWithStrings();
    const older = await createPersonTask({
      kind: "proofread",
      createdAt: new Date(Date.now() - 60_000),
    });
    const newer = await createPersonTask({ kind: "proofread" });
    const lookup = (step: "translation" | "review", targetLocale = "fr-FR") =>
      openPersonTaskForString({
        organizationId: organization.id,
        projectId: project.id,
        repositorySourceFileId: sourceFile.id,
        targetLocale,
        step,
      });
    await expect(lookup("review")).resolves.toBe(newer.id);
    // A proofread task covers approvals, not translations; and only its own languages.
    await expect(lookup("translation")).resolves.toBeUndefined();
    await expect(lookup("review", "de-DE")).resolves.toBeUndefined();

    // A task that ended before the save covers nothing more; the older open one takes over.
    // (Ended a minute ago: a lookup "now" would otherwise tie with the update's own time.)
    await db
      .update(schema.jobs)
      .set({ status: "succeeded", updatedAt: new Date(Date.now() - 60_000) })
      .where(eq(schema.jobs.id, newer.id));
    await expect(lookup("review")).resolves.toBe(older.id);

    const translate = await createPersonTask({ kind: "translation" });
    await expect(lookup("translation")).resolves.toBe(translate.id);

    // A save made while the task was open still belongs to it once the task has ended.
    const ended = new Date();
    await db
      .update(schema.jobs)
      .set({ status: "succeeded", updatedAt: ended })
      .where(eq(schema.jobs.id, older.id));
    const before = new Date(ended.getTime() - 60_000);
    await expect(
      openPersonTaskForString({
        organizationId: organization.id,
        projectId: project.id,
        repositorySourceFileId: sourceFile.id,
        targetLocale: "fr-FR",
        step: "review",
        savedAt: before,
      }),
    ).resolves.toBe(older.id);
    await expect(lookup("review")).resolves.toBeUndefined();

    // A job an agent ran is not a task for people, whoever owns it.
    await db
      .update(schema.jobs)
      .set({ workflowRunId: "wrun_agent" })
      .where(eq(schema.jobs.id, translate.id));
    await expect(lookup("translation")).resolves.toBeUndefined();
  });

  it("judges a task's end by when it ended, not by a later change", async () => {
    const { organization, project, sourceFile, createPersonTask } = await createFileWithStrings();
    const task = await createPersonTask({
      kind: "proofread",
      createdAt: new Date(Date.now() - 10 * 60_000),
    });
    const endedAt = new Date(Date.now() - 5 * 60_000);
    await db
      .update(schema.jobs)
      .set({ status: "cancelled", completedAt: endedAt, updatedAt: new Date() })
      .where(eq(schema.jobs.id, task.id));
    const savedAt = (offsetMs: number) =>
      openPersonTaskForString({
        organizationId: organization.id,
        projectId: project.id,
        repositorySourceFileId: sourceFile.id,
        targetLocale: "fr-FR",
        step: "review",
        savedAt: new Date(endedAt.getTime() + offsetMs),
      });
    await expect(savedAt(-60_000)).resolves.toBe(task.id);
    await expect(savedAt(60_000)).resolves.toBeUndefined();
  });
});

describe("openPersonTaskForString with a task that comes after another", () => {
  it("gives a save to the task that was open when it was made", async () => {
    const { organization, project, sourceFile, createPersonTask } = await createFileWithStrings();
    const started = new Date(Date.now() - 10 * 60_000);
    const postEdit = await createPersonTask({ kind: "proofread", createdAt: started });
    const proofread = await createPersonTask({
      kind: "proofread",
      createdAt: new Date(started.getTime() + 1_000),
    });
    await db
      .update(schema.jobs)
      .set({ status: "queued", afterJobId: postEdit.id })
      .where(eq(schema.jobs.id, proofread.id));
    const savedAt = (when?: Date) =>
      openPersonTaskForString({
        organizationId: organization.id,
        projectId: project.id,
        repositorySourceFileId: sourceFile.id,
        targetLocale: "fr-FR",
        step: "review",
        savedAt: when,
      });

    // While the proofread task waits, the post-editor's saves are the post-edit task's.
    await expect(savedAt()).resolves.toBe(postEdit.id);

    // The post-edit task is marked done and the proofread task opens.
    const handover = new Date(Date.now() - 5 * 60_000);
    await db
      .update(schema.jobs)
      .set({ status: "succeeded", completedAt: handover })
      .where(eq(schema.jobs.id, postEdit.id));
    await db
      .update(schema.jobs)
      .set({ status: "waiting_for_review" })
      .where(eq(schema.jobs.id, proofread.id));

    await expect(savedAt()).resolves.toBe(proofread.id);
    // A save from before the handover that reaches Reports afterwards is still the post-editor's.
    await expect(savedAt(new Date(handover.getTime() - 60_000))).resolves.toBe(postEdit.id);
    await expect(savedAt(new Date(handover.getTime() + 60_000))).resolves.toBe(proofread.id);

    // Tasks are tried newest first by when each began to cover saves: a task made on its own
    // before the handover is older than the proofread task that opened at the handover.
    const between = await createPersonTask({
      kind: "proofread",
      createdAt: new Date(handover.getTime() - 2 * 60_000),
    });
    const tasks = await personTasksForString({
      organizationId: organization.id,
      projectId: project.id,
      repositorySourceFileId: sourceFile.id,
      targetLocale: "fr-FR",
      step: "review",
    });
    expect(tasks.map((task) => task.id)).toEqual([proofread.id, between.id, postEdit.id]);
    await expect(savedAt()).resolves.toBe(proofread.id);
  });
});

describe("personTaskForSave", () => {
  it("counts a person's edit inside a proofread task as its review work, unless a translate task covers it", async () => {
    const { organization, project, sourceFile, createPersonTask } = await createFileWithStrings();
    const lookup = (step: "translation" | "review", byPerson = true) =>
      personTaskForSave({
        organizationId: organization.id,
        projectId: project.id,
        repositorySourceFileId: sourceFile.id,
        targetLocale: "fr-FR",
        step,
        byPerson,
      });
    await expect(lookup("translation")).resolves.toBeUndefined();
    const proofread = await createPersonTask({ kind: "proofread" });
    await expect(lookup("translation")).resolves.toEqual({ jobId: proofread.id, step: "review" });
    await expect(lookup("review")).resolves.toEqual({ jobId: proofread.id, step: "review" });
    // An agent's or an import's edit stays translation work on the job that produced the text;
    // its approval is still the task's.
    await expect(lookup("translation", false)).resolves.toBeUndefined();
    await expect(lookup("review", false)).resolves.toEqual({ jobId: proofread.id, step: "review" });
    // A translate task for people takes the edits made while it is open.
    const translate = await createPersonTask({ kind: "translation" });
    await expect(lookup("translation")).resolves.toEqual({
      jobId: translate.id,
      step: "translation",
    });
  });
});

describe("personTaskAt", () => {
  it("counts a task created in the same millisecond as a save as covering it", () => {
    const at = new Date("2026-10-26T10:00:00.123Z");
    const tasks = [
      { id: "newer", createdAt: new Date(at.getTime() + 1), endedAt: null, ownerUserId: null },
      { id: "same", createdAt: at, endedAt: null, ownerUserId: null },
    ];
    expect(personTaskAt(tasks, at)).toBe("same");
    // A save made now belongs to the newest open task.
    expect(personTaskAt(tasks)).toBe("newer");
  });

  it("prefers a task held by the person who saved, of those that cover the save", () => {
    const at = new Date("2026-10-26T10:00:00.000Z");
    const before = new Date(at.getTime() - 60_000);
    const tasks = [
      { id: "proofread", createdAt: before, endedAt: null, ownerUserId: "proofreader" },
      { id: "post-edit", createdAt: before, endedAt: null, ownerUserId: "post-editor" },
      { id: "ended", createdAt: before, endedAt: before, ownerUserId: "someone" },
    ];
    expect(personTaskAt(tasks, at, "post-editor")).toBe("post-edit");
    expect(personTaskAt(tasks, at, "proofreader")).toBe("proofread");
    expect(personTaskAt(tasks, undefined, "post-editor")).toBe("post-edit");
    // Someone who holds none of the open ones works on the newest.
    expect(personTaskAt(tasks, at, "someone")).toBe("proofread");
    expect(personTaskAt(tasks, at)).toBe("proofread");
  });
});
