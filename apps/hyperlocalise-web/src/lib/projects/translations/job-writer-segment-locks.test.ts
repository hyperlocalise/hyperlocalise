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

import { and, eq } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";

vi.mock("@/lib/activity-log/file-segment-events", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/activity-log/file-segment-events")>()),
  enqueueFileJobAgentTranslationActivities: vi.fn(async () => []),
}));

import { createProjectTestFixture } from "@/api/routes/project/project.fixture";
import { db, schema } from "@/lib/database/client";
import { executeNativeReviewJob } from "@/lib/translation/review-job-queued-function";

import {
  persistFileJobTranslations,
  persistStringJobTranslations,
} from "./project-translation-service";

const projectFixture = createProjectTestFixture();

beforeAll(async () => {
  await db.$client.query("select 1");
});

afterEach(async () => {
  await projectFixture.cleanup();
});

async function seedLockedFile() {
  const { organization, project, user } = await projectFixture.createStoredProjectFixture();
  const [file] = await db
    .insert(schema.repositorySourceFiles)
    .values({
      organizationId: organization.id,
      projectId: project.id,
      sourcePath: "locales/en.json",
      branchName: "main",
    })
    .returning({ id: schema.repositorySourceFiles.id });
  const keys = await db
    .insert(schema.projectTranslationKeys)
    .values(
      ["locked", "open"].map((key) => ({
        organizationId: organization.id,
        projectId: project.id,
        repositorySourceFileId: file!.id,
        key,
        sourceText: `${key} source`,
        normalizedSourceText: `${key} source`,
      })),
    )
    .returning({ id: schema.projectTranslationKeys.id, key: schema.projectTranslationKeys.key });
  const lockedKeyId = keys.find((key) => key.key === "locked")!.id;
  const openKeyId = keys.find((key) => key.key === "open")!.id;
  await db.insert(schema.projectTranslations).values(
    keys.map((key) => ({
      organizationId: organization.id,
      projectId: project.id,
      translationKeyId: key.id,
      targetLocale: "fr-FR",
      text: `${key.key} existing`,
      status: "needs_review" as const,
    })),
  );
  await db.insert(schema.projectContentEditorSegmentLocks).values({
    organizationId: organization.id,
    projectId: project.id,
    targetLocale: "fr-FR",
    externalStringId: lockedKeyId,
    lockedByUserId: user.id,
  });
  const jobId = `job_${randomUUID()}`;
  await db.insert(schema.jobs).values({
    id: jobId,
    organizationId: organization.id,
    projectId: project.id,
    kind: "translation",
    status: "running",
    inputPayload: {},
  });
  return { organization, project, jobId, lockedKeyId, openKeyId };
}

async function translationFor(translationKeyId: string) {
  const [row] = await db
    .select({ text: schema.projectTranslations.text, status: schema.projectTranslations.status })
    .from(schema.projectTranslations)
    .where(
      and(
        eq(schema.projectTranslations.translationKeyId, translationKeyId),
        eq(schema.projectTranslations.targetLocale, "fr-FR"),
      ),
    );
  return row;
}

