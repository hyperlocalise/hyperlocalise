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
import { testClient } from "hono/testing";
import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";

import { app, createApp } from "@/api/app";
import type { AppType } from "@/api/typed-app";
import { db, schema } from "@/lib/database/client";
import { env } from "@/lib/env";
import {
  GO_SVC_SERVICE_TOKEN_HEADER,
  mintGoSvcServiceToken,
} from "@/lib/go-svc/go-svc-service-token";
import { upsertExternalTmsJobRecords } from "@/lib/projects/external-tms/external-tms-sync-service";
import type { TranslationJobEventData } from "@/lib/workflow/types";
import { err, ok } from "@/lib/primitives/result/results";
import {
  AI_CREDIT_EXHAUSTED_CODE,
  AI_CREDIT_EXHAUSTED_MESSAGE,
  AI_FEATURES_REQUIRED_CODE,
  AI_FEATURES_REQUIRED_MESSAGE,
} from "@/lib/billing/ai-features";

import { ensureTeamMembership } from "@/lib/teams/default-workspace-team";

import { createProjectTestFixture } from "./project.fixture";
import { insertStoredSourceFile } from "../public-jobs/public-jobs.fixture";

/**
 * Adding strings to a key job and starting an agent run are served by go-svc, which checks access
 * and asks this app to do the work through the job action bridge (`go-svc-job-actions.ts`).
 */
function postGoSvcJobAction(
  targetApp: { request: typeof app.request },
  action: string,
  payload: Record<string, unknown>,
) {
  const password = env.WORKOS_COOKIE_PASSWORD;
  if (!password) {
    throw new Error("WORKOS_COOKIE_PASSWORD is required for job action bridge tests");
  }
  return targetApp.request("/api/internal/iris/job-action", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      [GO_SVC_SERVICE_TOKEN_HEADER]: mintGoSvcServiceToken(password),
    },
    body: JSON.stringify({ action, payload }),
  });
}

/** Ends a task, so a later task may hold its strings (one string, one person per step). */
async function finishTask(jobId: string) {
  await db.update(schema.jobs).set({ status: "succeeded" }).where(eq(schema.jobs.id, jobId));
}

function postKeyJobStrings(payload: {
  organizationId: string;
  projectId: string;
  jobId: string;
  stringIds: string[];
}) {
  return postGoSvcJobAction(app, "key_job_add_strings", { ...payload, userId: randomUUID() });
}

const {
  enqueueJobCancelledActivityMock,
  enqueueJobCompletedActivityMock,
  enqueueJobCreatedActivityMock,
  enqueueJobDeletedActivityMock,
  enqueueJobFailedActivityMock,
  enqueueJobRetriedActivityMock,
  enqueueJobUpdatedActivityMock,
  ensureAiFeaturesAllowedMock,
  resolveApiAuthContextFromSessionMock,
  startTaskAnalysisMock,
} = vi.hoisted(() => ({
  enqueueJobCancelledActivityMock: vi.fn(),
  enqueueJobCompletedActivityMock: vi.fn(),
  enqueueJobRetriedActivityMock: vi.fn(),
  enqueueJobCreatedActivityMock: vi.fn(),
  enqueueJobDeletedActivityMock: vi.fn(),
  enqueueJobFailedActivityMock: vi.fn(),
  enqueueJobUpdatedActivityMock: vi.fn(),
  ensureAiFeaturesAllowedMock: vi.fn(),
  startTaskAnalysisMock: vi.fn(async () => undefined),
  resolveApiAuthContextFromSessionMock: vi.fn(
    (options) =>
      globalThis.__resolveTestApiAuthContextFromSession?.(options) ??
      globalThis.__testApiAuthContext ??
      null,
  ),
}));

vi.mock("@/api/auth/workos-session", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/api/auth/workos-session")>();
  return {
    ...actual,
    resolveApiAuthContextFromSession: resolveApiAuthContextFromSessionMock,
  };
});

vi.mock("@/lib/billing/ai-features", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/billing/ai-features")>();
  return {
    ...actual,
    ensureAiFeaturesAllowed: ensureAiFeaturesAllowedMock,
  };
});

vi.mock("@/lib/reporting/task-analysis-start", () => ({
  startTaskAnalysis: startTaskAnalysisMock,
}));

vi.mock("@/lib/activity-log/job-automation-events", async (importOriginal) => ({
  enqueueJobCancelledActivity: enqueueJobCancelledActivityMock,
  enqueueJobCompletedActivity: enqueueJobCompletedActivityMock,
  enqueueJobRetriedActivity: enqueueJobRetriedActivityMock,
  enqueueJobCreatedActivity: enqueueJobCreatedActivityMock,
  enqueueJobDeletedActivity: enqueueJobDeletedActivityMock,
  enqueueJobFailedActivity: enqueueJobFailedActivityMock,
  enqueueJobUpdatedActivity: enqueueJobUpdatedActivityMock,
  jobUpdatedFields: (
    await importOriginal<typeof import("@/lib/activity-log/job-automation-events")>()
  ).jobUpdatedFields,
}));

const client = testClient<AppType>(app);
const projectFixture = createProjectTestFixture();

beforeAll(async () => {
  await db.$client.query("select 1");
  ensureAiFeaturesAllowedMock.mockResolvedValue(ok(undefined));
});

afterEach(async () => {
  vi.clearAllMocks();
  ensureAiFeaturesAllowedMock.mockResolvedValue(ok(undefined));
  await projectFixture.cleanup();
});

async function insertNativeJob(input: {
  organizationId: string;
  projectId?: string | null;
  createdByUserId?: string | null;
  ownerUserId?: string | null;
  kind?: (typeof schema.jobs.$inferInsert)["kind"];
  status?: (typeof schema.jobs.$inferInsert)["status"];
  updatedAt?: Date;
  inputPayload?: (typeof schema.jobs.$inferInsert)["inputPayload"];
}) {
  return db
    .insert(schema.jobs)
    .values({
      id: `job_${randomUUID()}`,
      organizationId: input.organizationId,
      projectId: input.projectId ?? null,
      createdByUserId: input.createdByUserId ?? null,
      ownerUserId: input.ownerUserId ?? null,
      kind: input.kind ?? "translation",
      status: input.status ?? "queued",
      updatedAt: input.updatedAt,
      inputPayload: input.inputPayload ?? {
        sourceText: "Hello",
        sourceLocale: "en-US",
        targetLocales: ["fr-FR"],
      },
    })
    .returning();
}

