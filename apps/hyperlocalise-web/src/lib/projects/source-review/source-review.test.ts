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
import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";

import { createAuthTestFixture } from "@/api/test-auth.fixture";
import { syncWorkosIdentity } from "@/api/auth/workos-sync";
import { db, schema } from "@/lib/database/client";
import {
  createFileTranslationJob,
  enqueueFileTranslationJob,
} from "@/lib/projects/jobs/enqueue-file-translation-job";
import {
  insertSourceVersion,
  seedSourceBatchProject,
} from "@/lib/visual-workflows/dispatch/source-batch.fixture";

import { isFileAwaitingSourceReview, listKeysAwaitingSourceReview } from "./source-review";

vi.mock("@/lib/billing/ai-features", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ensureTranslationAiFeaturesAllowed: async () => ({ ok: true, value: undefined }),
}));

const fixture = createAuthTestFixture();

beforeAll(async () => {
  await db.$client.query("select 1");
});

afterEach(async () => {
  await fixture.cleanup();
});

async function seedFile() {
  const { user, organization } = await syncWorkosIdentity(
    db,
    fixture.createWorkosIdentityWithRole("admin"),
  );
  const organizationId = organization.id;
  const projectId = await seedSourceBatchProject({ organizationId, userId: user.id });
  await db
    .update(schema.projects)
    .set({ sourceReviewRequired: true, sourceLocale: "en", targetLocales: ["fr"] })
    .where(eq(schema.projects.id, projectId));
  const version = await insertSourceVersion({ organizationId, projectId, path: "locales/en.json" });
  return {
    organizationId,
    projectId,
    storedFileId: version.storedFileId,
    addKey: async (
      sourceText: string,
      values: Partial<typeof schema.projectTranslationKeys.$inferInsert> = {},
    ) => {
      const [key] = await db
        .insert(schema.projectTranslationKeys)
        .values({
          organizationId,
          projectId,
          repositorySourceFileId: version.repositorySourceFileId,
          key: `key-${randomUUID()}`,
          sourceText,
          normalizedSourceText: sourceText.toLowerCase(),
          ...values,
        })
        .returning({ id: schema.projectTranslationKeys.id });
      return key!.id;
    },
  };
}

describe("source review", () => {
  it("leaves images and videos out, but not text that names one", async () => {
    const file = await seedFile();
    const text = await file.addKey("See https://example.com/a.png");
    const translationKeyIds = [
      text,
      await file.addKey("https://example.com/a.PNG?width=2"),
      await file.addKey("http://example.com/clip.mp4#t=1"),
      await file.addKey("/media/hero", { metadata: { contentKind: "image_url" } }),
    ];
    const waiting = await listKeysAwaitingSourceReview({
      projectId: file.projectId,
      translationKeyIds,
    });
    expect([...waiting]).toEqual([text]);
  });

  it("starts no AI job on a file with nothing approved, and makes none", async () => {
    const file = await seedFile();
    await file.addKey("Save");
    await file.addKey("Old", { isHidden: true });
    const target = { projectId: file.projectId, storedFileId: file.storedFileId };
    expect(await isFileAwaitingSourceReview(target)).toBe(true);
    expect(await isFileAwaitingSourceReview({ ...target, branchName: "feature" })).toBe(false);

    const input = {
      organizationId: file.organizationId,
      projectId: file.projectId,
      sourceFileId: file.storedFileId,
      sourceLocale: "en",
      targetLocales: ["fr"],
    };
    const jobQueue = { enqueue: vi.fn(async () => ({ ids: ["run"] })) };
    expect(await enqueueFileTranslationJob({ ...input, jobQueue })).toMatchObject({
      ok: false,
      code: "source_review_pending",
    });
    const jobs = await db
      .select({ id: schema.jobs.id })
      .from(schema.jobs)
      .where(eq(schema.jobs.projectId, file.projectId));
    expect(jobs).toEqual([]);

    // A job someone starts later can be made before the approval.
    expect(await createFileTranslationJob(input)).toMatchObject({ ok: true });

    // One approved string is something to translate.
    await file.addKey("Cancel", { sourceApprovedAt: new Date() });
    expect(await isFileAwaitingSourceReview(target)).toBe(false);
    expect(await enqueueFileTranslationJob({ ...input, jobQueue })).toMatchObject({ ok: true });
  });
});
