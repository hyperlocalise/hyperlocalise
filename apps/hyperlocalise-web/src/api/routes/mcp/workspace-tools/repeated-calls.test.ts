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

import { createAuthTestFixture } from "@/api/test-auth.fixture";
import { db, schema } from "@/lib/database/client";

import { createRepeatedCalls } from "./repeated-calls";
import type { BranchChange } from "./workspace-tool";

const fixture = createAuthTestFixture();
afterEach(() => fixture.cleanup());

const SITE = {
  name: "Autumn site",
  sourceLocale: "en-US",
  targetLocales: ["fr-FR", "de-DE"],
  description: "The shop",
};

/** Signs a person in, with creators that write the rows go-svc writes. */
async function signIn() {
  await fixture.authHeadersFor(fixture.createWorkosIdentityWithRole("admin"));
  const auth = globalThis.__testApiAuthContext;
  if (!auth) throw new Error("expected test auth context");
  const organizationId = auth.organization.localOrganizationId;
  const createdByUserId = auth.user.localUserId;

  async function insertProject(values: Partial<typeof schema.projects.$inferInsert> = {}) {
    const id = `project_${randomUUID()}`;
    await db.insert(schema.projects).values({
      ...SITE,
      id,
      organizationId,
      createdByUserId,
      identifier: `P${id.slice(-9).toUpperCase()}`,
      ...values,
    });
    return id;
  }

  async function insertVersion(projectId: string, sourcePath: string) {
    const storedFileId = `file_${randomUUID()}`;
    await db.insert(schema.storedFiles).values({
      id: storedFileId,
      organizationId,
      projectId,
      role: "source",
      sourceKind: "repository_file",
      storageProvider: "s3",
      storageKey: storedFileId,
      storageUrl: `s3://files/${storedFileId}`,
      filename: "en.json",
      contentType: "application/json",
      byteSize: 2,
      sha256: "0".repeat(64),
    });
    const [existing] = await db
      .select({ id: schema.repositorySourceFiles.id })
      .from(schema.repositorySourceFiles)
      .where(eq(schema.repositorySourceFiles.projectId, projectId));
    const [file] = existing
      ? [existing]
      : await db
          .insert(schema.repositorySourceFiles)
          .values({ organizationId, projectId, sourcePath })
          .returning({ id: schema.repositorySourceFiles.id });
    const [version] = await db
      .insert(schema.repositorySourceFileVersions)
      .values({
        repositorySourceFileId: file!.id,
        organizationId,
        projectId,
        sourcePath,
        storedFileId,
      })
      .returning({ id: schema.repositorySourceFileVersions.id });
    return version!.id;
  }

  async function insertJob(projectId: string, sourceFileVersionId: string, locales: string[]) {
    const id = `job_${randomUUID()}`;
    await db.insert(schema.jobs).values({
      id,
      organizationId,
      projectId,
      createdByUserId,
      kind: "translation",
      assigneeType: "agent",
      inputPayload: { sourceLocale: "en-US", targetLocales: locales, metadata: {} },
    });
    await db
      .insert(schema.translationJobDetails)
      .values({ jobId: id, type: "file", sourceFileVersionId });
    return id;
  }

  /** Writes the row go-svc writes for a branch change started with this key. */
  async function insertOperation(
    projectId: string,
    idempotencyKey: string,
    values: Partial<typeof schema.operations.$inferInsert> = {},
  ) {
    await db.insert(schema.operations).values({
      organizationId,
      projectId,
      createdByUserId,
      type: "branch",
      params: {},
      sendAfter: new Date(),
      idempotencyKey,
      ...values,
    });
  }

  async function insertBranch(projectId: string, name: string) {
    const [branch] = await db
      .insert(schema.projectBranches)
      .values({ organizationId, projectId, name })
      .returning({ id: schema.projectBranches.id });
    return branch!.id;
  }

  return {
    calls: createRepeatedCalls(auth),
    insertProject,
    insertVersion,
    insertJob,
    insertOperation,
    insertBranch,
    auth,
  };
}

