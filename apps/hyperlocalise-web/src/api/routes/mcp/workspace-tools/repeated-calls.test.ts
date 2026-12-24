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

  return { calls: createRepeatedCalls(auth), insertProject, insertVersion, insertJob, auth };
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
