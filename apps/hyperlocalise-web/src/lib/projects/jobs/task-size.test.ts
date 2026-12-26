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

import { eq } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vite-plus/test";

import { createProjectTestFixture } from "@/api/routes/project/project.fixture";
import { db, schema } from "@/lib/database/client";
import type { JobChangeEventRecord } from "@/lib/job-change-events/job-change-events-contract";

import { notifyForJobChangeEvent } from "./job-notifications";
import { countTaskWords } from "./task-size";

const fixture = createProjectTestFixture();

afterEach(async () => {
  await fixture.cleanup();
});

async function setup() {
  const { identity, organization, project, user } = await fixture.createStoredProjectFixture();
  const owner = await fixture.createLocalWorkosIdentity(
    fixture.createWorkosIdentityForOrganization(identity.organization, "translator"),
  );
  const scope = { organizationId: organization.id, projectId: project.id };
  const storedFileId = `file_${randomUUID()}`;
  await db.insert(schema.storedFiles).values({
    id: storedFileId,
    ...scope,
    role: "source",
    sourceKind: "chat_upload",
    storageProvider: "vercel_blob",
    storageKey: storedFileId,
    storageUrl: `https://files.example.com/${storedFileId}`,
    filename: "en.json",
    contentType: "application/json",
    byteSize: 1,
    sha256: "0".repeat(64),
  });
  const [file] = await db
    .insert(schema.repositorySourceFiles)
    .values({ ...scope, sourcePath: "locales/en.json" })
    .returning({ id: schema.repositorySourceFiles.id });
  await db.insert(schema.repositorySourceFileVersions).values({
    ...scope,
    repositorySourceFileId: file!.id,
    sourcePath: "locales/en.json",
    storedFileId,
  });
  const text = (sourceText: string) => ({
    ...scope,
    repositorySourceFileId: file!.id,
    key: randomUUID(),
    sourceText,
    normalizedSourceText: sourceText,
  });
  const keys = await db
    .insert(schema.projectTranslationKeys)
    .values([
      text("Add to cart"),
      // Counted already: the stored count wins over the text.
      { ...text("カートに入れる"), sourceWordCount: 4 },
      { ...text("Never shown to anyone"), isHidden: true },
    ])
    .returning({ id: schema.projectTranslationKeys.id });

  async function task(inputPayload: Record<string, unknown>, keyIds: string[] = []) {
    const id = `job_${randomUUID()}`;
    await db.insert(schema.jobs).values({
      id,
      ...scope,
      createdByUserId: user.id,
      ownerUserId: owner.user.id,
      assigneeType: "user",
      kind: "proofread",
      status: "waiting_for_review",
      dueAt: new Date("2026-12-28T17:00:00Z"),
      inputPayload,
    });
    if (keyIds.length > 0) {
      await db
        .insert(schema.translationJobKeys)
        .values(keyIds.map((translationKeyId) => ({ jobId: id, translationKeyId })));
    }
    return { id, organizationId: organization.id };
  }
  return { ...scope, storedFileId, keyIds: keys.map((key) => key.id), task };
}

describe("countTaskWords", () => {
  it("counts a file's visible strings once, whatever the number of languages", async () => {
    const t = await setup();
    const job = await t.task({
      sourceFileId: t.storedFileId,
      targetLocales: ["fr-FR", "de-DE"],
    });
    expect(await countTaskWords(job, db)).toBe(7);
  });

  it("counts only the strings a task was given", async () => {
    const t = await setup();
    const job = await t.task({ sourceFileId: t.storedFileId }, [t.keyIds[0]!]);
    expect(await countTaskWords(job, db)).toBe(3);
  });

  it("knows no size for a job without strings, or of another workspace", async () => {
    const t = await setup();
    expect(await countTaskWords(await t.task({}), db)).toBeNull();
    const job = await t.task({ sourceFileId: t.storedFileId });
    expect(await countTaskWords({ ...job, organizationId: randomUUID() }, db)).toBeNull();
  });

  it("is told to the person who is given the task, with its due date", async () => {
    const t = await setup();
    const job = await t.task({ sourceFileId: t.storedFileId });
    const event: JobChangeEventRecord = {
      id: randomUUID(),
      organizationId: t.organizationId,
      jobId: job.id,
      projectId: t.projectId,
      kind: "proofread",
      type: "job.created",
      fromStatus: null,
      toStatus: "waiting_for_review",
      assigneeType: "user",
      actorUserId: null,
      occurredAt: new Date(),
    };
    await notifyForJobChangeEvent(event);
    const [notice] = await db
      .select({ payload: schema.issueNotifications.payload })
      .from(schema.issueNotifications)
      .where(eq(schema.issueNotifications.jobId, job.id));
    expect(notice?.payload).toMatchObject({ wordCount: 7, dueAt: "2026-12-28T17:00:00.000Z" });
  });
});
