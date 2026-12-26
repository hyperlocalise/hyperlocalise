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

import { createProjectTestFixture } from "@/api/routes/project/project.fixture";
import { insertStoredSourceFile } from "@/api/routes/public-jobs/public-jobs.fixture";
import { db, schema } from "@/lib/database/client";
import { ensureRepositorySourceFile } from "@/lib/file-storage/records";
import { isErr, isOk } from "@/lib/primitives/result/results";
import { upsertProjectTranslationKeysFromEntries } from "@/lib/projects/translations/project-translation-service";

const mocks = vi.hoisted(() => ({
  captureJobStatus: vi.fn(async (_input: { jobId: string }) => undefined),
  recordJobEvents: vi.fn(async () => undefined),
}));

vi.mock("@/lib/reporting/capture", () => ({ captureJobStatus: mocks.captureJobStatus }));
vi.mock("@/lib/job-events/job-events-writer", () => ({ recordJobEvents: mocks.recordJobEvents }));
vi.mock("@/lib/activity-log/job-automation-events", () => ({
  enqueueJobCompletedActivity: vi.fn(async () => undefined),
}));

import { markTaskDone } from "@/lib/projects/jobs/mark-task-done";

import { mustFixCheckTypes } from "./qa-completion-gate";
import { DEFAULT_QA_POLICY, type QaCheckPolicy } from "@/packages/qa/setting-checks/qa-policy";

const projectFixture = createProjectTestFixture();
const SOURCE_PATH = "locales/en.json";

beforeAll(async () => {
  await db.$client.query("select 1");
});

afterEach(async () => {
  for (const mock of Object.values(mocks)) mock.mockReset();
  await projectFixture.cleanup();
});

function mustFixLength(overrides: Partial<QaCheckPolicy["length"]> = {}): QaCheckPolicy {
  return {
    ...DEFAULT_QA_POLICY,
    length: { enabled: true, severity: "error", dismissible: false, ...overrides },
  };
}

describe("mustFixCheckTypes", () => {
  it("lists only blocking checks that cannot be dismissed", () => {
    // The character limit is must fix by default.
    expect(mustFixCheckTypes(DEFAULT_QA_POLICY)).toEqual(["length"]);
    expect(mustFixCheckTypes(mustFixLength())).toEqual(["length"]);
    expect(mustFixCheckTypes(mustFixLength({ severity: "warning" }))).toEqual([]);
    expect(mustFixCheckTypes(mustFixLength({ dismissible: true }))).toEqual([]);
  });

  it("includes a check that blocks only in one language", () => {
    const policy = mustFixLength({
      severity: "warning",
      locales: { "de-de": { enabled: true, severity: "error" } },
    });
    expect(mustFixCheckTypes(policy)).toEqual(["length"]);
  });
});

/** A proofread task on one file in fr-FR, with a too-long translation and a finding for it. */
async function createTaskWithFinding(input: { policy: QaCheckPolicy; findingStatus?: string }) {
  const { organization, project, user } = await projectFixture.createStoredProjectFixture();
  await db
    .update(schema.projects)
    .set({ qaCheckPolicy: input.policy })
    .where(eq(schema.projects.id, project.id));
  const sourceFile = await ensureRepositorySourceFile({
    organizationId: organization.id,
    projectId: project.id,
    sourcePath: SOURCE_PATH,
  });
  await upsertProjectTranslationKeysFromEntries({
    organizationId: organization.id,
    projectId: project.id,
    repositorySourceFileId: sourceFile.id,
    entries: [{ key: "greeting", text: "Hello", context: null }],
  });
  const [key] = await db
    .select()
    .from(schema.projectTranslationKeys)
    .where(
      and(
        eq(schema.projectTranslationKeys.repositorySourceFileId, sourceFile.id),
        eq(schema.projectTranslationKeys.key, "greeting"),
      ),
    );
  const [translation] = await db
    .insert(schema.projectTranslations)
    .values({
      organizationId: organization.id,
      projectId: project.id,
      translationKeyId: key!.id,
      targetLocale: "fr-FR",
      text: "Bonjour à toutes et à tous",
    })
    .returning();
  const [run] = await db
    .insert(schema.translationQaRuns)
    .values({
      organizationId: organization.id,
      projectId: project.id,
      trigger: "manual",
      status: "succeeded",
      summary: { byCheckType: {}, bySeverity: {}, byLocale: {} },
    })
    .returning();
  await db.insert(schema.translationQaFindings).values({
    runId: run!.id,
    organizationId: organization.id,
    projectId: project.id,
    translationKeyId: key!.id,
    translationId: translation!.id,
    sourcePath: SOURCE_PATH,
    key: "greeting",
    targetLocale: "fr-FR",
    checkType: "length",
    severity: "error",
    category: "length",
    message: "Too long",
    sourceText: "Hello",
    targetText: "Bonjour à toutes et à tous",
    status: (input.findingStatus ?? "open") as "open" | "ignored" | "resolved",
  });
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
  const [task] = await db
    .insert(schema.jobs)
    .values({
      id: `job_${randomUUID()}`,
      organizationId: organization.id,
      projectId: project.id,
      createdByUserId: user.id,
      ownerUserId: user.id,
      kind: "proofread",
      status: "waiting_for_review",
      inputPayload: { sourceLocale: "en-US", targetLocales: ["fr-FR"] },
    })
    .returning();
  await db
    .insert(schema.translationJobDetails)
    .values({ jobId: task!.id, type: "file", sourceFileVersionId: version!.id });

  return {
    translation: translation!,
    input: {
      organizationId: organization.id,
      jobId: task!.id,
      actorUserId: user.id,
      actorMayFinishAnyTask: true,
      accessWhere: eq(schema.jobs.organizationId, organization.id),
      activityActor: { actorCredentialId: null, actorKind: "user" as const, actorUserId: user.id },
    },
  };
}

describe("markTaskDone QA gate", () => {
  it("refuses while a must-fix finding is open on the task's file and language", async () => {
    const { input } = await createTaskWithFinding({ policy: mustFixLength() });

    const result = await markTaskDone(input);

    expect(isErr(result) && result.error).toEqual({ code: "qa_must_fix_findings", count: 1 });
    expect(mocks.captureJobStatus).not.toHaveBeenCalled();
  });

  it("finishes when the check can be dismissed", async () => {
    const { input } = await createTaskWithFinding({
      policy: mustFixLength({ dismissible: true }),
    });

    expect(isOk(await markTaskDone(input))).toBe(true);
  });

  it("finishes when a manager ignored the finding", async () => {
    const { input } = await createTaskWithFinding({
      policy: mustFixLength(),
      findingStatus: "ignored",
    });

    expect(isOk(await markTaskDone(input))).toBe(true);
  });

  it("finishes once the translation changed since the scan", async () => {
    const { input, translation } = await createTaskWithFinding({ policy: mustFixLength() });
    await db
      .update(schema.projectTranslations)
      .set({ text: "Bonjour" })
      .where(eq(schema.projectTranslations.id, translation.id));

    expect(isOk(await markTaskDone(input))).toBe(true);
  });

  it("finishes when the task's language sets the check to a warning", async () => {
    const { input } = await createTaskWithFinding({
      policy: mustFixLength({ locales: { "fr-fr": { enabled: true, severity: "warning" } } }),
    });

    expect(isOk(await markTaskDone(input))).toBe(true);
  });
});