describe("a repeated create_project call", () => {
  it("makes one project, also when both calls arrive together", async () => {
    const { calls, insertProject } = await signIn();
    const create = () => calls.createProject(SITE, () => insertProject());

    const answers = await Promise.all([create(), create()]);
    const made = answers.find((answer) => answer.created);
    expect(answers).toContainEqual({ repeatedId: made?.created });
    expect(
      await calls.createProject({ ...SITE, targetLocales: ["de-de", "fr-FR"] }, () =>
        insertProject(),
      ),
    ).toEqual({ repeatedId: made?.created });
  });

  it.each([
    ["another description", { description: "The blog" }],
    ["another language", { targetLocales: ["fr-FR"] }],
    ["another source language", { sourceLocale: "en-GB" }],
    ["another brief", { translationContext: "Be brief" }],
  ])("makes a second project with %s", async (_, change) => {
    const { calls, insertProject } = await signIn();
    await insertProject();
    expect(await calls.createProject({ ...SITE, ...change }, async () => "new")).toEqual({
      created: "new",
    });
  });

  it.each([
    ["archived", () => ({ isActive: false })],
    ["made eleven minutes ago", () => ({ createdAt: new Date(Date.now() - 11 * 60_000) })],
    ["made by someone else", () => ({ createdByUserId: null })],
  ])("does not answer with a project that is %s", async (_, values) => {
    const { calls, insertProject } = await signIn();
    await insertProject(values());
    expect(await calls.createProject(SITE, async () => "new")).toEqual({ created: "new" });
  });

  it("compares what the template fills in", async () => {
    const { calls, insertProject, auth } = await signIn();
    const template = async (targetLocales: string[]) => {
      const [row] = await db
        .insert(schema.projectTemplates)
        .values({
          organizationId: auth.organization.localOrganizationId,
          name: randomUUID(),
          projectDescription: SITE.description,
          sourceLocale: SITE.sourceLocale,
          targetLocales,
        })
        .returning({ id: schema.projectTemplates.id });
      return { name: SITE.name, templateId: row!.id };
    };
    const id = await insertProject();
    expect(
      await calls.createProject(await template(SITE.targetLocales), async () => "new"),
    ).toEqual({ repeatedId: id });
    expect(await calls.createProject(await template(["es-ES"]), async () => "new")).toEqual({
      created: "new",
    });
  });
});

describe("a repeated translate_file call", () => {
  const sourcePath = "locales/en.json";

  it("queues one job, also when both calls arrive together", async () => {
    const { calls, insertProject, insertVersion, insertJob } = await signIn();
    const projectId = await insertProject();
    const version = await insertVersion(projectId, sourcePath);
    const input = { projectId, sourcePath, locales: ["fr-FR", "de-DE"] };
    const translate = () =>
      calls.translateFile(input, () => insertJob(projectId, version, input.locales));

    const answers = await Promise.all([translate(), translate()]);
    const made = answers.find((answer) => answer.created);
    expect(answers).toContainEqual({ repeatedId: made?.created });
  });

  it("queues a new job for other languages, empty strings or a finished job", async () => {
    const { calls, insertProject, insertVersion, insertJob } = await signIn();
    const projectId = await insertProject();
    const jobId = await insertJob(projectId, await insertVersion(projectId, sourcePath), ["fr-FR"]);
    const input = { projectId, sourcePath, locales: ["fr-FR"] };
    const translate = (change = {}) =>
      calls.translateFile({ ...input, ...change }, async () => "new");

    expect(await translate()).toEqual({ repeatedId: jobId });
    expect(await translate({ locales: ["de-DE"] })).toEqual({ created: "new" });
    expect(await translate({ forceEmpty: true })).toEqual({ created: "new" });
    expect(await translate({ sourcePath: "locales/other.json" })).toEqual({ created: "new" });

    await db.update(schema.jobs).set({ status: "failed" }).where(eq(schema.jobs.id, jobId));
    expect(await translate()).toEqual({ created: "new" });
  });

  it("queues a new job once a newer version of the file is there", async () => {
    const { calls, insertProject, insertVersion, insertJob } = await signIn();
    const projectId = await insertProject();
    await insertJob(projectId, await insertVersion(projectId, sourcePath), ["fr-FR"]);
    await insertVersion(projectId, sourcePath);
    expect(
      await calls.translateFile({ projectId, sourcePath, locales: ["fr-FR"] }, async () => "new"),
    ).toEqual({ created: "new" });
  });
});

