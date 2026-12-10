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

import { and, eq, inArray } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";

import { insertStoredSourceFile } from "@/api/routes/public-jobs/public-jobs.fixture";
import { createAuthTestFixture } from "@/api/test-auth.fixture";
import { db, schema } from "@/lib/database/client";
import { uniqueTestProjectIdentifier } from "@/lib/projects/issue-identifier/test-project-identifier";
import { ensureDefaultWorkspaceTeam } from "@/lib/teams/default-workspace-team";

vi.mock("@/lib/billing/ai-features", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/billing/ai-features")>()),
  ensureAiFeaturesAllowed: async () => ({ ok: true, value: undefined }),
}));

import { runIrisProjectAction } from "./iris-project-actions";

const fixture = createAuthTestFixture();
const deps = {
  jobQueue: { enqueue: vi.fn(async () => ({ ids: [] })) },
  qaQueue: { enqueue: async () => ({ ids: [] }) },
  importQueue: { enqueue: async () => ({ ids: [] }) },
};

/** A native project with `en.json`: keys done (approved), draft, empty and missing in fr-FR. */
async function seedProjectWithStrings() {
  const created = await fixture.createLocalWorkosIdentity();
  const team = await ensureDefaultWorkspaceTeam(created.organization.id);
  const [project] = await db
    .insert(schema.projects)
    .values({
      id: `project_${randomUUID()}`,
      identifier: uniqueTestProjectIdentifier(),
      organizationId: created.organization.id,
      teamId: team.id,
      createdByUserId: created.user.id,
      name: "Iris create job",
      description: "",
      translationContext: "",
      source: "native",
      sourceLocale: "en-US",
      targetLocales: ["fr-FR"],
    })
    .returning();
  const organizationId = created.organization.id;
  const projectId = project!.id;
  const storedFile = await insertStoredSourceFile({
    organizationId,
    projectId,
    filename: "en.json",
    contentType: "application/json",
    sourceKind: "repository_file",
    metadata: { sourcePath: "en.json" },
  });
  const [sourceFile] = await db
    .insert(schema.repositorySourceFiles)
    .values({ organizationId, projectId, sourcePath: "en.json" })
    .returning({ id: schema.repositorySourceFiles.id });
  await db.insert(schema.repositorySourceFileVersions).values({
    organizationId,
    projectId,
    repositorySourceFileId: sourceFile!.id,
    sourcePath: "en.json",
    storedFileId: storedFile.id,
  });
  const [done, draft, empty, missing] = await db
    .insert(schema.projectTranslationKeys)
    .values(
      ["done", "draft", "empty", "missing"].map((key) => ({
        organizationId,
        projectId,
        repositorySourceFileId: sourceFile!.id,
        key,
        sourceText: key,
        normalizedSourceText: key,
      })),
    )
    .returning({ id: schema.projectTranslationKeys.id });
  await db.insert(schema.projectTranslations).values(
    [
      { translationKeyId: done!.id, text: "fait", status: "approved" as const },
      { translationKeyId: draft!.id, text: "brouillon", status: "draft" as const },
      { translationKeyId: empty!.id, text: "  ", status: "draft" as const },
    ].map((row) => ({ ...row, organizationId, projectId, targetLocale: "fr-FR" })),
  );
  return {
    ...created,
    project: project!,
    keys: { done: done!.id, draft: draft!.id, empty: empty!.id, missing: missing!.id },
  };
}

type Seeded = Awaited<ReturnType<typeof seedProjectWithStrings>>;

function createJob(seeded: Seeded, payload: Record<string, unknown>) {
  return runIrisProjectAction(
    "create_job",
    {
      organizationId: seeded.organization.id,
      userId: seeded.user.id,
      projectId: seeded.project.id,
      title: "Spring launch",
      fileIds: ["en.json"],
      targetLocales: ["fr-FR"],
      ...payload,
    },
    deps,
  );
}

function createdIds(result: { body: Record<string, unknown> }) {
  const jobs = (result.body.result as { jobs: { id: string }[] }).jobs;
  return jobs.map((job) => job.id);
}

async function jobRows(ids: string[]) {
  const rows = await db
    .select({
      id: schema.jobs.id,
      kind: schema.jobs.kind,
      status: schema.jobs.status,
      ownerUserId: schema.jobs.ownerUserId,
      afterJobId: schema.jobs.afterJobId,
      dueAt: schema.jobs.dueAt,
      inputPayload: schema.jobs.inputPayload,
    })
    .from(schema.jobs)
    .where(inArray(schema.jobs.id, ids));
  return ids.map((id) => rows.find((row) => row.id === id)!);
}

async function linkedKeys(jobId: string) {
  const rows = await db
    .select({ id: schema.translationJobKeys.translationKeyId })
    .from(schema.translationJobKeys)
    .where(eq(schema.translationJobKeys.jobId, jobId));
  return rows.map((row) => row.id).toSorted();
}

