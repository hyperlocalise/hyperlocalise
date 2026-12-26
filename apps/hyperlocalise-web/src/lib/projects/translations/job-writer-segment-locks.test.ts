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