describe("project job create", () => {
  const enqueueJob = vi.fn(async (event: TranslationJobEventData) => ({
    ids: [event.jobId],
  }));
  const createClient = testClient<AppType>(
    createApp({
      jobQueue: {
        enqueue: enqueueJob,
      },
    }),
  );
  const createFixture = createProjectTestFixture();

  afterEach(async () => {
    vi.clearAllMocks();
    ensureAiFeaturesAllowedMock.mockResolvedValue(ok(undefined));
    await createFixture.cleanup();
  });

  it("rejects translation job create when AI features are not allowed", async () => {
    ensureAiFeaturesAllowedMock.mockResolvedValue(
      err({
        code: AI_FEATURES_REQUIRED_CODE,
        message: AI_FEATURES_REQUIRED_MESSAGE,
      }),
    );
    const { identity, organization, project } = await createFixture.createStoredProjectFixture();
    const headers = await createFixture.authHeadersFor(identity);
    const sourceFile = await insertStoredSourceFile({
      organizationId: organization.id,
      projectId: project.id,
      filename: "messages.json",
      contentType: "application/json",
    });

    const response = await createClient.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].jobs.$post(
      {
        param: {
          organizationSlug: identity.organization.slug ?? "missing-slug",
          projectId: project.id,
        },
        json: {
          type: "file",
          fileInput: {
            sourceFileId: sourceFile.id,
            fileFormat: "json",
            sourceLocale: "en-US",
            targetLocales: ["fr-FR"],
          },
        },
      },
      { headers },
    );

    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toMatchObject({
      error: AI_FEATURES_REQUIRED_CODE,
      message: AI_FEATURES_REQUIRED_MESSAGE,
    });
    expect(enqueueJob).not.toHaveBeenCalled();
    expect(ensureAiFeaturesAllowedMock).toHaveBeenCalledWith({
      organizationId: organization.id,
    });
  });

  it("still creates proofread jobs when AI features are not allowed", async () => {
    ensureAiFeaturesAllowedMock.mockResolvedValue(
      err({
        code: AI_FEATURES_REQUIRED_CODE,
        message: AI_FEATURES_REQUIRED_MESSAGE,
      }),
    );
    const { identity, organization, project } = await createFixture.createStoredProjectFixture();
    const headers = await createFixture.authHeadersFor(identity);
    const sourceFile = await insertStoredSourceFile({
      organizationId: organization.id,
      projectId: project.id,
      filename: "messages.json",
      contentType: "application/json",
    });

    const response = await createClient.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].jobs.$post(
      {
        param: {
          organizationSlug: identity.organization.slug ?? "missing-slug",
          projectId: project.id,
        },
        json: {
          type: "file",
          kind: "proofread",
          fileInput: {
            sourceFileId: sourceFile.id,
            fileFormat: "json",
            sourceLocale: "en-US",
            targetLocales: ["fr-FR"],
          },
        },
      },
      { headers },
    );

    expect(response.status).toBe(201);
    const body = (await response.json()) as {
      job: { id: string; kind: string; status: string };
    };
    expect(body.job.kind).toBe("proofread");
    expect(body.job.status).toBe("waiting_for_review");
    expect(enqueueJobCreatedActivityMock).toHaveBeenCalledWith(
      expect.objectContaining({
        actorCredentialId: null,
        actorKind: "user",
        actorUserId: expect.any(String),
        jobId: body.job.id,
        organizationId: organization.id,
        projectId: project.id,
        status: "waiting_for_review",
      }),
    );
    expect(enqueueJob).not.toHaveBeenCalled();
    expect(ensureAiFeaturesAllowedMock).not.toHaveBeenCalled();
  });

  it("creates a key job as a task for people on the picked visible strings", async () => {
    const { identity, organization, project } = await createFixture.createStoredProjectFixture();
    const headers = await createFixture.authHeadersFor(identity);
    const [sourceFile] = await db
      .insert(schema.repositorySourceFiles)
      .values({ organizationId: organization.id, projectId: project.id, sourcePath: "en.json" })
      .returning({ id: schema.repositorySourceFiles.id });
    const keyRows = await db
      .insert(schema.projectTranslationKeys)
      .values(
        ["a", "b"].map((key) => ({
          organizationId: organization.id,
          projectId: project.id,
          repositorySourceFileId: sourceFile!.id,
          key,
          sourceText: key,
          normalizedSourceText: key,
          isHidden: key === "b",
        })),
      )
      .returning({ id: schema.projectTranslationKeys.id });
    const request = (stringIds: string[]) =>
      createClient.api.orgs[":organizationSlug"].projects[":projectId"].jobs.$post(
        {
          param: {
            organizationSlug: identity.organization.slug ?? "missing-slug",
            projectId: project.id,
          },
          json: {
            type: "keys",
            title: "Checkout",
            keysInput: { sourceLocale: "en-US", targetLocales: ["fr-FR"], stringIds },
          },
        },
        { headers },
      );

    const response = await request(keyRows.map((row) => row.id));

    expect(response.status).toBe(201);
    const body = (await response.json()) as { job: { id: string; kind: string; status: string } };
    expect(body.job).toMatchObject({ kind: "proofread", status: "waiting_for_review" });
    const linked = await db
      .select({ id: schema.translationJobKeys.translationKeyId })
      .from(schema.translationJobKeys)
      .where(eq(schema.translationJobKeys.jobId, body.job.id));
    expect(linked).toEqual([{ id: keyRows[0]!.id }]);
    expect(enqueueJob).not.toHaveBeenCalled();
    // Reports records the task's own strings, as it does a file's for a file task.
    expect(startTaskAnalysisMock).toHaveBeenCalledWith(
      expect.objectContaining({
        jobId: body.job.id,
        step: "review",
        repositorySourceFileId: null,
      }),
    );

    const hiddenOnly = await request([keyRows[1]!.id]);
    expect(hiddenOnly.status).toBe(400);
    await expect(hiddenOnly.json()).resolves.toMatchObject({ error: "no_strings_matched" });
  });

  it("creates a key job from key names or tags and skips hidden or file-less strings", async () => {
    const { identity, organization, project } = await createFixture.createStoredProjectFixture();
    const headers = await createFixture.authHeadersFor(identity);
    const [sourceFile, hiddenFile] = await db
      .insert(schema.repositorySourceFiles)
      .values([
        { organizationId: organization.id, projectId: project.id, sourcePath: "en.json" },
        { organizationId: organization.id, projectId: project.id, sourcePath: "hidden.json" },
      ])
      .returning({ id: schema.repositorySourceFiles.id });
    const [visible] = await db
      .insert(schema.projectTranslationKeys)
      .values([
        {
          organizationId: organization.id,
          projectId: project.id,
          repositorySourceFileId: sourceFile!.id,
          key: "cta.buy",
          sourceText: "Buy",
          normalizedSourceText: "buy",
          tags: ["checkout", "web"],
        },
        {
          organizationId: organization.id,
          projectId: project.id,
          repositorySourceFileId: hiddenFile!.id,
          key: "cta.buy",
          sourceText: "Hidden",
          normalizedSourceText: "hidden",
          isHidden: true,
          tags: ["checkout", "web"],
        },
        {
          organizationId: organization.id,
          projectId: project.id,
          repositorySourceFileId: sourceFile!.id,
          key: "cta.cancel",
          sourceText: "Cancel",
          normalizedSourceText: "cancel",
          tags: ["checkout"],
        },
        {
          organizationId: organization.id,
          projectId: project.id,
          key: "cta.buy",
          sourceText: "Orphan",
          normalizedSourceText: "orphan",
        },
      ])
      .returning({ id: schema.projectTranslationKeys.id });
    const param = {
      organizationSlug: identity.organization.slug ?? "missing-slug",
      projectId: project.id,
    };
    const byKeys = await createClient.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].jobs.$post(
      {
        param,
        json: {
          type: "keys",
          title: "By key",
          keysInput: {
            sourceLocale: "en-US",
            targetLocales: ["fr-FR"],
            keys: ["cta.buy"],
            metadata: { workflowTaskStep: "edit", ticket: "T-9" },
          },
        },
      },
      { headers },
    );
    expect(byKeys.status).toBe(201);
    const byKeysBody = (await byKeys.json()) as { job: { id: string } };
    const linkedKeys = await db
      .select({ id: schema.translationJobKeys.translationKeyId })
      .from(schema.translationJobKeys)
      .where(eq(schema.translationJobKeys.jobId, byKeysBody.job.id));
    expect(linkedKeys).toEqual([{ id: visible!.id }]);
    const [stored] = await db
      .select({ inputPayload: schema.jobs.inputPayload })
      .from(schema.jobs)
      .where(eq(schema.jobs.id, byKeysBody.job.id));
    expect(stored?.inputPayload).toMatchObject({
      sourceLocale: "en-US",
      targetLocales: ["fr-FR"],
      metadata: { ticket: "T-9" },
    });
    expect(
      (stored?.inputPayload as { metadata?: Record<string, string> } | undefined)?.metadata,
    ).not.toHaveProperty("workflowTaskStep");
    await finishTask(byKeysBody.job.id);

    const byTags = await createClient.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].jobs.$post(
      {
        param,
        json: {
          type: "keys",
          title: "By tags",
          keysInput: {
            sourceLocale: "en-US",
            targetLocales: ["fr-FR"],
            tags: ["checkout", "web"],
          },
        },
      },
      { headers },
    );
    expect(byTags.status).toBe(201);
    const byTagsBody = (await byTags.json()) as { job: { id: string } };
    const linkedTags = await db
      .select({ id: schema.translationJobKeys.translationKeyId })
      .from(schema.translationJobKeys)
      .where(eq(schema.translationJobKeys.jobId, byTagsBody.job.id));
    expect(linkedTags).toEqual([{ id: visible!.id }]);

    const none = await createClient.api.orgs[":organizationSlug"].projects[":projectId"].jobs.$post(
      {
        param,
        json: {
          type: "keys",
          title: "Missing",
          keysInput: { sourceLocale: "en-US", targetLocales: ["fr-FR"], keys: ["does.not.exist"] },
        },
      },
      { headers },
    );
    expect(none.status).toBe(400);
    await expect(none.json()).resolves.toMatchObject({ error: "no_strings_matched" });
  });

  it("creates a key job of a file's strings that still need translation or approval", async () => {
    const { identity, organization, project } = await createFixture.createStoredProjectFixture();
    const headers = await createFixture.authHeadersFor(identity);
    const storedFile = await insertStoredSourceFile({
      organizationId: organization.id,
      projectId: project.id,
      filename: "en.json",
      contentType: "application/json",
    });
    const [sourceFile] = await db
      .insert(schema.repositorySourceFiles)
      .values({ organizationId: organization.id, projectId: project.id, sourcePath: "en.json" })
      .returning({ id: schema.repositorySourceFiles.id });
    await db.insert(schema.repositorySourceFileVersions).values({
      organizationId: organization.id,
      projectId: project.id,
      repositorySourceFileId: sourceFile!.id,
      sourcePath: "en.json",
      storedFileId: storedFile.id,
    });
    const [done, draft, empty, missing] = await db
      .insert(schema.projectTranslationKeys)
      .values(
        ["done", "draft", "empty", "missing"].map((key) => ({
          organizationId: organization.id,
          projectId: project.id,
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
      ].map((row) => ({
        ...row,
        organizationId: organization.id,
        projectId: project.id,
        targetLocale: "fr-FR",
      })),
    );
    const create = (needing: "translation" | "approval") =>
      createClient.api.orgs[":organizationSlug"].projects[":projectId"].jobs.$post(
        {
          param: {
            organizationSlug: identity.organization.slug ?? "missing-slug",
            projectId: project.id,
          },
          json: {
            type: "keys",
            title: "Left to do",
            keysInput: {
              sourceLocale: "en-US",
              targetLocales: ["fr-FR"],
              sourceFileIds: [storedFile.id],
              needing,
            },
          },
        },
        { headers },
      );
    const linked = async (response: Response) => {
      const body = (await response.json()) as { job: { id: string } };
      const rows = await db
        .select({ id: schema.translationJobKeys.translationKeyId })
        .from(schema.translationJobKeys)
        .where(eq(schema.translationJobKeys.jobId, body.job.id));
      return rows.map((row) => row.id).toSorted();
    };

    const untranslated = await create("translation");
    expect(untranslated.status).toBe(201);
    const untranslatedBody = (await untranslated.clone().json()) as { job: { id: string } };
    await expect(linked(untranslated)).resolves.toEqual([empty!.id, missing!.id].toSorted());
    await finishTask(untranslatedBody.job.id);

    const unapproved = await create("approval");
    expect(unapproved.status).toBe(201);
    await expect(linked(unapproved)).resolves.toEqual(
      [draft!.id, empty!.id, missing!.id].toSorted(),
    );
  });

  it("creates a key job from a stored file on the asked branch when a clone shares the blob", async () => {
    const { identity, organization, project } = await createFixture.createStoredProjectFixture();
    const headers = await createFixture.authHeadersFor(identity);
    const storedFile = await insertStoredSourceFile({
      organizationId: organization.id,
      projectId: project.id,
      filename: "en.json",
      contentType: "application/json",
    });
    const [mainFile, cloneFile] = await db
      .insert(schema.repositorySourceFiles)
      .values([
        { organizationId: organization.id, projectId: project.id, sourcePath: "en.json" },
        {
          organizationId: organization.id,
          projectId: project.id,
          sourcePath: "en.json",
          branchName: "feature-checkout",
        },
      ])
      .returning({ id: schema.repositorySourceFiles.id });
    await db.insert(schema.repositorySourceFileVersions).values([
      {
        organizationId: organization.id,
        projectId: project.id,
        repositorySourceFileId: mainFile!.id,
        sourcePath: "en.json",
        storedFileId: storedFile.id,
      },
      {
        organizationId: organization.id,
        projectId: project.id,
        repositorySourceFileId: cloneFile!.id,
        sourcePath: "en.json",
        storedFileId: storedFile.id,
      },
    ]);
    const [onMain, onClone] = await db
      .insert(schema.projectTranslationKeys)
      .values([
        {
          organizationId: organization.id,
          projectId: project.id,
          repositorySourceFileId: mainFile!.id,
          key: "cta.buy",
          sourceText: "Buy",
          normalizedSourceText: "buy",
        },
        {
          organizationId: organization.id,
          projectId: project.id,
          repositorySourceFileId: cloneFile!.id,
          branchName: "feature-checkout",
          key: "cta.buy",
          sourceText: "Buy",
          normalizedSourceText: "buy",
        },
      ])
      .returning({ id: schema.projectTranslationKeys.id });
    const param = {
      organizationSlug: identity.organization.slug ?? "missing-slug",
      projectId: project.id,
    };
    const create = (keysInput: Record<string, unknown>) =>
      createClient.api.orgs[":organizationSlug"].projects[":projectId"].jobs.$post(
        {
          param,
          json: {
            type: "keys",
            title: "Untranslated",
            keysInput: {
              sourceLocale: "en-US",
              targetLocales: ["fr-FR"],
              sourceFileIds: [storedFile.id],
              needing: "translation",
              ...keysInput,
            },
          } as never,
        },
        { headers },
      );
    const linked = async (response: Response) => {
      const body = (await response.json()) as { job: { id: string } };
      const rows = await db
        .select({ id: schema.translationJobKeys.translationKeyId })
        .from(schema.translationJobKeys)
        .where(eq(schema.translationJobKeys.jobId, body.job.id));
      return { jobId: body.job.id, ids: rows.map((row) => row.id) };
    };

    // Jobs → New job lists main files and omits branch. A clone of the same blob must not 400.
    const onDefaultBranch = await create({});
    expect(onDefaultBranch.status).toBe(201);
    const defaultJob = await linked(onDefaultBranch);
    expect(defaultJob.ids).toEqual([onMain!.id]);

    const onCloneBranch = await create({ branch: "feature-checkout" });
    expect(onCloneBranch.status).toBe(201);
    const cloneJob = await linked(onCloneBranch);
    expect(cloneJob.ids).toEqual([onClone!.id]);
    const [clonePayload] = await db
      .select({ inputPayload: schema.jobs.inputPayload })
      .from(schema.jobs)
      .where(eq(schema.jobs.id, cloneJob.jobId));
    expect(clonePayload?.inputPayload).toMatchObject({ branch: "feature-checkout" });
  });

  it("creates a proofread job that waits for the job it comes after", async () => {
    const { identity, organization, project } = await createFixture.createStoredProjectFixture();
    const headers = await createFixture.authHeadersFor(identity);
    const sourceFile = await insertStoredSourceFile({
      organizationId: organization.id,
      projectId: project.id,
      filename: "messages.json",
      contentType: "application/json",
    });
    const create = (json: Record<string, unknown>) =>
      createClient.api.orgs[":organizationSlug"].projects[":projectId"].jobs.$post(
        {
          param: {
            organizationSlug: identity.organization.slug ?? "missing-slug",
            projectId: project.id,
          },
          json: {
            type: "file",
            fileInput: {
              sourceFileId: sourceFile.id,
              fileFormat: "json",
              sourceLocale: "en-US",
              targetLocales: ["fr-FR"],
            },
            ...json,
          } as never,
        },
        { headers },
      );

    const translation = await create({ kind: "translation" });
    expect(translation.status).toBe(201);
    const translationJob = ((await translation.json()) as { job: { id: string } }).job;

    const review = await create({ kind: "proofread", afterJobId: translationJob.id });
    expect(review.status).toBe(201);
    const reviewJob = ((await review.json()) as { job: { id: string } }).job;
    const [stored] = await db
      .select({ status: schema.jobs.status, afterJobId: schema.jobs.afterJobId })
      .from(schema.jobs)
      .where(eq(schema.jobs.id, reviewJob.id));
    expect(stored).toEqual({ status: "queued", afterJobId: translationJob.id });

    const translateAfter = await create({ kind: "translation", afterJobId: translationJob.id });
    expect(translateAfter.status).toBe(400);
    await expect(translateAfter.json()).resolves.toMatchObject({
      error: "translate_task_cannot_wait",
    });

    const unknownEarlier = await create({ kind: "proofread", afterJobId: "job_missing" });
    expect(unknownEarlier.status).toBe(404);
    await expect(unknownEarlier.json()).resolves.toMatchObject({ error: "after_job_not_found" });
  });

  it("keeps a key job's strings on one branch and records a branch other than main", async () => {
    const { identity, organization, project } = await createFixture.createStoredProjectFixture();
    const headers = await createFixture.authHeadersFor(identity);
    const [mainFile, branchFile] = await db
      .insert(schema.repositorySourceFiles)
      .values([
        { organizationId: organization.id, projectId: project.id, sourcePath: "en.json" },
        {
          organizationId: organization.id,
          projectId: project.id,
          sourcePath: "en.json",
          branchName: "release",
        },
      ])
      .returning({ id: schema.repositorySourceFiles.id });
    const [onMain, onBranch, otherOnBranch] = await db
      .insert(schema.projectTranslationKeys)
      .values([
        {
          organizationId: organization.id,
          projectId: project.id,
          repositorySourceFileId: mainFile!.id,
          key: "cta.buy",
          sourceText: "Buy",
          normalizedSourceText: "buy",
          tags: ["checkout"],
        },
        {
          organizationId: organization.id,
          projectId: project.id,
          repositorySourceFileId: branchFile!.id,
          branchName: "release",
          key: "cta.buy",
          sourceText: "Buy",
          normalizedSourceText: "buy",
          tags: ["checkout"],
        },
        {
          organizationId: organization.id,
          projectId: project.id,
          repositorySourceFileId: branchFile!.id,
          branchName: "release",
          key: "cta.cancel",
          sourceText: "Cancel",
          normalizedSourceText: "cancel",
        },
      ])
      .returning({ id: schema.projectTranslationKeys.id });
    const param = {
      organizationSlug: identity.organization.slug ?? "missing-slug",
      projectId: project.id,
    };
    const create = (keysInput: Record<string, unknown>) =>
      createClient.api.orgs[":organizationSlug"].projects[":projectId"].jobs.$post(
        {
          param,
          json: {
            type: "keys",
            title: "Branch",
            keysInput: { sourceLocale: "en-US", targetLocales: ["fr-FR"], ...keysInput },
          } as never,
        },
        { headers },
      );
    const linkedAndPayload = async (jobId: string) => ({
      linked: (
        await db
          .select({ id: schema.translationJobKeys.translationKeyId })
          .from(schema.translationJobKeys)
          .where(eq(schema.translationJobKeys.jobId, jobId))
      ).map((row) => row.id),
      payload: (
        await db
          .select({ inputPayload: schema.jobs.inputPayload })
          .from(schema.jobs)
          .where(eq(schema.jobs.id, jobId))
      )[0]?.inputPayload as Record<string, unknown>,
    });

    // Keys and tags match the default branch unless a branch is asked for.
    const byTags = await create({ tags: ["checkout"] });
    expect(byTags.status).toBe(201);
    const byTagsJob = await linkedAndPayload(
      ((await byTags.json()) as { job: { id: string } }).job.id,
    );
    expect(byTagsJob.linked).toEqual([onMain!.id]);
    expect(byTagsJob.payload).not.toHaveProperty("branch");

    const byKeysOnBranch = await create({ keys: ["cta.buy"], branch: "release" });
    expect(byKeysOnBranch.status).toBe(201);
    const byKeysJobId = ((await byKeysOnBranch.json()) as { job: { id: string } }).job.id;
    const byKeysJob = await linkedAndPayload(byKeysJobId);
    expect(byKeysJob.linked).toEqual([onBranch!.id]);
    expect(byKeysJob.payload).toMatchObject({ branch: "release" });
    await finishTask(byKeysJobId);

    // Picked strings name their branch, which the job records.
    const byIds = await create({ stringIds: [onBranch!.id, otherOnBranch!.id] });
    expect(byIds.status).toBe(201);
    const byIdsBody = (await byIds.json()) as { job: { id: string } };
    const byIdsJob = await linkedAndPayload(byIdsBody.job.id);
    expect(byIdsJob.linked.toSorted()).toEqual([onBranch!.id, otherOnBranch!.id].toSorted());
    expect(byIdsJob.payload).toMatchObject({ branch: "release" });

    const mixed = await create({ stringIds: [onMain!.id, onBranch!.id] });
    expect(mixed.status).toBe(400);
    await expect(mixed.json()).resolves.toMatchObject({ error: "mixed_branches" });

    // Adding strings keeps to the job's branch.
    const addMain = await postKeyJobStrings({
      organizationId: organization.id,
      projectId: project.id,
      jobId: byIdsBody.job.id,
      stringIds: [onMain!.id],
    });
    expect(addMain.status).toBe(400);
    await expect(addMain.json()).resolves.toMatchObject({ error: "no_strings_matched" });
  });

  it("creates a key job for AI translation that is queued, charged and counted as open", async () => {
    const { identity, organization, project } = await createFixture.createStoredProjectFixture();
    const headers = await createFixture.authHeadersFor(identity);
    const [sourceFile] = await db
      .insert(schema.repositorySourceFiles)
      .values({ organizationId: organization.id, projectId: project.id, sourcePath: "en.json" })
      .returning({ id: schema.repositorySourceFiles.id });
    const [key] = await db
      .insert(schema.projectTranslationKeys)
      .values({
        organizationId: organization.id,
        projectId: project.id,
        repositorySourceFileId: sourceFile!.id,
        key: "a",
        sourceText: "a",
        normalizedSourceText: "a",
      })
      .returning({ id: schema.projectTranslationKeys.id });

    const response = await createClient.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].jobs.$post(
      {
        param: {
          organizationSlug: identity.organization.slug ?? "missing-slug",
          projectId: project.id,
        },
        json: {
          type: "keys",
          kind: "translation",
          title: "Checkout",
          keysInput: {
            sourceLocale: "en-US",
            targetLocales: ["fr-FR"],
            stringIds: [key!.id],
            overwriteUnapproved: true,
          },
        },
      },
      { headers },
    );

    expect(response.status).toBe(201);
    const body = (await response.json()) as { job: { id: string; kind: string; status: string } };
    expect(body.job).toMatchObject({ kind: "translation", status: "queued" });
    expect(enqueueJob).toHaveBeenCalledWith({
      kind: "translation",
      jobId: body.job.id,
      projectId: project.id,
      type: "keys",
    });
    const [stored] = await db
      .select({ inputPayload: schema.jobs.inputPayload })
      .from(schema.jobs)
      .where(eq(schema.jobs.id, body.job.id));
    expect(stored?.inputPayload).toMatchObject({ overwriteUnapproved: true });
    const reserved = await db
      .select({ operationKey: schema.usageEvents.operationKey })
      .from(schema.usageEvents)
      .where(eq(schema.usageEvents.operationKey, `job:${body.job.id}:translation_jobs`));
    expect(reserved).toHaveLength(1);
  });

  it("adds strings to an open key job once, and refuses a closed one", async () => {
    const { identity, organization, project } = await createFixture.createStoredProjectFixture();
    const headers = await createFixture.authHeadersFor(identity);
    const [sourceFile] = await db
      .insert(schema.repositorySourceFiles)
      .values({ organizationId: organization.id, projectId: project.id, sourcePath: "en.json" })
      .returning({ id: schema.repositorySourceFiles.id });
    const keyRows = await db
      .insert(schema.projectTranslationKeys)
      .values(
        ["a", "b", "c"].map((key) => ({
          organizationId: organization.id,
          projectId: project.id,
          repositorySourceFileId: sourceFile!.id,
          key,
          sourceText: key,
          normalizedSourceText: key,
        })),
      )
      .returning({ id: schema.projectTranslationKeys.id });
    const param = {
      organizationSlug: identity.organization.slug ?? "missing-slug",
      projectId: project.id,
    };
    const created = await createClient.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].jobs.$post(
      {
        param,
        json: {
          type: "keys",
          title: "Checkout",
          keysInput: {
            sourceLocale: "en-US",
            targetLocales: ["fr-FR"],
            stringIds: [keyRows[0]!.id],
          },
        },
      },
      { headers },
    );
    const jobId = ((await created.json()) as { job: { id: string } }).job.id;
    startTaskAnalysisMock.mockClear();
    const add = () =>
      postKeyJobStrings({
        organizationId: organization.id,
        projectId: project.id,
        jobId,
        stringIds: keyRows.slice(0, 2).map((row) => row.id),
      });

    const first = await add();
    expect(first.status).toBe(200);
    await expect(first.json()).resolves.toEqual({ result: { added: 1 } });
    // The added string is counted for Reports too.
    expect(startTaskAnalysisMock).toHaveBeenCalledTimes(1);
    expect(startTaskAnalysisMock).toHaveBeenCalledWith({
      organizationId: organization.id,
      projectId: project.id,
      jobId,
      step: "review",
      sourceLocale: "en-US",
      targetLocales: ["fr-FR"],
      repositorySourceFileId: null,
    });
    const again = await add();
    await expect(again.json()).resolves.toEqual({ result: { added: 0 } });
    expect(startTaskAnalysisMock).toHaveBeenCalledTimes(1);

    // A string another unfinished task of the same step and language holds is refused.
    const other = await createClient.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].jobs.$post(
      {
        param,
        json: {
          type: "keys",
          title: "Other",
          keysInput: {
            sourceLocale: "en-US",
            targetLocales: ["fr-FR"],
            stringIds: [keyRows[2]!.id],
          },
        },
      },
      { headers },
    );
    const otherId = ((await other.json()) as { job: { id: string } }).job.id;
    const clash = await postKeyJobStrings({
      organizationId: organization.id,
      projectId: project.id,
      jobId,
      stringIds: [keyRows[2]!.id],
    });
    expect(clash.status).toBe(409);
    await expect(clash.json()).resolves.toMatchObject({
      error: "strings_in_active_task",
      details: { jobIds: [otherId] },
    });

    await db.update(schema.jobs).set({ status: "succeeded" }).where(eq(schema.jobs.id, jobId));
    const closed = await add();
    expect(closed.status).toBe(409);
  });

  it("refuses to add strings past the key job limit or to a job that isn't a key job", async () => {
    const { identity, organization, project } = await createFixture.createStoredProjectFixture();
    const headers = await createFixture.authHeadersFor(identity);
    const rows = await db.$client.query<{ id: string }>(
      `WITH file AS (
         INSERT INTO repository_source_files (organization_id, project_id, source_path)
         VALUES ($1, $2, 'en.json') RETURNING id
       )
       INSERT INTO project_translation_keys (organization_id, project_id, repository_source_file_id, key, source_text, normalized_source_text)
       SELECT $1, $2, file.id, 'k.' || n, 'x', 'x' FROM file, generate_series(1, 5001) n RETURNING project_translation_keys.id`,
      [organization.id, project.id],
    );
    const ids = rows.rows.map((row) => row.id);
    const param = {
      organizationSlug: identity.organization.slug ?? "missing-slug",
      projectId: project.id,
    };
    const created = await createClient.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].jobs.$post(
      {
        param,
        json: {
          type: "keys",
          title: "Big",
          keysInput: {
            sourceLocale: "en-US",
            targetLocales: ["fr-FR"],
            stringIds: ids.slice(0, 1),
          },
        },
      },
      { headers },
    );
    const jobId = ((await created.json()) as { job: { id: string } }).job.id;

    const tooMany = await postKeyJobStrings({
      organizationId: organization.id,
      projectId: project.id,
      jobId,
      stringIds: ids.slice(1),
    });
    expect(tooMany.status).toBe(400);
    await expect(tooMany.json()).resolves.toMatchObject({ error: "too_many_strings" });
    const linked = await db
      .select({ id: schema.translationJobKeys.translationKeyId })
      .from(schema.translationJobKeys)
      .where(eq(schema.translationJobKeys.jobId, jobId));
    expect(linked).toHaveLength(1);

    const [aiJob] = await insertNativeJob({
      organizationId: organization.id,
      projectId: project.id,
      kind: "proofread",
      status: "waiting_for_review",
    });
    await db.insert(schema.translationJobDetails).values({ jobId: aiJob!.id, type: "file" });
    const notKeys = await postKeyJobStrings({
      organizationId: organization.id,
      projectId: project.id,
      jobId: aiJob!.id,
      stringIds: ids.slice(0, 1),
    });
    expect(notKeys.status).toBe(409);
    await expect(notKeys.json()).resolves.toMatchObject({ error: "not_key_job" });
  });

  it("defaults file job metadata.title from filename and UTC time", async () => {
    const { identity, organization, project } = await createFixture.createStoredProjectFixture();
    const headers = await createFixture.authHeadersFor(identity);
    const sourceFile = await insertStoredSourceFile({
      organizationId: organization.id,
      projectId: project.id,
      filename: "messages.json",
      contentType: "application/json",
    });

    const response = await createClient.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].jobs.$post(
      {
        param: {
          organizationSlug: identity.organization.slug ?? "missing-slug",
          projectId: project.id,
        },
        json: {
          type: "file",
          fileInput: {
            sourceFileId: sourceFile.id,
            fileFormat: "json",
            sourceLocale: "en-US",
            targetLocales: ["fr-FR"],
          },
        },
      },
      { headers },
    );

    expect(response.status).toBe(201);
    const body = (await response.json()) as {
      job: {
        id: string;
        sourceFilename?: string | null;
        sourcePath?: string | null;
        inputPayload: {
          metadata?: { title?: string; sourceFilename?: string; sourcePath?: string };
        };
      };
    };
    const [job] = await db
      .select({ inputPayload: schema.jobs.inputPayload })
      .from(schema.jobs)
      .where(eq(schema.jobs.id, body.job.id))
      .limit(1);

    expect(job?.inputPayload).toMatchObject({
      sourceFileId: sourceFile.id,
    });
    expect(
      (job?.inputPayload as { metadata?: { title?: string } } | undefined)?.metadata?.title,
    ).toMatch(/^messages\.json · \d{4}-\d{2}-\d{2} \d{2}:\d{2}$/);
    expect(
      (
        job?.inputPayload as
          | { metadata?: { sourceFilename?: string; sourcePath?: string } }
          | undefined
      )?.metadata,
    ).toMatchObject({
      sourceFilename: "messages.json",
      sourcePath: "messages.json",
    });
    expect(body.job.sourceFilename).toBe("messages.json");
    expect(body.job.sourcePath).toBe("messages.json");
    expect(enqueueJob).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: "translation",
        type: "file",
        jobId: body.job.id,
      }),
    );
  });

  it("refuses a job that confirms or locks exact matches from a translator", async () => {
    const { identity: owner, project } = await createFixture.createStoredProjectFixture();
    const translator = createFixture.createWorkosIdentityForOrganization(
      owner.organization,
      "translator",
    );
    const headers = await createFixture.authHeadersFor(translator);

    for (const pretranslation of [{ confirmExactMatches: true }, { lockExactMatches: true }]) {
      const response = await createClient.api.orgs[":organizationSlug"].projects[
        ":projectId"
      ].jobs.$post(
        {
          param: {
            organizationSlug: owner.organization.slug ?? "missing-slug",
            projectId: project.id,
          },
          json: {
            type: "file",
            fileInput: {
              sourceFileId: "file_1",
              fileFormat: "xliff",
              sourceLocale: "en-US",
              targetLocales: ["fr-FR"],
              pretranslation,
            },
          },
        },
        { headers },
      );

      expect(response.status).toBe(403);
      await expect(response.json()).resolves.toMatchObject({
        error: "pretranslation_approval_forbidden",
      });
    }
    expect(enqueueJob).not.toHaveBeenCalled();
  });

  it("returns 404 when a translator enqueues another user's workspace file", async () => {
    const {
      identity: uploader,
      organization,
      project,
    } = await createFixture.createStoredProjectFixture();
    await createFixture.authHeadersFor(uploader);
    const uploaderUserId = globalThis.__testApiAuthContext!.user.localUserId;
    const workspaceFile = await insertStoredSourceFile({
      organizationId: organization.id,
      createdByUserId: uploaderUserId,
      filename: "secret.png",
      contentType: "image/png",
    });

    const translator = createFixture.createWorkosIdentityForOrganization(
      uploader.organization,
      "translator",
    );
    const headers = await createFixture.authHeadersFor(translator);
    await ensureTeamMembership({
      teamId: project.teamId!,
      userId: await createFixture.getLocalUserId(translator.user.workosUserId),
    });

    const response = await createClient.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].jobs.$post(
      {
        param: {
          organizationSlug: uploader.organization.slug ?? "missing-slug",
          projectId: project.id,
        },
        json: {
          type: "file",
          fileInput: {
            sourceFileId: workspaceFile.id,
            fileFormat: "png",
            sourceLocale: "en-US",
            targetLocales: ["fr-FR"],
          },
        },
      },
      { headers },
    );

    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toMatchObject({
      error: "source_file_not_found",
    });
    expect(enqueueJob).not.toHaveBeenCalled();
    const createdJobs = await db
      .select({ id: schema.jobs.id })
      .from(schema.jobs)
      .where(eq(schema.jobs.projectId, project.id));
    expect(createdJobs).toEqual([]);
  });

  it("lets an admin enqueue another user's workspace file", async () => {
    const {
      identity: admin,
      organization,
      project,
    } = await createFixture.createStoredProjectFixture();
    const uploader = createFixture.createWorkosIdentityForOrganization(
      admin.organization,
      "developer",
    );
    await createFixture.authHeadersFor(uploader);
    const workspaceFile = await insertStoredSourceFile({
      organizationId: organization.id,
      createdByUserId: await createFixture.getLocalUserId(uploader.user.workosUserId),
      filename: "secret.png",
      contentType: "image/png",
    });

    const headers = await createFixture.authHeadersFor(admin);
    const response = await createClient.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].jobs.$post(
      {
        param: {
          organizationSlug: admin.organization.slug ?? "missing-slug",
          projectId: project.id,
        },
        json: {
          type: "file",
          fileInput: {
            sourceFileId: workspaceFile.id,
            fileFormat: "png",
            sourceLocale: "en-US",
            targetLocales: ["fr-FR"],
          },
        },
      },
      { headers },
    );

    expect(response.status).toBe(201);
    expect(enqueueJob).toHaveBeenCalled();
  });

  it("binds a file job to the requested branch version", async () => {
    const { identity, organization, project } = await createFixture.createStoredProjectFixture();
    const headers = await createFixture.authHeadersFor(identity);
    const sourceFile = await insertStoredSourceFile({
      organizationId: organization.id,
      projectId: project.id,
      filename: "messages.json",
      contentType: "application/json",
      sourceKind: "repository_file",
      metadata: { sourcePath: "locales/en.json" },
    });

    const response = await createClient.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].jobs.$post(
      {
        param: {
          organizationSlug: identity.organization.slug ?? "missing-slug",
          projectId: project.id,
        },
        json: {
          type: "file",
          fileInput: {
            sourceFileId: sourceFile.id,
            fileFormat: "json",
            sourceLocale: "en-US",
            targetLocales: ["fr-FR"],
            branch: "feature-checkout",
          },
        },
      },
      { headers },
    );

    expect(response.status).toBe(201);
    const body = (await response.json()) as { job: { id: string } };
    const [job] = await db
      .select({ inputPayload: schema.jobs.inputPayload })
      .from(schema.jobs)
      .where(eq(schema.jobs.id, body.job.id))
      .limit(1);
    expect(job?.inputPayload).toMatchObject({
      sourceFileId: sourceFile.id,
      branch: "feature-checkout",
    });

    const [details] = await db
      .select({
        sourceFileVersionId: schema.translationJobDetails.sourceFileVersionId,
      })
      .from(schema.translationJobDetails)
      .where(eq(schema.translationJobDetails.jobId, body.job.id));
    expect(details?.sourceFileVersionId).toEqual(expect.any(String));

    const [version] = await db
      .select({
        storedFileId: schema.repositorySourceFileVersions.storedFileId,
        branchName: schema.repositorySourceFiles.branchName,
      })
      .from(schema.repositorySourceFileVersions)
      .innerJoin(
        schema.repositorySourceFiles,
        eq(
          schema.repositorySourceFiles.id,
          schema.repositorySourceFileVersions.repositorySourceFileId,
        ),
      )
      .where(eq(schema.repositorySourceFileVersions.id, details?.sourceFileVersionId ?? ""));
    expect(version).toMatchObject({
      storedFileId: sourceFile.id,
      branchName: "feature-checkout",
    });
  });

  it("keeps an explicit job title over the generated default", async () => {
    const { identity, organization, project } = await createFixture.createStoredProjectFixture();
    const headers = await createFixture.authHeadersFor(identity);
    const sourceFile = await insertStoredSourceFile({
      organizationId: organization.id,
      projectId: project.id,
      filename: "messages.json",
      contentType: "application/json",
    });

    const response = await createClient.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].jobs.$post(
      {
        param: {
          organizationSlug: identity.organization.slug ?? "missing-slug",
          projectId: project.id,
        },
        json: {
          type: "file",
          title: "Release notes · JP + KO",
          fileInput: {
            sourceFileId: sourceFile.id,
            fileFormat: "json",
            sourceLocale: "en-US",
            targetLocales: ["fr-FR"],
          },
        },
      },
      { headers },
    );

    expect(response.status).toBe(201);
    const body = (await response.json()) as { job: { id: string } };
    const [job] = await db
      .select({ inputPayload: schema.jobs.inputPayload })
      .from(schema.jobs)
      .where(eq(schema.jobs.id, body.job.id))
      .limit(1);

    expect(job?.inputPayload).toMatchObject({
      metadata: {
        title: "Release notes · JP + KO",
      },
    });
  });

  it("stores ignoreTranslationMemory on native file create", async () => {
    const { identity, organization, project } = await createFixture.createStoredProjectFixture();
    const headers = await createFixture.authHeadersFor(identity);
    const sourceFile = await insertStoredSourceFile({
      organizationId: organization.id,
      projectId: project.id,
      filename: "messages.json",
      contentType: "application/json",
    });

    const response = await createClient.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].jobs.$post(
      {
        param: {
          organizationSlug: identity.organization.slug ?? "missing-slug",
          projectId: project.id,
        },
        json: {
          type: "file",
          fileInput: {
            sourceFileId: sourceFile.id,
            fileFormat: "json",
            sourceLocale: "en-US",
            targetLocales: ["fr-FR"],
            ignoreTranslationMemory: true,
          },
        },
      },
      { headers },
    );

    expect(response.status).toBe(201);
    const body = (await response.json()) as { job: { id: string } };
    const [job] = await db
      .select({ inputPayload: schema.jobs.inputPayload })
      .from(schema.jobs)
      .where(eq(schema.jobs.id, body.job.id))
      .limit(1);

    expect(job?.inputPayload).toMatchObject({
      ignoreTranslationMemory: true,
    });
  });

  it("records a proofread task's strings for Reports in the background", async () => {
    startTaskAnalysisMock.mockClear();
    const { identity, organization, project } = await createFixture.createStoredProjectFixture();
    const headers = await createFixture.authHeadersFor(identity);
    const sourceFile = await insertStoredSourceFile({
      organizationId: organization.id,
      projectId: project.id,
      filename: "messages.json",
      contentType: "application/json",
      sourceKind: "repository_file",
      metadata: { sourcePath: "locales/messages.json" },
    });

    const response = await createClient.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].jobs.$post(
      {
        param: {
          organizationSlug: identity.organization.slug ?? "missing-slug",
          projectId: project.id,
        },
        json: {
          type: "file",
          kind: "proofread",
          fileInput: {
            sourceFileId: sourceFile.id,
            fileFormat: "json",
            sourceLocale: "en-US",
            targetLocales: ["fr-FR"],
          },
        },
      },
      { headers },
    );

    expect(response.status).toBe(201);
    const body = (await response.json()) as { job: { id: string } };
    // The analysis runs off the request: the route only starts it, with the task's file.
    expect(startTaskAnalysisMock).toHaveBeenCalledWith({
      organizationId: organization.id,
      projectId: project.id,
      jobId: body.job.id,
      step: "review",
      sourceLocale: "en-US",
      targetLocales: ["fr-FR"],
      repositorySourceFileId: expect.any(String),
    });
  });

  it("stores description and proofread kind on native create", async () => {
    const { identity, organization, project } = await createFixture.createStoredProjectFixture();
    const headers = await createFixture.authHeadersFor(identity);
    const sourceFile = await insertStoredSourceFile({
      organizationId: organization.id,
      projectId: project.id,
      filename: "messages.json",
      contentType: "application/json",
    });

    const response = await createClient.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].jobs.$post(
      {
        param: {
          organizationSlug: identity.organization.slug ?? "missing-slug",
          projectId: project.id,
        },
        json: {
          type: "file",
          title: "Proofread homepage",
          description: "Check product names stay untranslated.",
          kind: "proofread",
          fileInput: {
            sourceFileId: sourceFile.id,
            fileFormat: "json",
            sourceLocale: "en-US",
            targetLocales: ["fr-FR"],
          },
        },
      },
      { headers },
    );

    expect(response.status).toBe(201);
    const body = (await response.json()) as {
      job: { id: string; kind: string; status: string };
    };
    expect(body.job.kind).toBe("proofread");
    expect(body.job.status).toBe("waiting_for_review");
    expect(enqueueJob).not.toHaveBeenCalled();
    const [job] = await db
      .select({
        kind: schema.jobs.kind,
        status: schema.jobs.status,
        inputPayload: schema.jobs.inputPayload,
      })
      .from(schema.jobs)
      .where(eq(schema.jobs.id, body.job.id))
      .limit(1);

    expect(job?.kind).toBe("proofread");
    expect(job?.status).toBe("waiting_for_review");
    expect(job?.inputPayload).toMatchObject({
      metadata: {
        title: "Proofread homepage",
        description: "Check product names stay untranslated.",
      },
    });

    // Proofread skips AI enqueue and usage reservation; only translation jobs bill.
    const usageEvents = await db
      .select({ id: schema.usageEvents.id })
      .from(schema.usageEvents)
      .where(eq(schema.usageEvents.jobId, body.job.id));
    expect(usageEvents).toEqual([]);
  });

  it("reserves usage for native translation create but not proofread", async () => {
    const { identity, organization, project } = await createFixture.createStoredProjectFixture();
    const headers = await createFixture.authHeadersFor(identity);
    const sourceFile = await insertStoredSourceFile({
      organizationId: organization.id,
      projectId: project.id,
      filename: "messages.json",
      contentType: "application/json",
    });

    const translationResponse = await createClient.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].jobs.$post(
      {
        param: {
          organizationSlug: identity.organization.slug ?? "missing-slug",
          projectId: project.id,
        },
        json: {
          type: "file",
          title: "Translate homepage",
          kind: "translation",
          fileInput: {
            sourceFileId: sourceFile.id,
            fileFormat: "json",
            sourceLocale: "en-US",
            targetLocales: ["fr-FR"],
          },
        },
      },
      { headers },
    );
    expect(translationResponse.status).toBe(201);
    const translationBody = (await translationResponse.json()) as { job: { id: string } };
    expect(enqueueJob).toHaveBeenCalledWith(
      expect.objectContaining({ jobId: translationBody.job.id, kind: "translation" }),
    );
    const translationUsage = await db
      .select({
        jobId: schema.usageEvents.jobId,
        source: schema.usageEvents.source,
        featureId: schema.usageEvents.featureId,
      })
      .from(schema.usageEvents)
      .where(eq(schema.usageEvents.jobId, translationBody.job.id));
    expect(translationUsage).toEqual([
      expect.objectContaining({
        jobId: translationBody.job.id,
        source: "translation_job_create",
      }),
    ]);

    enqueueJob.mockClear();
    const proofreadResponse = await createClient.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].jobs.$post(
      {
        param: {
          organizationSlug: identity.organization.slug ?? "missing-slug",
          projectId: project.id,
        },
        json: {
          type: "file",
          title: "Proofread homepage",
          kind: "proofread",
          fileInput: {
            sourceFileId: sourceFile.id,
            fileFormat: "json",
            sourceLocale: "en-US",
            targetLocales: ["fr-FR"],
          },
        },
      },
      { headers },
    );
    expect(proofreadResponse.status).toBe(201);
    const proofreadBody = (await proofreadResponse.json()) as { job: { id: string } };
    expect(enqueueJob).not.toHaveBeenCalled();
    const proofreadUsage = await db
      .select({ id: schema.usageEvents.id })
      .from(schema.usageEvents)
      .where(eq(schema.usageEvents.jobId, proofreadBody.job.id));
    expect(proofreadUsage).toEqual([]);
  });

  it("marks a native proofread task done once, hidden from people outside its teams", async () => {
    const { identity, organization, project } = await createFixture.createStoredProjectFixture();
    const headers = await createFixture.authHeadersFor(identity);
    const organizationSlug = identity.organization.slug ?? "missing-slug";
    const sourceFile = await insertStoredSourceFile({
      organizationId: organization.id,
      projectId: project.id,
      filename: "messages.json",
      contentType: "application/json",
    });

    const createResponse = await createClient.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].jobs.$post(
      {
        param: { organizationSlug, projectId: project.id },
        json: {
          type: "file",
          title: "Proofread mark done",
          kind: "proofread",
          fileInput: {
            sourceFileId: sourceFile.id,
            fileFormat: "json",
            sourceLocale: "en-US",
            targetLocales: ["fr-FR"],
          },
        },
      },
      { headers },
    );
    expect(createResponse.status).toBe(201);
    const created = (await createResponse.json()) as { job: { id: string; status: string } };

    const markDone = () =>
      createClient.api.orgs[":organizationSlug"].jobs[":jobId"]["mark-done"].$post(
        { query: {}, param: { organizationSlug, jobId: created.job.id } },
        { headers },
      );

    const translator = createFixture.createWorkosIdentityForOrganization(
      identity.organization,
      "translator",
    );
    const translatorResponse = await createClient.api.orgs[":organizationSlug"].jobs[":jobId"][
      "mark-done"
    ].$post(
      { query: {}, param: { organizationSlug, jobId: created.job.id } },
      { headers: await createFixture.authHeadersFor(translator) },
    );
    // A translator outside the project's teams cannot see the task at all.
    expect(translatorResponse.status).toBe(404);

    const doneResponse = await markDone();
    expect(doneResponse.status).toBe(200);
    const done = (await doneResponse.json()) as { job: { status: string } };
    expect(done.job.status).toBe("succeeded");
    const events = await db
      .select({ type: schema.jobEvents.type })
      .from(schema.jobEvents)
      .where(eq(schema.jobEvents.jobId, created.job.id));
    expect(events).toEqual([{ type: "job_marked_done" }]);
    expect(enqueueJobCompletedActivityMock).toHaveBeenCalledWith(
      expect.objectContaining({
        actorKind: "user",
        jobId: created.job.id,
        kind: "proofread",
        projectId: project.id,
        status: "succeeded",
      }),
    );

    expect((await markDone()).status).toBe(409);
  });

  it("lets a teammate translator mark done only a proofread assigned to them", async () => {
    const { identity, organization, project } = await createFixture.createStoredProjectFixture();
    if (!project.teamId) {
      throw new Error("expected project team");
    }
    const headers = await createFixture.authHeadersFor(identity);
    const organizationSlug = identity.organization.slug ?? "missing-slug";
    const sourceFile = await insertStoredSourceFile({
      organizationId: organization.id,
      projectId: project.id,
      filename: "messages.json",
      contentType: "application/json",
    });

    const createResponse = await createClient.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].jobs.$post(
      {
        param: { organizationSlug, projectId: project.id },
        json: {
          type: "file",
          title: "Proofread assignee mark done",
          kind: "proofread",
          fileInput: {
            sourceFileId: sourceFile.id,
            fileFormat: "json",
            sourceLocale: "en-US",
            targetLocales: ["fr-FR"],
          },
        },
      },
      { headers },
    );
    expect(createResponse.status).toBe(201);
    const created = (await createResponse.json()) as { job: { id: string } };

    const translator = createFixture.createWorkosIdentityForOrganization(
      identity.organization,
      "translator",
    );
    const translatorHeaders = await createFixture.authHeadersFor(translator);
    const translatorAuth = globalThis.__testApiAuthContext;
    if (!translatorAuth) {
      throw new Error("expected translator auth context");
    }

    await db.insert(schema.teamMemberships).values({
      teamId: project.teamId,
      userId: translatorAuth.user.localUserId,
      role: "member",
    });

    const markDoneAsTranslator = () =>
      createClient.api.orgs[":organizationSlug"].jobs[":jobId"]["mark-done"].$post(
        { query: {}, param: { organizationSlug, jobId: created.job.id } },
        { headers: translatorHeaders },
      );

    expect((await markDoneAsTranslator()).status).toBe(403);

    await db
      .update(schema.jobs)
      .set({ ownerUserId: translatorAuth.user.localUserId, assigneeType: "user" })
      .where(eq(schema.jobs.id, created.job.id));

    const assignedResponse = await markDoneAsTranslator();
    expect(assignedResponse.status).toBe(200);
    const assigned = (await assignedResponse.json()) as { job: { status: string } };
    expect(assigned.job.status).toBe("succeeded");
  });

  it("cancels native proofread jobs stuck in waiting_for_review", async () => {
    const { identity, organization, project } = await createFixture.createStoredProjectFixture();
    const headers = await createFixture.authHeadersFor(identity);
    const sourceFile = await insertStoredSourceFile({
      organizationId: organization.id,
      projectId: project.id,
      filename: "messages.json",
      contentType: "application/json",
    });

    const createResponse = await createClient.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].jobs.$post(
      {
        param: {
          organizationSlug: identity.organization.slug ?? "missing-slug",
          projectId: project.id,
        },
        json: {
          type: "file",
          title: "Proofread cancel",
          kind: "proofread",
          fileInput: {
            sourceFileId: sourceFile.id,
            fileFormat: "json",
            sourceLocale: "en-US",
            targetLocales: ["fr-FR"],
          },
        },
      },
      { headers },
    );
    expect(createResponse.status).toBe(201);
    const created = (await createResponse.json()) as { job: { id: string; status: string } };
    expect(created.job.status).toBe("waiting_for_review");

    const cancelResponse = await createClient.api.orgs[":organizationSlug"].jobs[
      ":jobId"
    ].cancel.$post(
      {
        query: {},
        param: {
          organizationSlug: identity.organization.slug ?? "missing-slug",
          jobId: created.job.id,
        },
      },
      { headers },
    );
    expect(cancelResponse.status).toBe(200);
    const cancelled = (await cancelResponse.json()) as { job: { id: string; status: string } };
    expect(cancelled.job.status).toBe("cancelled");

    const [job] = await db
      .select({ status: schema.jobs.status })
      .from(schema.jobs)
      .where(eq(schema.jobs.id, created.job.id))
      .limit(1);
    expect(job?.status).toBe("cancelled");

    const events = await db
      .select({ type: schema.jobEvents.type, actorUserId: schema.jobEvents.actorUserId })
      .from(schema.jobEvents)
      .where(eq(schema.jobEvents.jobId, created.job.id));
    expect(events).toEqual([{ type: "job_cancelled", actorUserId: expect.any(String) }]);
  });

  it("rejects mark-failed for human-assigned native jobs", async () => {
    const { identity, organization, project } = await createFixture.createStoredProjectFixture();
    const headers = await createFixture.authHeadersFor(identity);
    const sourceFile = await insertStoredSourceFile({
      organizationId: organization.id,
      projectId: project.id,
      filename: "messages.json",
      contentType: "application/json",
    });

    const createResponse = await createClient.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].jobs.$post(
      {
        param: {
          organizationSlug: identity.organization.slug ?? "missing-slug",
          projectId: project.id,
        },
        json: {
          type: "file",
          title: "Proofread mark failed",
          kind: "proofread",
          fileInput: {
            sourceFileId: sourceFile.id,
            fileFormat: "json",
            sourceLocale: "en-US",
            targetLocales: ["fr-FR"],
          },
        },
      },
      { headers },
    );
    expect(createResponse.status).toBe(201);
    const created = (await createResponse.json()) as { job: { id: string; status: string } };
    expect(created.job.status).toBe("waiting_for_review");

    const markFailedResponse = await createClient.api.orgs[":organizationSlug"].jobs[":jobId"][
      "mark-failed"
    ].$post(
      {
        param: {
          organizationSlug: identity.organization.slug ?? "missing-slug",
          jobId: created.job.id,
        },
      },
      { headers },
    );
    expect(markFailedResponse.status).toBe(409);
    await expect(markFailedResponse.json()).resolves.toMatchObject({
      error: "job_action_unavailable",
    });
  });

  it("marks agent-assigned native jobs as failed", async () => {
    const { identity, organization, project } = await createFixture.createStoredProjectFixture();
    const headers = await createFixture.authHeadersFor(identity);
    const sourceFile = await insertStoredSourceFile({
      organizationId: organization.id,
      projectId: project.id,
      filename: "messages.json",
      contentType: "application/json",
    });

    const createResponse = await createClient.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].jobs.$post(
      {
        param: {
          organizationSlug: identity.organization.slug ?? "missing-slug",
          projectId: project.id,
        },
        json: {
          type: "file",
          title: "Agent translation",
          kind: "translation",
          fileInput: {
            sourceFileId: sourceFile.id,
            fileFormat: "json",
            sourceLocale: "en-US",
            targetLocales: ["fr-FR"],
          },
        },
      },
      { headers },
    );
    expect(createResponse.status).toBe(201);
    const created = (await createResponse.json()) as { job: { id: string } };

    await db
      .update(schema.jobs)
      .set({ assigneeType: "agent", ownerUserId: null })
      .where(eq(schema.jobs.id, created.job.id));

    const markFailedResponse = await createClient.api.orgs[":organizationSlug"].jobs[":jobId"][
      "mark-failed"
    ].$post(
      {
        param: {
          organizationSlug: identity.organization.slug ?? "missing-slug",
          jobId: created.job.id,
        },
      },
      { headers },
    );
    expect(markFailedResponse.status).toBe(200);
    const failed = (await markFailedResponse.json()) as { job: { id: string; status: string } };
    expect(failed.job.status).toBe("failed");

    const events = await db
      .select({ type: schema.jobEvents.type })
      .from(schema.jobEvents)
      .where(eq(schema.jobEvents.jobId, created.job.id));
    expect(events).toEqual([{ type: "job_marked_failed" }]);
  });

  it("rejects cancel and mark-failed for provider-backed waiting_for_review jobs", async () => {
    const { identity, organization, project } = await createFixture.createStoredProjectFixture();
    const headers = await createFixture.authHeadersFor(identity);

    await upsertExternalTmsJobRecords({
      organizationId: organization.id,
      projectId: project.id,
      providerKind: "crowdin",
      externalProjectId: "crowdin-project",
      tasks: [
        {
          externalJobId: "provider-review-job",
          externalStatus: "in_review",
          title: "Provider review task",
          assignedUsers: [],
        },
      ],
    });

    const [providerJob] = await db
      .select({ id: schema.jobs.id, status: schema.jobs.status })
      .from(schema.jobs)
      .innerJoin(schema.externalJobDetails, eq(schema.externalJobDetails.jobId, schema.jobs.id))
      .where(
        and(
          eq(schema.jobs.organizationId, organization.id),
          eq(schema.externalJobDetails.externalJobId, "provider-review-job"),
        ),
      )
      .limit(1);

    expect(providerJob?.status).toBe("waiting_for_review");

    const cancelResponse = await createClient.api.orgs[":organizationSlug"].jobs[
      ":jobId"
    ].cancel.$post(
      {
        query: {},
        param: {
          organizationSlug: identity.organization.slug ?? "missing-slug",
          jobId: providerJob!.id,
        },
      },
      { headers },
    );
    expect(cancelResponse.status).toBe(409);
    await expect(cancelResponse.json()).resolves.toMatchObject({
      error: "job_action_unavailable",
    });

    const markFailedResponse = await createClient.api.orgs[":organizationSlug"].jobs[":jobId"][
      "mark-failed"
    ].$post(
      {
        param: {
          organizationSlug: identity.organization.slug ?? "missing-slug",
          jobId: providerJob!.id,
        },
      },
      { headers },
    );
    expect(markFailedResponse.status).toBe(409);
    await expect(markFailedResponse.json()).resolves.toMatchObject({
      error: "job_action_unavailable",
    });

    const [unchanged] = await db
      .select({ status: schema.jobs.status })
      .from(schema.jobs)
      .where(eq(schema.jobs.id, providerJob!.id))
      .limit(1);
    expect(unchanged?.status).toBe("waiting_for_review");
  });

  it("creates a proofread job while 50 proofread jobs are open", async () => {
    const { identity, organization, project } = await createFixture.createStoredProjectFixture();
    const headers = await createFixture.authHeadersFor(identity);
    const sourceFile = await insertStoredSourceFile({
      organizationId: organization.id,
      projectId: project.id,
      filename: "messages.json",
      contentType: "application/json",
    });

    // MAX_OPEN_JOBS_PER_ORGANIZATION is 50; tasks for people take none of the open slots.
    // They are in another language, so the new task holds none of their strings.
    await db.insert(schema.jobs).values(
      Array.from({ length: 50 }, () => ({
        id: `job_${randomUUID()}`,
        organizationId: organization.id,
        projectId: project.id,
        kind: "proofread" as const,
        status: "waiting_for_review" as const,
        inputPayload: {
          sourceFileId: sourceFile.id,
          fileFormat: "json",
          sourceLocale: "en-US",
          targetLocales: ["de-DE"],
        },
      })),
    );

    const response = await createClient.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].jobs.$post(
      {
        param: {
          organizationSlug: identity.organization.slug ?? "missing-slug",
          projectId: project.id,
        },
        json: {
          type: "file",
          title: "Proofread beside open tasks",
          kind: "proofread",
          fileInput: {
            sourceFileId: sourceFile.id,
            fileFormat: "json",
            sourceLocale: "en-US",
            targetLocales: ["fr-FR"],
          },
        },
      },
      { headers },
    );

    expect(response.status).toBe(201);
    expect(enqueueJob).not.toHaveBeenCalled();
  });

  it("holds back an AI key job when the open-job budget is used, but not a key job for people", async () => {
    const { identity, organization, project } = await createFixture.createStoredProjectFixture();
    const headers = await createFixture.authHeadersFor(identity);
    const [sourceFile] = await db
      .insert(schema.repositorySourceFiles)
      .values({ organizationId: organization.id, projectId: project.id, sourcePath: "en.json" })
      .returning({ id: schema.repositorySourceFiles.id });
    const [key] = await db
      .insert(schema.projectTranslationKeys)
      .values({
        organizationId: organization.id,
        projectId: project.id,
        repositorySourceFileId: sourceFile!.id,
        key: "a",
        sourceText: "a",
        normalizedSourceText: "a",
      })
      .returning({ id: schema.projectTranslationKeys.id });
    await db.insert(schema.jobs).values(
      Array.from({ length: 50 }, () => ({
        id: `job_${randomUUID()}`,
        organizationId: organization.id,
        projectId: project.id,
        kind: "translation" as const,
        status: "queued" as const,
        inputPayload: { sourceLocale: "en-US", targetLocales: ["fr-FR"] },
      })),
    );
    const create = (kind: "translation" | "proofread") =>
      createClient.api.orgs[":organizationSlug"].projects[":projectId"].jobs.$post(
        {
          param: {
            organizationSlug: identity.organization.slug ?? "missing-slug",
            projectId: project.id,
          },
          json: {
            type: "keys",
            kind,
            title: "Checkout",
            keysInput: { sourceLocale: "en-US", targetLocales: ["fr-FR"], stringIds: [key!.id] },
          },
        },
        { headers },
      );

    const translation = await create("translation");
    expect(translation.status).toBe(429);
    await expect(translation.json()).resolves.toMatchObject({
      error: "organization_job_budget_exceeded",
    });
    expect((await create("proofread")).status).toBe(201);
    expect(enqueueJob).not.toHaveBeenCalled();
  });
});