describe("runIrisProjectAction create_job", () => {
  beforeAll(async () => {
    await db.$client.query("select 1");
  });

  afterEach(async () => {
    deps.jobQueue.enqueue.mockClear();
    await fixture.cleanup();
  });

  it("makes one key job of the strings still untranslated, with the due date", async () => {
    const seeded = await seedProjectWithStrings();
    const dueAt = "2026-12-24T12:59:59.000Z";

    const result = await createJob(seeded, { kind: "proofread", scope: "untranslated", dueAt });

    expect(result.status).toBe(201);
    const [job] = await jobRows(createdIds(result));
    expect(job).toMatchObject({ kind: "proofread", status: "waiting_for_review" });
    expect(job!.dueAt?.toISOString()).toBe(dueAt);
    expect(await linkedKeys(job!.id)).toEqual([seeded.keys.empty, seeded.keys.missing].toSorted());
  });

  it("adds a proofread step after a key translation job of the unapproved strings", async () => {
    const seeded = await seedProjectWithStrings();

    const result = await createJob(seeded, {
      kind: "translation",
      scope: "unapproved",
      reviewStep: true,
      reviewerUserId: seeded.user.id,
    });

    expect(result.status).toBe(201);
    const [translation, review] = await jobRows(createdIds(result));
    const unapproved = [seeded.keys.draft, seeded.keys.empty, seeded.keys.missing].toSorted();
    expect(translation).toMatchObject({ kind: "translation", status: "queued" });
    expect(translation!.inputPayload).toMatchObject({ overwriteUnapproved: true });
    expect(await linkedKeys(translation!.id)).toEqual(unapproved);
    expect(deps.jobQueue.enqueue).toHaveBeenCalledWith(
      expect.objectContaining({ jobId: translation!.id, type: "keys" }),
    );
    expect(review).toMatchObject({
      kind: "proofread",
      status: "queued",
      afterJobId: translation!.id,
      ownerUserId: seeded.user.id,
    });
    expect(await linkedKeys(review!.id)).toEqual(unapproved);
  });

  it("adds a waiting proofread task after each file translation job", async () => {
    const seeded = await seedProjectWithStrings();
    const dueAt = "2026-12-24T12:59:59.000Z";

    const result = await createJob(seeded, { kind: "translation", reviewStep: true, dueAt });

    expect(result.status).toBe(201);
    const [translation, review] = await jobRows(createdIds(result));
    expect(translation).toMatchObject({ kind: "translation" });
    expect(translation!.dueAt?.toISOString()).toBe(dueAt);
    expect(review).toMatchObject({
      kind: "proofread",
      status: "queued",
      afterJobId: translation!.id,
    });
    expect(review!.dueAt?.toISOString()).toBe(dueAt);
  });

  it("keeps a pre-translation override on file and key translation jobs, not their review", async () => {
    const seeded = await seedProjectWithStrings();
    const pretranslation = { memoryThreshold: 85, aiFill: false, confirmExactMatches: true };

    const file = await createJob(seeded, { kind: "translation", pretranslation });
    expect(file.status).toBe(201);
    const [fileJob] = await jobRows(createdIds(file));
    expect(fileJob!.inputPayload).toMatchObject({ pretranslation });

    const keys = await createJob(seeded, {
      kind: "translation",
      scope: "untranslated",
      reviewStep: true,
      pretranslation,
    });
    expect(keys.status).toBe(201);
    const [keyJob, review] = await jobRows(createdIds(keys));
    expect(keyJob!.inputPayload).toMatchObject({ pretranslation });
    expect(review!.inputPayload).not.toHaveProperty("pretranslation");
  });

  it("refuses an invalid pre-translation override, or one on a proofread job", async () => {
    const seeded = await seedProjectWithStrings();

    for (const pretranslation of [{ memoryThreshold: 40 }, { autoApprove: true }, "high"]) {
      const result = await createJob(seeded, { kind: "translation", pretranslation });
      expect(result.status).toBe(400);
      expect(result.body.error).toBe("invalid_pretranslation");
    }
    const proofread = await createJob(seeded, {
      kind: "proofread",
      pretranslation: { aiFill: false },
    });
    expect(proofread.status).toBe(400);
    expect(deps.jobQueue.enqueue).not.toHaveBeenCalled();
  });

  it("lets only admins and localization managers confirm or lock exact matches", async () => {
    const seeded = await seedProjectWithStrings();
    const team = await ensureDefaultWorkspaceTeam(seeded.organization.id);
    await db
      .update(schema.organizationMemberships)
      .set({ role: "developer" })
      .where(
        and(
          eq(schema.organizationMemberships.organizationId, seeded.organization.id),
          eq(schema.organizationMemberships.userId, seeded.user.id),
        ),
      );
    await db
      .insert(schema.teamMemberships)
      .values({ teamId: team.id, userId: seeded.user.id, role: "member" })
      .onConflictDoNothing();

    for (const pretranslation of [{ confirmExactMatches: true }, { lockExactMatches: true }]) {
      const result = await createJob(seeded, { kind: "translation", pretranslation });
      expect(result.status).toBe(403);
      expect(result.body.error).toBe("pretranslation_approval_forbidden");
    }
    expect(deps.jobQueue.enqueue).not.toHaveBeenCalled();

    const allowed = await createJob(seeded, {
      kind: "translation",
      pretranslation: { memoryThreshold: 90, confirmExactMatches: false },
    });
    expect(allowed.status).toBe(201);
  });

  it("refuses an unknown scope or due date", async () => {
    const seeded = await seedProjectWithStrings();

    expect((await createJob(seeded, { scope: "everything" })).status).toBe(400);
    expect((await createJob(seeded, { dueAt: "soon" })).status).toBe(400);
  });
});