describe("a repeated branch change", () => {
  const ended = (
    status: "succeeded" | "failed",
    branchId: string = randomUUID(),
    minutesAgo = 1,
  ) => ({
    status,
    completedAt: new Date(Date.now() - minutesAgo * 60_000),
    ...(status === "succeeded" ? { result: { branch: { id: branchId, name: "x" } } } : {}),
  });
  const changes = (projectId: string) => {
    const strategy = { strategy: "use_base" };
    return {
      create: { type: "branch.create", projectId, body: { name: "release" } },
      sync: { type: "branch.sync", projectId, name: "release", body: strategy },
      merge: { type: "branch.merge", projectId, name: "release", body: strategy },
    } satisfies Record<string, BranchChange>;
  };

  it.each(["create", "sync", "merge"] as const)("follows a %s that is running", async (kind) => {
    const { calls, insertProject, insertOperation } = await signIn();
    const projectId = await insertProject();
    const change = changes(projectId)[kind];

    const [first, second] = await Promise.all([
      calls.branchChange(change),
      calls.branchChange(change),
    ]);
    expect(first.idempotencyKey).toBe(second.idempotencyKey);
    const createdAt = new Date(Date.now() - 120_000);
    await insertOperation(projectId, first.idempotencyKey, { status: "running", createdAt });
    expect(await calls.branchChange(change)).toEqual({
      idempotencyKey: first.idempotencyKey,
      startedAt: createdAt,
    });
  });

  it("starts new work for other input and after a failure", async () => {
    const { calls, insertProject, insertOperation } = await signIn();
    const projectId = await insertProject();
    const { merge } = changes(projectId);
    const { idempotencyKey } = await calls.branchChange(merge);
    await insertOperation(projectId, idempotencyKey);
    const other = await calls.branchChange({ ...merge, body: { strategy: "use_branch" } });
    expect(other.idempotencyKey).not.toBe(idempotencyKey);

    await db
      .update(schema.operations)
      .set(ended("failed"))
      .where(eq(schema.operations.idempotencyKey, idempotencyKey));
    const again = await calls.branchChange(merge);
    expect(again.idempotencyKey).not.toBe(idempotencyKey);
    // The second try is followed like the first.
    await insertOperation(projectId, again.idempotencyKey);
    expect((await calls.branchChange(merge)).idempotencyKey).toBe(again.idempotencyKey);
  });

  it("returns a create that just ended while its branch is there", async () => {
    const { calls, insertProject, insertOperation, insertBranch } = await signIn();
    const projectId = await insertProject();
    const { create } = changes(projectId);
    const { idempotencyKey } = await calls.branchChange(create);
    const branchId = await insertBranch(projectId, "release");
    await insertOperation(projectId, idempotencyKey, ended("succeeded", branchId));
    expect((await calls.branchChange(create)).idempotencyKey).toBe(idempotencyKey);

    await db.delete(schema.projectBranches).where(eq(schema.projectBranches.id, branchId));
    expect((await calls.branchChange(create)).idempotencyKey).not.toBe(idempotencyKey);
  });

  it("returns a merge that just ended until the name is used again", async () => {
    const { calls, insertProject, insertOperation, insertBranch } = await signIn();
    const projectId = await insertProject();
    const { merge } = changes(projectId);
    const { idempotencyKey } = await calls.branchChange(merge);
    await insertOperation(projectId, idempotencyKey, ended("succeeded"));
    expect((await calls.branchChange(merge)).idempotencyKey).toBe(idempotencyKey);

    const slashed = { ...merge, name: "/release" };
    const { idempotencyKey: slashedKey } = await calls.branchChange(slashed);
    await insertOperation(projectId, slashedKey, ended("succeeded"));
    await insertBranch(projectId, "release");
    expect((await calls.branchChange(merge)).idempotencyKey).not.toBe(idempotencyKey);
    expect((await calls.branchChange(slashed)).idempotencyKey).not.toBe(slashedKey);
  });

  it("does not return a merge that ended eleven minutes ago, or any ended sync", async () => {
    const { calls, insertProject, insertOperation } = await signIn();
    const projectId = await insertProject();
    const { merge, sync } = changes(projectId);
    const merged = await calls.branchChange(merge);
    await insertOperation(projectId, merged.idempotencyKey, ended("succeeded", undefined, 11));
    expect((await calls.branchChange(merge)).idempotencyKey).not.toBe(merged.idempotencyKey);

    const synced = await calls.branchChange(sync);
    await insertOperation(projectId, synced.idempotencyKey, ended("succeeded"));
    expect((await calls.branchChange(sync)).idempotencyKey).not.toBe(synced.idempotencyKey);
  });
});