describe("workspace job update", () => {
  it("updates native job title, description, and owner", async () => {
    const { identity, organization, project, user } =
      await projectFixture.createStoredProjectFixture();
    const headers = await projectFixture.authHeadersFor(identity);
    const [job] = await insertNativeJob({
      organizationId: organization.id,
      projectId: project.id,
      createdByUserId: user.id,
    });

    const response = await client.api.orgs[":organizationSlug"].jobs[":jobId"].$patch(
      {
        param: {
          organizationSlug: identity.organization.slug ?? "missing-slug",
          jobId: job.id,
        },
        json: {
          title: "Updated launch copy",
          description: "Please prioritize EU locales",
          ownerWorkosUserId: identity.user.workosUserId,
        },
      },
      { headers },
    );

    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      job: {
        ownerUserId: string | null;
        inputPayload: { metadata?: { title?: string; description?: string } };
      };
    };
    expect(body.job.ownerUserId).toBe(user.id);
    expect(body.job.inputPayload.metadata).toMatchObject({
      title: "Updated launch copy",
      description: "Please prioritize EU locales",
    });
    expect(enqueueJobUpdatedActivityMock).toHaveBeenCalledWith({
      actorCredentialId: null,
      actorKind: "user",
      actorUserId: user.id,
      changedFields: ["title", "description", "owner"],
      jobId: job.id,
      kind: "translation",
      organizationId: organization.id,
      projectId: project.id,
    });
  });

  it("persists and clears a native job due date", async () => {
    const { identity, organization, project, user } =
      await projectFixture.createStoredProjectFixture();
    const headers = await projectFixture.authHeadersFor(identity);
    const [job] = await insertNativeJob({
      organizationId: organization.id,
      projectId: project.id,
      createdByUserId: user.id,
    });

    const dueAt = "2026-05-01T17:00:00.000Z";
    const setDue = await client.api.orgs[":organizationSlug"].jobs[":jobId"].$patch(
      {
        param: {
          organizationSlug: identity.organization.slug ?? "missing-slug",
          jobId: job.id,
        },
        json: { dueAt },
      },
      { headers },
    );

    expect(setDue.status).toBe(200);
    const setBody = (await setDue.json()) as { job: { dueAt: string | null } };
    expect(setBody.job.dueAt).toBe(dueAt);

    const [stored] = await db
      .select({ dueAt: schema.jobs.dueAt })
      .from(schema.jobs)
      .where(eq(schema.jobs.id, job.id))
      .limit(1);
    expect(stored?.dueAt?.toISOString()).toBe(dueAt);

    const clearDue = await client.api.orgs[":organizationSlug"].jobs[":jobId"].$patch(
      {
        param: {
          organizationSlug: identity.organization.slug ?? "missing-slug",
          jobId: job.id,
        },
        json: { dueAt: null },
      },
      { headers },
    );

    expect(clearDue.status).toBe(200);
    const clearedBody = (await clearDue.json()) as { job: { dueAt: string | null } };
    expect(clearedBody.job.dueAt).toBeNull();
  });

  it("rejects a due date that is not an offset datetime", async () => {
    const { identity, organization, project, user } =
      await projectFixture.createStoredProjectFixture();
    const headers = await projectFixture.authHeadersFor(identity);
    const [job] = await insertNativeJob({
      organizationId: organization.id,
      projectId: project.id,
      createdByUserId: user.id,
    });

    const response = await client.api.orgs[":organizationSlug"].jobs[":jobId"].$patch(
      {
        param: {
          organizationSlug: identity.organization.slug ?? "missing-slug",
          jobId: job.id,
        },
        json: { dueAt: "2026-05-01" },
      },
      { headers },
    );

    expect(response.status).toBe(400);
  });

  it("unassigns a native job owner", async () => {
    const { identity, organization, project, user } =
      await projectFixture.createStoredProjectFixture();
    const headers = await projectFixture.authHeadersFor(identity);
    const [job] = await insertNativeJob({
      organizationId: organization.id,
      projectId: project.id,
      createdByUserId: user.id,
      ownerUserId: user.id,
    });

    const response = await client.api.orgs[":organizationSlug"].jobs[":jobId"].$patch(
      {
        param: {
          organizationSlug: identity.organization.slug ?? "missing-slug",
          jobId: job.id,
        },
        json: {
          ownerWorkosUserId: null,
        },
      },
      { headers },
    );

    expect(response.status).toBe(200);
    const body = (await response.json()) as { job: { ownerUserId: string | null } };
    expect(body.job.ownerUserId).toBeNull();
  });

  it("lets a translator change or cancel only the jobs they created", async () => {
    const { identity, organization, project, user } =
      await projectFixture.createStoredProjectFixture();
    if (!project.teamId) {
      throw new Error("expected project team");
    }
    const organizationSlug = identity.organization.slug ?? "missing-slug";
    const translator = projectFixture.createWorkosIdentityForOrganization(
      identity.organization,
      "translator",
    );
    const translatorHeaders = await projectFixture.authHeadersFor(translator);
    const translatorUserId = await projectFixture.getLocalUserId(translator.user.workosUserId);
    await db.insert(schema.teamMemberships).values({
      teamId: project.teamId,
      userId: translatorUserId,
      role: "member",
    });
    const [managersJob] = await insertNativeJob({
      organizationId: organization.id,
      projectId: project.id,
      createdByUserId: user.id,
      ownerUserId: translatorUserId,
    });
    const [ownJob] = await insertNativeJob({
      organizationId: organization.id,
      projectId: project.id,
      createdByUserId: translatorUserId,
    });

    const patch = (jobId: string) =>
      client.api.orgs[":organizationSlug"].jobs[":jobId"].$patch(
        {
          param: { organizationSlug, jobId },
          json: { dueAt: "2030-01-01T00:00:00.000Z" },
        },
        { headers: translatorHeaders },
      );
    const cancel = (jobId: string) =>
      client.api.orgs[":organizationSlug"].jobs[":jobId"].cancel.$post(
        { query: {}, param: { organizationSlug, jobId } },
        { headers: translatorHeaders },
      );

    expect((await patch(managersJob.id)).status).toBe(403);
    expect((await cancel(managersJob.id)).status).toBe(403);
    const [unchanged] = await db
      .select({ status: schema.jobs.status, ownerUserId: schema.jobs.ownerUserId })
      .from(schema.jobs)
      .where(eq(schema.jobs.id, managersJob.id));
    expect(unchanged).toEqual({ status: managersJob.status, ownerUserId: translatorUserId });

    expect((await patch(ownJob.id)).status).toBe(200);
    expect((await cancel(ownJob.id)).status).toBe(200);
  });

  it("rejects assignee updates for users without project access", async () => {
    const { identity, organization, project } = await projectFixture.createStoredProjectFixture();
    const headers = await projectFixture.authHeadersFor(identity);
    const outsider = projectFixture.createWorkosIdentityForOrganization(
      identity.organization,
      "translator",
    );
    await projectFixture.authHeadersFor(outsider);
    const [job] = await insertNativeJob({
      organizationId: organization.id,
      projectId: project.id,
    });

    const response = await client.api.orgs[":organizationSlug"].jobs[":jobId"].$patch(
      {
        param: {
          organizationSlug: identity.organization.slug ?? "missing-slug",
          jobId: job.id,
        },
        json: {
          ownerWorkosUserId: outsider.user.workosUserId,
        },
      },
      { headers },
    );

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({
      error: "assignee_not_assignable",
    });
  });

  it("rejects native updates for provider-backed jobs", async () => {
    const { identity, organization, project } = await projectFixture.createStoredProjectFixture();
    const headers = await projectFixture.authHeadersFor(identity);

    await upsertExternalTmsJobRecords({
      organizationId: organization.id,
      projectId: project.id,
      providerKind: "crowdin",
      externalProjectId: "crowdin-project",
      tasks: [
        {
          externalJobId: "provider-job-1",
          externalStatus: "todo",
          title: "Provider task",
          assignedUsers: [],
        },
      ],
    });

    const [providerJob] = await db
      .select({ id: schema.jobs.id })
      .from(schema.jobs)
      .innerJoin(schema.externalJobDetails, eq(schema.externalJobDetails.jobId, schema.jobs.id))
      .where(
        and(
          eq(schema.jobs.organizationId, organization.id),
          eq(schema.externalJobDetails.externalJobId, "provider-job-1"),
        ),
      )
      .limit(1);

    const response = await client.api.orgs[":organizationSlug"].jobs[":jobId"].$patch(
      {
        param: {
          organizationSlug: identity.organization.slug ?? "missing-slug",
          jobId: providerJob!.id,
        },
        json: { title: "Should not apply" },
      },
      { headers },
    );

    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toMatchObject({
      error: "provider_job_not_updatable",
    });
  });

  it("clears blank descriptions and preserves unrelated metadata on partial updates", async () => {
    const { identity, organization, project, user } =
      await projectFixture.createStoredProjectFixture();
    const headers = await projectFixture.authHeadersFor(identity);
    const [job] = await insertNativeJob({
      organizationId: organization.id,
      projectId: project.id,
      createdByUserId: user.id,
      inputPayload: {
        sourceText: "Hello",
        sourceLocale: "en-US",
        targetLocales: ["fr-FR"],
        metadata: {
          title: "Original title",
          description: "Keep until cleared",
          note: "retain-me",
        },
      },
    });

    const clearDescription = await client.api.orgs[":organizationSlug"].jobs[":jobId"].$patch(
      {
        param: {
          organizationSlug: identity.organization.slug ?? "missing-slug",
          jobId: job.id,
        },
        json: { description: "   " },
      },
      { headers },
    );

    expect(clearDescription.status).toBe(200);
    const clearedBody = (await clearDescription.json()) as {
      job: {
        inputPayload: { metadata?: Record<string, string> };
      };
    };
    expect(clearedBody.job.inputPayload.metadata).toEqual({
      title: "Original title",
      note: "retain-me",
    });

    const titleOnly = await client.api.orgs[":organizationSlug"].jobs[":jobId"].$patch(
      {
        param: {
          organizationSlug: identity.organization.slug ?? "missing-slug",
          jobId: job.id,
        },
        json: { title: "Retitled job" },
      },
      { headers },
    );

    expect(titleOnly.status).toBe(200);
    const titledBody = (await titleOnly.json()) as {
      job: {
        inputPayload: { metadata?: Record<string, string> };
      };
    };
    expect(titledBody.job.inputPayload.metadata).toEqual({
      title: "Retitled job",
      note: "retain-me",
    });
  });

  it("rejects owner updates when the job has no project", async () => {
    const { identity, organization, user } = await projectFixture.createStoredProjectFixture();
    const headers = await projectFixture.authHeadersFor(identity);
    const [job] = await insertNativeJob({
      organizationId: organization.id,
      projectId: null,
      createdByUserId: user.id,
    });

    const response = await client.api.orgs[":organizationSlug"].jobs[":jobId"].$patch(
      {
        param: {
          organizationSlug: identity.organization.slug ?? "missing-slug",
          jobId: job.id,
        },
        json: { ownerWorkosUserId: identity.user.workosUserId },
      },
      { headers },
    );

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({
      error: "project_required",
    });
  });
});