describe("job writers and segment locks", () => {
  it("leaves a locked segment out of a string job", async () => {
    const seeded = await seedLockedFile();

    await persistStringJobTranslations({
      organizationId: seeded.organization.id,
      projectId: seeded.project.id,
      jobId: seeded.jobId,
      sourceLocale: "en-US",
      translationKeyId: seeded.lockedKeyId,
      translations: [{ locale: "fr-FR", text: "machine" }],
    });
    await persistStringJobTranslations({
      organizationId: seeded.organization.id,
      projectId: seeded.project.id,
      jobId: seeded.jobId,
      sourceLocale: "en-US",
      translationKeyId: seeded.openKeyId,
      translations: [{ locale: "fr-FR", text: "machine" }],
    });

    expect(await translationFor(seeded.lockedKeyId)).toMatchObject({ text: "locked existing" });
    expect(await translationFor(seeded.openKeyId)).toMatchObject({ text: "machine" });
  });

  it("leaves a locked segment out of a file job and does not lock it again", async () => {
    const seeded = await seedLockedFile();

    const result = await persistFileJobTranslations({
      organizationId: seeded.organization.id,
      projectId: seeded.project.id,
      jobId: seeded.jobId,
      sourcePath: "locales/en.json",
      sourceLocale: "en-US",
      targetLocale: "fr-FR",
      sourceEntries: { locked: "locked source", open: "open source" },
      targetEntries: { locked: "machine", open: "machine" },
      approvedKeys: ["locked", "open"],
      lockKeys: ["locked", "open"],
    });

    expect(result).toEqual({ matchedKeyCount: 2, unsavedKeys: ["locked"] });

    expect(await translationFor(seeded.lockedKeyId)).toMatchObject({
      text: "locked existing",
      status: "needs_review",
    });
    expect(await translationFor(seeded.openKeyId)).toMatchObject({
      text: "machine",
      status: "approved",
    });
    const locks = await db
      .select({
        externalStringId: schema.projectContentEditorSegmentLocks.externalStringId,
        lockedByUserId: schema.projectContentEditorSegmentLocks.lockedByUserId,
      })
      .from(schema.projectContentEditorSegmentLocks)
      .where(eq(schema.projectContentEditorSegmentLocks.projectId, seeded.project.id));
    expect(locks).toHaveLength(2);
    expect(
      locks.find((lock) => lock.externalStringId === seeded.lockedKeyId)?.lockedByUserId,
    ).not.toBeNull();
  });

  it("translates a string again after an undo of the same job, but not a person's edit", async () => {
    const seeded = await seedLockedFile();
    const scope = { organizationId: seeded.organization.id, projectId: seeded.project.id };
    await db
      .update(schema.jobs)
      .set({ createdAt: new Date(Date.now() - 60 * 60_000) })
      .where(eq(schema.jobs.id, seeded.jobId));
    const [translation] = await db
      .select({ id: schema.projectTranslations.id })
      .from(schema.projectTranslations)
      .where(eq(schema.projectTranslations.translationKeyId, seeded.openKeyId));
    const jobOperationId = `job:${seeded.jobId}`;
    // Oldest first, a minute apart.
    const setHistory = async (history: { operationId: string | null; minutesAgo: number }[]) => {
      await db
        .delete(schema.projectTranslationRevisions)
        .where(eq(schema.projectTranslationRevisions.translationId, translation!.id));
      await db.insert(schema.projectTranslationRevisions).values(
        history.map(({ operationId, minutesAgo }) => ({
          ...scope,
          translationId: translation!.id,
          translationKeyId: seeded.openKeyId,
          targetLocale: "fr-FR",
          text: "open existing",
          status: "needs_review" as const,
          provenance: "manual" as const,
          actorKind: "user",
          operationId,
          createdAt: new Date(Date.now() - minutesAgo * 60_000),
        })),
      );
    };
    const run = (text: string) =>
      persistFileJobTranslations({
        ...scope,
        jobId: seeded.jobId,
        sourcePath: "locales/en.json",
        sourceLocale: "en-US",
        targetLocale: "fr-FR",
        sourceEntries: { open: "open source" },
        targetEntries: { open: text },
      });
    const runs = [
      { operationId: jobOperationId, minutesAgo: 30 },
      { operationId: "undo:1", minutesAgo: 20 },
      { operationId: jobOperationId, minutesAgo: 10 },
      { operationId: "undo:2", minutesAgo: 5 },
    ];

    // Someone edited it between two runs of the job, and the undo brought that edit back.
    await setHistory([runs[0]!, { operationId: null, minutesAgo: 25 }, runs[2]!, runs[3]!]);
    await run("machine");
    expect(await translationFor(seeded.openKeyId)).toMatchObject({ text: "open existing" });

    // Someone edited it after the undo.
    await setHistory([runs[0]!, runs[1]!, { operationId: null, minutesAgo: 1 }]);
    await run("machine");
    expect(await translationFor(seeded.openKeyId)).toMatchObject({ text: "open existing" });

    // Undone twice, back to a version from before the job.
    await setHistory([{ operationId: null, minutesAgo: 120 }, ...runs]);
    await run("machine");
    expect(await translationFor(seeded.openKeyId)).toMatchObject({ text: "machine" });
  });

  it("gives a string that an undo left empty a translation from a string job", async () => {
    const seeded = await seedLockedFile();
    await db
      .update(schema.jobs)
      .set({ createdAt: new Date(Date.now() - 60 * 60_000) })
      .where(eq(schema.jobs.id, seeded.jobId));
    const [translation] = await db
      .update(schema.projectTranslations)
      .set({ text: "", status: "draft" })
      .where(eq(schema.projectTranslations.translationKeyId, seeded.openKeyId))
      .returning({ id: schema.projectTranslations.id });
    await db.insert(schema.projectTranslationRevisions).values(
      [`job:${seeded.jobId}`, "undo:1"].map((operationId, index) => ({
        organizationId: seeded.organization.id,
        projectId: seeded.project.id,
        translationId: translation!.id,
        translationKeyId: seeded.openKeyId,
        targetLocale: "fr-FR",
        text: index === 0 ? "machine" : "",
        status: "draft" as const,
        provenance: "manual" as const,
        actorKind: "user",
        operationId,
        createdAt: new Date(Date.now() - (10 - index) * 60_000),
      })),
    );

    await persistStringJobTranslations({
      organizationId: seeded.organization.id,
      projectId: seeded.project.id,
      jobId: seeded.jobId,
      sourceLocale: "en-US",
      translationKeyId: seeded.openKeyId,
      translations: [{ locale: "fr-FR", text: "machine again" }],
    });

    expect(await translationFor(seeded.openKeyId)).toMatchObject({ text: "machine again" });
  });

  it("names the strings the project did not take from a file job", async () => {
    const seeded = await seedLockedFile();
    const persist = (targetEntries: Record<string, string>) =>
      persistFileJobTranslations({
        organizationId: seeded.organization.id,
        projectId: seeded.project.id,
        jobId: seeded.jobId,
        sourcePath: "locales/en.json",
        sourceLocale: "en-US",
        targetLocale: "fr-FR",
        sourceEntries: { locked: "locked source", open: "open source", gone: "gone source" },
        targetEntries,
      });

    expect(await persist({ locked: "machine", open: "machine", gone: "machine" })).toEqual({
      matchedKeyCount: 2,
      unsavedKeys: ["locked", "gone"],
    });
    // The step runs again after a crash: the string is still the job's.
    expect((await persist({ open: "machine" }))?.unsavedKeys).toEqual([]);

    // Someone approves and locks the job's text: it is still the job's.
    const open = and(
      eq(schema.projectTranslations.translationKeyId, seeded.openKeyId),
      eq(schema.projectTranslations.targetLocale, "fr-FR"),
    );
    await db.update(schema.projectTranslations).set({ status: "approved" }).where(open);
    await db.insert(schema.projectContentEditorSegmentLocks).values({
      organizationId: seeded.organization.id,
      projectId: seeded.project.id,
      targetLocale: "fr-FR",
      externalStringId: seeded.openKeyId,
    });
    expect((await persist({ open: "machine" }))?.unsavedKeys).toEqual([]);

    // Someone writes their own text: it is theirs, even with the same words.
    await db
      .update(schema.projectTranslations)
      .set({ provenance: "manual", sourceJobId: null })
      .where(open);
    expect((await persist({ open: "machine" }))?.unsavedKeys).toEqual(["open"]);
  });

  it("leaves a translation alone when a later file job brings the same text", async () => {
    const seeded = await seedLockedFile();
    const laterJobId = `job_${randomUUID()}`;
    await db.insert(schema.jobs).values({
      id: laterJobId,
      organizationId: seeded.organization.id,
      projectId: seeded.project.id,
      kind: "translation",
      status: "running",
      inputPayload: {},
    });
    const save = async (jobId: string, text: string) => {
      const result = await persistFileJobTranslations({
        organizationId: seeded.organization.id,
        projectId: seeded.project.id,
        jobId,
        sourcePath: "locales/en.json",
        sourceLocale: "en-US",
        targetLocale: "fr-FR",
        sourceEntries: { open: "open source" },
        targetEntries: { open: text },
      });
      // Reports count the string for each job, whether or not it was written.
      expect(result).toEqual({ matchedKeyCount: 1, unsavedKeys: [] });
      const [row] = await db
        .select()
        .from(schema.projectTranslations)
        .where(eq(schema.projectTranslations.translationKeyId, seeded.openKeyId));
      return row!;
    };

    const first = await save(seeded.jobId, "machine");
    // The later job must start after the first one saved.
    await db
      .update(schema.jobs)
      .set({ createdAt: new Date(Date.now() + 60_000) })
      .where(eq(schema.jobs.id, laterJobId));
    expect(await save(laterJobId, "machine")).toEqual(first);
    expect(await save(laterJobId, "machine 2")).toMatchObject({
      text: "machine 2",
      sourceJobId: laterJobId,
      version: first.version + 1,
    });
  });

  it("leaves a locked segment out of a review job", async () => {
    const seeded = await seedLockedFile();

    const result = await executeNativeReviewJob({
      jobId: seeded.jobId,
      projectId: seeded.project.id,
      criteria: "terminology",
      targetLocale: "fr-FR",
      config: {},
    });

    expect(result).toMatchObject({ ok: true, outcome: { reviewedCount: 1 } });
    expect(await translationFor(seeded.lockedKeyId)).toMatchObject({ status: "needs_review" });
    expect(await translationFor(seeded.openKeyId)).toMatchObject({ status: "approved" });
  });
});
