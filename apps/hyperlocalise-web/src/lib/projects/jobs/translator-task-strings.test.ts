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

import { afterEach, beforeAll, describe, expect, it } from "vite-plus/test";

import { createProjectTestFixture } from "@/api/routes/project/project.fixture";
import { db, schema } from "@/lib/database/client";
import { insertJobs } from "@/lib/job-change-events/job-writes";

import { taskRuleAllowsStringWrite } from "./translator-task-strings";

const fixture = createProjectTestFixture();

beforeAll(async () => {
  await db.$client.query("select 1");
});

afterEach(async () => {
  await fixture.cleanup();
});

/** A project with two files of one string each, and a translator. */
async function setup() {
  const { identity, organization, project, user } = await fixture.createStoredProjectFixture();
  const translator = await fixture.createLocalWorkosIdentity(
    fixture.createWorkosIdentityForOrganization(identity.organization, "translator"),
  );
  const scope = { organizationId: organization.id, projectId: project.id };

  async function file(name: string) {
    const storedFileId = `file_${randomUUID()}`;
    const sourcePath = `locales/${name}.json`;
    await db.insert(schema.storedFiles).values({
      ...scope,
      id: storedFileId,
      role: "source",
      sourceKind: "repository_file",
      storageProvider: "vercel_blob",
      storageKey: storedFileId,
      storageUrl: `https://example.test/${storedFileId}`,
      filename: `${name}.json`,
      contentType: "application/json",
      byteSize: 2,
      sha256: "0".repeat(64),
      metadata: { sourcePath },
    });
    const [sourceFile] = await db
      .insert(schema.repositorySourceFiles)
      .values({ ...scope, sourcePath })
      .returning({ id: schema.repositorySourceFiles.id });
    const [version] = await db
      .insert(schema.repositorySourceFileVersions)
      .values({ ...scope, repositorySourceFileId: sourceFile!.id, sourcePath, storedFileId })
      .returning({ id: schema.repositorySourceFileVersions.id });
    const [key] = await db
      .insert(schema.projectTranslationKeys)
      .values({
        ...scope,
        repositorySourceFileId: sourceFile!.id,
        key: name,
        sourceText: name,
        normalizedSourceText: name,
      })
      .returning({ id: schema.projectTranslationKeys.id });
    return { storedFileId, versionId: version!.id, keyId: key!.id };
  }

  /** An open proofread task of the translator's in French, on a file or on chosen strings. */
  async function task(
    on: { storedFileId: string; versionId: string | null } | { keyIds: string[] },
    values: Partial<typeof schema.jobs.$inferInsert> = {},
    targetLocales = ["fr-FR"],
  ) {
    const jobId = `job_${randomUUID()}`;
    await insertJobs(db, {
      values: {
        ...scope,
        id: jobId,
        ownerUserId: translator.user.id,
        assigneeType: "user",
        kind: "proofread",
        status: "waiting_for_review",
        inputPayload: {
          targetLocales,
          ...("storedFileId" in on ? { sourceFileId: on.storedFileId } : {}),
        },
        ...values,
      },
    });
    if ("keyIds" in on) {
      await db.insert(schema.translationJobDetails).values({ jobId, type: "keys" });
      await db
        .insert(schema.translationJobKeys)
        .values(on.keyIds.map((translationKeyId) => ({ jobId, translationKeyId })));
    } else {
      await db
        .insert(schema.translationJobDetails)
        .values({ jobId, type: "file", sourceFileVersionId: on.versionId });
    }
  }

  const mayWrite = (
    translationKeyId: string,
    targetLocale = "fr-FR",
    role: "translator" | "reviewer" = "translator",
  ) =>
    taskRuleAllowsStringWrite({
      ...scope,
      userId: translator.user.id,
      role,
      translationKeyId,
      targetLocale,
    });

  return { file, task, mayWrite, ownerId: user.id };
}

describe("taskRuleAllowsStringWrite", () => {
  it("lets a translator change only the strings and languages of a file task", async () => {
    const { file, task, mayWrite } = await setup();
    const checkout = await file("checkout");
    const account = await file("account");
    expect(await mayWrite(checkout.keyId)).toBe(false);

    await task(checkout);
    expect(await mayWrite(checkout.keyId)).toBe(true);
    expect(await mayWrite(checkout.keyId, "de-DE")).toBe(false);
    expect(await mayWrite(account.keyId)).toBe(false);
  });

  it("finds the file of a task saved without its upload", async () => {
    const { file, task, mayWrite } = await setup();
    const checkout = await file("checkout");
    await task({ storedFileId: checkout.storedFileId, versionId: null });
    expect(await mayWrite(checkout.keyId)).toBe(true);
  });

  it("covers the chosen strings of a strings task, however its language is written", async () => {
    const { file, task, mayWrite } = await setup();
    const checkout = await file("checkout");
    const account = await file("account");
    await task({ keyIds: [checkout.keyId] }, {}, ["fr_fr"]);
    expect(await mayWrite(checkout.keyId)).toBe(true);
    expect(await mayWrite(account.keyId)).toBe(false);
  });

  it("ignores tasks that are done, waiting, an agent's or someone else's", async () => {
    const { file, task, mayWrite, ownerId } = await setup();
    const checkout = await file("checkout");
    await task(checkout, { status: "succeeded" });
    await task(checkout, { status: "queued" });
    await task(checkout, { assigneeType: "agent" });
    await task(checkout, { ownerUserId: ownerId });
    expect(await mayWrite(checkout.keyId)).toBe(false);
  });

  it("counts a translate task, but not an AI translation job", async () => {
    const { file, task, mayWrite } = await setup();
    const checkout = await file("checkout");
    await task(checkout, { kind: "translation" });
    expect(await mayWrite(checkout.keyId)).toBe(false);

    await task(checkout, {
      kind: "translation",
      inputPayload: {
        sourceFileId: checkout.storedFileId,
        targetLocales: ["fr-FR"],
        metadata: { workflowTaskStep: "translate" },
      },
    });
    expect(await mayWrite(checkout.keyId)).toBe(true);
  });

  it("does not hold other roles to tasks", async () => {
    const { file, mayWrite } = await setup();
    const checkout = await file("checkout");
    expect(await mayWrite(checkout.keyId, "fr-FR", "reviewer")).toBe(true);
  });
});