describe("workspace job agent AI gates", () => {
  const enqueueJob = vi.fn(async (event: TranslationJobEventData) => ({
    ids: [event.jobId],
  }));
  const enqueueProviderAgentTranslation = vi.fn(async () => ({
    ids: ["agent-translation-run"],
  }));
  const enqueueProviderAgentQa = vi.fn(async () => ({
    ids: ["agent-qa-run"],
  }));
  const agentApp = createApp({
    jobQueue: {
      enqueue: enqueueJob,
    },
    providerAgentTranslationQueue: {
      enqueue: enqueueProviderAgentTranslation,
    },
    providerAgentQaQueue: {
      enqueue: enqueueProviderAgentQa,
    },
  });
  const agentClient = testClient<AppType>(agentApp);
  const startAgentRun = async (
    identity: { user: { workosUserId: string } },
    organizationId: string,
    jobId: string,
    action: string,
  ) =>
    postGoSvcJobAction(agentApp, "agent_run_create", {
      organizationId,
      userId: await agentFixture.getLocalUserId(identity.user.workosUserId),
      jobId,
      action,
    });
  const agentFixture = createProjectTestFixture();

  afterEach(async () => {
    vi.clearAllMocks();
    ensureAiFeaturesAllowedMock.mockResolvedValue(ok(undefined));
    await agentFixture.cleanup();
  });

  it("rejects translate_with_agent when AI features are not allowed", async () => {
    ensureAiFeaturesAllowedMock.mockResolvedValue(
      err({
        code: AI_FEATURES_REQUIRED_CODE,
        message: AI_FEATURES_REQUIRED_MESSAGE,
      }),
    );
    const { identity, organization } = await agentFixture.createStoredProjectFixture();
    await agentFixture.authHeadersFor(identity);
    const response = await startAgentRun(
      identity,
      organization.id,
      `job_${randomUUID()}`,
      "translate_with_agent",
    );

    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toMatchObject({
      error: AI_FEATURES_REQUIRED_CODE,
      message: AI_FEATURES_REQUIRED_MESSAGE,
    });
    expect(ensureAiFeaturesAllowedMock).toHaveBeenCalledWith({
      organizationId: organization.id,
    });
    expect(enqueueProviderAgentTranslation).not.toHaveBeenCalled();

    const agentRuns = await db
      .select({ id: schema.agentRuns.id })
      .from(schema.agentRuns)
      .where(eq(schema.agentRuns.organizationId, organization.id));
    expect(agentRuns).toEqual([]);
  });

  it("does not require AI features for non-translate provider agent actions", async () => {
    ensureAiFeaturesAllowedMock.mockResolvedValue(
      err({
        code: AI_FEATURES_REQUIRED_CODE,
        message: AI_FEATURES_REQUIRED_MESSAGE,
      }),
    );
    const { identity, organization } = await agentFixture.createStoredProjectFixture();
    await agentFixture.authHeadersFor(identity);
    const response = await startAgentRun(
      identity,
      organization.id,
      `job_${randomUUID()}`,
      "review_with_agent",
    );

    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toMatchObject({
      error: "job_not_found",
    });
    expect(ensureAiFeaturesAllowedMock).not.toHaveBeenCalled();
    expect(enqueueProviderAgentQa).not.toHaveBeenCalled();
  });

  it("enqueues translate_with_agent when AI features are allowed", async () => {
    const { identity, organization, project } = await agentFixture.createStoredProjectFixture();
    await agentFixture.authHeadersFor(identity);

    await upsertExternalTmsJobRecords({
      organizationId: organization.id,
      projectId: project.id,
      providerKind: "crowdin",
      externalProjectId: "crowdin-agent-ai-gate",
      tasks: [
        {
          externalJobId: "provider-agent-translate-job",
          externalStatus: "in_progress",
          title: "Provider translate task",
          assignedUsers: [],
        },
      ],
    });

    const [providerJob] = await db
      .select({ id: schema.jobs.id })
      .from(schema.jobs)
      .innerJoin(schema.externalJobDetails, eq(schema.externalJobDetails.jobId, schema.jobs.id))
      .where(
        and(
          eq(schema.jobs.organizationId, organization.id),
          eq(schema.externalJobDetails.externalJobId, "provider-agent-translate-job"),
        ),
      )
      .limit(1);

    expect(providerJob).toBeDefined();

    const response = await startAgentRun(
      identity,
      organization.id,
      providerJob!.id,
      "translate_with_agent",
    );

    expect(response.status).toBe(201);
    await expect(response.json()).resolves.toMatchObject({
      result: {
        agentRun: {
          kind: "translate",
          status: "queued",
        },
      },
    });
    expect(ensureAiFeaturesAllowedMock).toHaveBeenCalledWith({
      organizationId: organization.id,
    });
    expect(enqueueProviderAgentTranslation).toHaveBeenCalledTimes(1);
  });

  it("rejects retry when the AI credit is used up and leaves the job failed", async () => {
    ensureAiFeaturesAllowedMock.mockResolvedValue(
      err({
        code: AI_CREDIT_EXHAUSTED_CODE,
        message: AI_CREDIT_EXHAUSTED_MESSAGE,
      }),
    );
    const { identity, organization, project, user } =
      await agentFixture.createStoredProjectFixture();
    const headers = await agentFixture.authHeadersFor(identity);

    const [job] = await insertNativeJob({
      organizationId: organization.id,
      projectId: project.id,
      createdByUserId: user.id,
      status: "failed",
    });
    await db.insert(schema.translationJobDetails).values({
      jobId: job.id,
      type: "string",
    });

    const response = await agentClient.api.orgs[":organizationSlug"].jobs[":jobId"].retry.$post(
      {
        param: {
          organizationSlug: identity.organization.slug ?? "missing-slug",
          jobId: job.id,
        },
      },
      { headers },
    );

    expect(response.status).toBe(402);
    await expect(response.json()).resolves.toMatchObject({
      error: AI_CREDIT_EXHAUSTED_CODE,
      message: AI_CREDIT_EXHAUSTED_MESSAGE,
    });
    expect(ensureAiFeaturesAllowedMock).toHaveBeenCalledWith({
      organizationId: organization.id,
    });
    expect(enqueueJob).not.toHaveBeenCalled();

    const [persisted] = await db
      .select({ status: schema.jobs.status })
      .from(schema.jobs)
      .where(eq(schema.jobs.id, job.id))
      .limit(1);
    expect(persisted?.status).toBe("failed");
  });
});

describe("bulk cancel through the job action bridge", () => {
  // go-svc serves POST /v1/orgs/{slug}/jobs/bulk; it cancels through this app, which records the
  // cancel's events and Reports progress.
  it("cancels open jobs and leaves finished ones", async () => {
    const { organization, project } = await projectFixture.createStoredProjectFixture();
    const [open] = await insertNativeJob({
      organizationId: organization.id,
      projectId: project.id,
    });
    const [finished] = await insertNativeJob({
      organizationId: organization.id,
      projectId: project.id,
      status: "succeeded",
    });

    const response = await postGoSvcJobAction(app, "jobs_bulk_cancel", {
      organizationId: organization.id,
      userId: randomUUID(),
      jobIds: [open.id, finished.id, "job_missing"],
    });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      result: {
        jobs: [
          { id: open.id, outcome: "cancelled" },
          { id: finished.id, outcome: "failed", error: "job_action_unavailable" },
          { id: "job_missing", outcome: "failed", error: "job_not_found" },
        ],
      },
    });
    const [stored] = await db
      .select({ status: schema.jobs.status })
      .from(schema.jobs)
      .where(eq(schema.jobs.id, open.id));
    expect(stored?.status).toBe("cancelled");
  });
});

describe("the job action bridge", () => {
  it("needs the workspace and person, and a known action", async () => {
    const missing = await postGoSvcJobAction(app, "task_auto_assign", { jobId: "job_1" });
    expect(missing.status).toBe(400);
    expect((await missing.json()).error).toBe("invalid_request_body");

    const unknown = await postGoSvcJobAction(app, "do_everything", {
      organizationId: randomUUID(),
      userId: randomUUID(),
    });
    expect(unknown.status).toBe(400);
    expect((await unknown.json()).error).toBe("unknown_job_action");
  });

  it("gives nobody a job that is no auto task", async () => {
    const { organization, project } = await projectFixture.createStoredProjectFixture();
    const [job] = await insertNativeJob({ organizationId: organization.id, projectId: project.id });

    for (const leaveOutReleasers of [false, true]) {
      const response = await postGoSvcJobAction(app, "task_auto_assign", {
        organizationId: organization.id,
        userId: randomUUID(),
        jobId: job.id,
        leaveOutReleasers,
      });
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ result: { ownerUserId: null } });
    }
  });

  it("writes back nothing for a job that is not on a TMS", async () => {
    const { organization, project } = await projectFixture.createStoredProjectFixture();
    const [job] = await insertNativeJob({ organizationId: organization.id, projectId: project.id });

    const response = await postGoSvcJobAction(app, "agent_run_auto_write_back", {
      organizationId: organization.id,
      userId: randomUUID(),
      jobId: job.id,
      agentRunId: randomUUID(),
    });
    expect(response.status).toBe(404);
    expect((await response.json()).error).toBe("job_not_found");
  });
});
