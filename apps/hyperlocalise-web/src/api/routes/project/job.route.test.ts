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
import { WORKSPACE_LARA_TRANSLATION_FLAG } from "@/lib/flags/workos-flag-entities";
import {
  GO_SVC_SERVICE_TOKEN_HEADER,
  mintGoSvcServiceToken,
} from "@/lib/go-svc/go-svc-service-token";
import { initialPreferences } from "@/lib/providers/shared/model-preferences";
import { upsertExternalTmsJobRecords } from "@/lib/projects/external-tms/external-tms-sync-service";
import { defaultRepositorySourceFileImportSettings } from "@/lib/projects/files/source-file-import-settings-schema";
import type { TranslationJobEventData } from "@/lib/workflow/types";
import { err, ok } from "@/lib/primitives/result/results";
import { AI_FEATURES_REQUIRED_CODE, AI_FEATURES_REQUIRED_MESSAGE } from "@/lib/billing/ai-features";

import { ensureTeamMembership } from "@/lib/teams/default-workspace-team";

import { createProjectTestFixture } from "./project.fixture";
import { insertStoredSourceFile } from "../public-jobs/public-jobs.fixture";

/**
 * Cancelling jobs, and starting the workflow of work go-svc recorded, are asked for by go-svc, which
 * checks access first, through the job action bridge (`go-svc-job-actions.ts`).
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

const {
  enqueueJobCancelledActivityMock,
  enqueueJobCompletedActivityMock,
  enqueueJobCreatedActivityMock,
  enqueueJobFailedActivityMock,
  enqueueJobUpdatedActivityMock,
  ensureAiFeaturesAllowedMock,
  resolveApiAuthContextFromSessionMock,
  startTaskAnalysisMock,
} = vi.hoisted(() => ({
  enqueueJobCancelledActivityMock: vi.fn(),
  enqueueJobCompletedActivityMock: vi.fn(),
  enqueueJobCreatedActivityMock: vi.fn(),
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

const laraFlag = vi.hoisted(() => ({ enabled: false }));

vi.mock("@/api/middleware/workspace-feature-flag", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/api/middleware/workspace-feature-flag")>();
  return {
    ...actual,
    isWorkspaceFeatureFlagEnabled: async (
      ...args: Parameters<typeof actual.isWorkspaceFeatureFlagEnabled>
    ) =>
      args[0].key === WORKSPACE_LARA_TRANSLATION_FLAG
        ? laraFlag.enabled
        : actual.isWorkspaceFeatureFlagEnabled(...args),
  };
});

vi.mock("@/lib/reporting/task-analysis-start", () => ({
  startTaskAnalysis: startTaskAnalysisMock,
}));

vi.mock("@/lib/activity-log/job-automation-events", async (importOriginal) => ({
  enqueueJobCancelledActivity: enqueueJobCancelledActivityMock,
  enqueueJobCompletedActivity: enqueueJobCompletedActivityMock,
  enqueueJobCreatedActivity: enqueueJobCreatedActivityMock,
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
  laraFlag.enabled = false;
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
          assignToAgent: true,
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
      projectId: project.id,
      modelSource: "managed",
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

    await db
      .update(schema.projects)
      .set({ isActive: false })
      .where(eq(schema.projects.id, project.id));
    const archived = await request([keyRows[0]!.id]);
    expect(archived.status).toBe(409);
    await expect(archived.json()).resolves.toMatchObject({ error: "project_archived" });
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

  it("leaves strings an open task has out of a job of what is left, and takes rejected ones", async () => {
    const { identity, organization, project } = await createFixture.createStoredProjectFixture();
    const headers = await createFixture.authHeadersFor(identity);
    const scope = { organizationId: organization.id, projectId: project.id };
    await db
      .update(schema.projects)
      .set({ targetLocales: ["fr-FR", "de-DE"] })
      .where(eq(schema.projects.id, project.id));
    const storedFile = await insertStoredSourceFile({
      ...scope,
      filename: "en.json",
      contentType: "application/json",
    });
    const [sourceFile] = await db
      .insert(schema.repositorySourceFiles)
      .values({ ...scope, sourcePath: "en.json" })
      .returning({ id: schema.repositorySourceFiles.id });
    await db.insert(schema.repositorySourceFileVersions).values({
      ...scope,
      repositorySourceFileId: sourceFile!.id,
      sourcePath: "en.json",
      storedFileId: storedFile.id,
    });
    const addString = async (key: string, sourceText = key, rejected = false) => {
      const [row] = await db
        .insert(schema.projectTranslationKeys)
        .values({
          ...scope,
          repositorySourceFileId: sourceFile!.id,
          key,
          sourceText,
          normalizedSourceText: sourceText,
        })
        .returning({ id: schema.projectTranslationKeys.id });
      if (rejected) {
        await db.insert(schema.projectTranslations).values({
          ...scope,
          translationKeyId: row!.id,
          targetLocale: "fr-FR",
          text: "non",
          status: "rejected",
        });
      }
      return row!.id;
    };
    const create = (targetLocales: string[]) =>
      createClient.api.orgs[":organizationSlug"].projects[":projectId"].jobs.$post(
        {
          param: {
            organizationSlug: identity.organization.slug ?? "missing-slug",
            projectId: project.id,
          },
          json: {
            type: "keys",
            kind: "translation",
            assignToAgent: false,
            title: "Left to do",
            keysInput: {
              sourceLocale: "en-US",
              targetLocales,
              sourceFileIds: [storedFile.id],
              needing: "translation",
            },
          },
        },
        { headers },
      );
    const created = async (response: Response) => {
      expect(response.status).toBe(201);
      const body = (await response.json()) as { job: { id: string }; skippedStringCount: number };
      const rows = await db
        .select({ id: schema.translationJobKeys.translationKeyId })
        .from(schema.translationJobKeys)
        .where(eq(schema.translationJobKeys.jobId, body.job.id));
      return {
        jobId: body.job.id,
        ids: rows.map(({ id }) => id).toSorted(),
        skipped: body.skippedStringCount,
      };
    };

    const missing = await addString("missing");
    const rejected = await addString("rejected", "rejected", true);
    // Markup is no work, in the dialog's counts or in the job.
    await addString("fence", ":::");
    expect(await created(await create(["fr-FR"]))).toMatchObject({
      ids: [missing, rejected].toSorted(),
      skipped: 0,
    });

    // Nothing but the open task's strings: refused, as before.
    expect((await create(["fr-FR"])).status).toBe(409);

    const later = await addString("later");
    // The first strings still need German, which no task has: they are not dropped in silence.
    expect((await create(["fr-FR", "de-DE"])).status).toBe(409);
    const second = await created(await create(["fr-FR"]));
    expect(second).toMatchObject({ ids: [later], skipped: 2 });

    // Its review opens when it ends, so it leaves out what the first task may still be translating,
    // and keeps a draft that no task has.
    const draft = await addString("draft");
    await db.insert(schema.projectTranslations).values({
      ...scope,
      translationKeyId: draft,
      targetLocale: "fr-FR",
      text: "brouillon",
      status: "needs_review",
    });
    const review = (targetLocales: string[]) =>
      createClient.api.orgs[":organizationSlug"].projects[":projectId"].jobs.$post(
        {
          param: {
            organizationSlug: identity.organization.slug ?? "missing-slug",
            projectId: project.id,
          },
          json: {
            type: "keys",
            kind: "proofread",
            title: "Review",
            afterJobId: second.jobId,
            keysInput: {
              sourceLocale: "en-US",
              targetLocales,
              sourceFileIds: [storedFile.id],
              needing: "approval",
            },
          },
        },
        { headers },
      );
    // The first task's strings still need a German review, which no other task covers.
    const reviewed = await created(await review(["fr-FR", "de-DE"]));
    expect(reviewed.ids).toEqual([missing, rejected, later, draft].toSorted());
    await db.delete(schema.jobs).where(eq(schema.jobs.id, reviewed.jobId));

    expect(await created(await review(["fr-FR"]))).toMatchObject({
      ids: [later, draft].toSorted(),
      skipped: 0,
    });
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

  it("creates a key job from the strings that source file versions changed", async () => {
    const { identity, organization, project } = await createFixture.createStoredProjectFixture();
    const headers = await createFixture.authHeadersFor(identity);
    const scope = { organizationId: organization.id, projectId: project.id };
    const storedFile = await insertStoredSourceFile({
      ...scope,
      filename: "en.json",
      contentType: "application/json",
    });
    const [file] = await db
      .insert(schema.repositorySourceFiles)
      .values({ ...scope, sourcePath: "en.json" })
      .returning({ id: schema.repositorySourceFiles.id });
    const [first, second] = await db
      .insert(schema.repositorySourceFileVersions)
      .values(
        [1, 2].map(() => ({
          ...scope,
          repositorySourceFileId: file!.id,
          sourcePath: "en.json",
          storedFileId: storedFile.id,
        })),
      )
      .returning({ id: schema.repositorySourceFileVersions.id });
    const [, changed] = await db
      .insert(schema.projectTranslationKeys)
      .values(
        [
          { key: "old", sourceChangedVersionId: first!.id },
          { key: "changed", sourceChangedVersionId: second!.id },
          { key: "hidden", sourceChangedVersionId: second!.id, isHidden: true },
        ].map((row) => ({
          ...scope,
          ...row,
          repositorySourceFileId: file!.id,
          sourceText: row.key,
          normalizedSourceText: row.key,
        })),
      )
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
          title: "Changes",
          keysInput: {
            sourceLocale: "en-US",
            targetLocales: ["fr-FR"],
            sourceVersionIds: [second!.id],
          },
        },
      },
      { headers },
    );
    expect(response.status).toBe(201);
    const body = (await response.json()) as { job: { id: string } };
    const rows = await db
      .select({ id: schema.translationJobKeys.translationKeyId })
      .from(schema.translationJobKeys)
      .where(eq(schema.translationJobKeys.jobId, body.job.id));
    expect(rows).toEqual([{ id: changed!.id }]);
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

    const translation = await create({
      kind: "translation",
      assignToAgent: true,
      estimatedAiCostUsd: 1.86,
    });
    expect(translation.status).toBe(201);
    const translationJob = ((await translation.json()) as { job: { id: string } }).job;
    const [estimated] = await db
      .select({ usd: schema.jobs.estimatedAiCostUsd })
      .from(schema.jobs)
      .where(eq(schema.jobs.id, translationJob.id));
    expect(Number(estimated?.usd)).toBe(1.86);

    const review = await create({ kind: "proofread", afterJobId: translationJob.id });
    expect(review.status).toBe(201);
    const reviewJob = ((await review.json()) as { job: { id: string } }).job;
    const [stored] = await db
      .select({ status: schema.jobs.status, afterJobId: schema.jobs.afterJobId })
      .from(schema.jobs)
      .where(eq(schema.jobs.id, reviewJob.id));
    expect(stored).toEqual({ status: "queued", afterJobId: translationJob.id });

    const translateAfter = await create({
      kind: "translation",
      assignToAgent: false,
      afterJobId: translationJob.id,
    });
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
          assignToAgent: true,
          model: { source: "managed", provider: "openai", id: "gpt-6-astra" },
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
    expect(stored?.inputPayload).toMatchObject({
      overwriteUnapproved: true,
      metadata: { modelSource: "managed", modelProvider: "openai", modelId: "gpt-6-astra" },
    });
    const reserved = await db
      .select({ operationKey: schema.usageEvents.operationKey })
      .from(schema.usageEvents)
      .where(eq(schema.usageEvents.operationKey, `job:${body.job.id}:translation_jobs`));
    expect(reserved).toHaveLength(1);
  });

  it("pins the workspace's model of each language, unless the job names one", async () => {
    const { identity, organization, project } = await createFixture.createStoredProjectFixture();
    const headers = await createFixture.authHeadersFor(identity);
    const sourceFile = await insertStoredSourceFile({
      organizationId: organization.id,
      projectId: project.id,
      filename: "messages.json",
      contentType: "application/json",
    });
    await db
      .update(schema.projects)
      .set({ targetLocales: ["fr-FR", "ja-JP"] })
      .where(eq(schema.projects.id, project.id));
    const luna = { source: "managed", provider: "openai", id: "gpt-6-luna" } as const;
    const claude = { source: "managed", provider: "anthropic", id: "claude-sonnet-4-6" } as const;
    await db.insert(schema.organizationModelPreferences).values({
      organizationId: organization.id,
      preferences: { ...initialPreferences(luna), translationByLocale: { ja: claude } },
    });
    const pinned = async (model?: typeof luna) => {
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
            assignToAgent: true,
            model,
            fileInput: {
              sourceFileId: sourceFile.id,
              fileFormat: "json",
              sourceLocale: "en-US",
              targetLocales: ["fr-FR", "ja-JP"],
            },
          },
        },
        { headers },
      );
      expect(response.status).toBe(201);
      const { job } = (await response.json()) as { job: { id: string } };
      const [stored] = await db
        .select({ inputPayload: schema.jobs.inputPayload })
        .from(schema.jobs)
        .where(eq(schema.jobs.id, job.id));
      return (stored!.inputPayload as { metadata: Record<string, string> }).metadata;
    };

    const mixed = await pinned();
    expect(mixed.modelId).toBe("gpt-6-luna");
    expect(JSON.parse(mixed.languageModels!)).toEqual([
      { model: luna, locales: ["fr-FR"] },
      { model: claude, locales: ["ja-JP"] },
    ]);
    const single = await pinned(luna);
    expect(single).toMatchObject({ modelProvider: "openai", modelId: "gpt-6-luna" });
    expect(single).not.toHaveProperty("languageModels");
  });

  it("creates a job for a machine translation engine only while the workspace has its key", async () => {
    const { identity, organization, project } = await createFixture.createStoredProjectFixture();
    const headers = await createFixture.authHeadersFor(identity);
    const sourceFile = await insertStoredSourceFile({
      organizationId: organization.id,
      projectId: project.id,
      filename: "messages.json",
      contentType: "application/json",
    });
    const create = () =>
      createClient.api.orgs[":organizationSlug"].projects[":projectId"].jobs.$post(
        {
          param: {
            organizationSlug: identity.organization.slug ?? "missing-slug",
            projectId: project.id,
          },
          json: {
            type: "file",
            assignToAgent: true,
            model: { source: "byok", provider: "google_translate", id: "google-translate" },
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

    const withoutKey = await create();
    expect(withoutKey.status).toBe(400);
    await expect(withoutKey.json()).resolves.toMatchObject({
      error: "translation_model_key_missing",
    });

    // Creating the job only asks whether there is a key, and never reads it.
    await db.insert(schema.organizationMachineTranslationCredentials).values({
      organizationId: organization.id,
      provider: "google_translate",
      maskedApiKeySuffix: "••••test",
      encryptionAlgorithm: "aes-256-gcm",
      ciphertext: "ciphertext",
      iv: "iv",
      authTag: "tag",
      lastValidatedAt: new Date(),
    });
    expect((await create()).status).toBe(201);
  });

  it("pins Lara on a job, and refuses the job when no AI credit is left", async () => {
    const { identity, organization, project } = await createFixture.createStoredProjectFixture();
    const headers = await createFixture.authHeadersFor(identity);
    const sourceFile = await insertStoredSourceFile({
      organizationId: organization.id,
      projectId: project.id,
      filename: "messages.json",
      contentType: "application/json",
    });
    const create = () =>
      createClient.api.orgs[":organizationSlug"].projects[":projectId"].jobs.$post(
        {
          param: {
            organizationSlug: identity.organization.slug ?? "missing-slug",
            projectId: project.id,
          },
          json: {
            type: "file",
            assignToAgent: true,
            model: { source: "managed", provider: "lara", id: "lara" },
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

    const unavailable = await create();
    expect(unavailable.status).toBe(403);
    await expect(unavailable.json()).resolves.toMatchObject({
      error: "machine_translation_unavailable",
    });

    laraFlag.enabled = true;
    const response = await create();
    expect(response.status).toBe(201);
    const body = (await response.json()) as { job: { id: string } };
    const [stored] = await db
      .select({ inputPayload: schema.jobs.inputPayload })
      .from(schema.jobs)
      .where(eq(schema.jobs.id, body.job.id));
    expect(stored?.inputPayload).toMatchObject({
      metadata: { modelSource: "managed", modelProvider: "lara", modelId: "lara" },
    });

    ensureAiFeaturesAllowedMock.mockResolvedValueOnce(
      err({ code: "ai_credit_exhausted", message: "No AI credit left." }),
    );
    expect((await create()).status).toBe(402);
    expect(ensureAiFeaturesAllowedMock).toHaveBeenLastCalledWith({
      organizationId: organization.id,
      projectId: project.id,
      modelSource: "managed",
    });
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
          assignToAgent: true,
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
      .select({ inputPayload: schema.jobs.inputPayload, assigneeType: schema.jobs.assigneeType })
      .from(schema.jobs)
      .where(eq(schema.jobs.id, body.job.id))
      .limit(1);

    expect(job?.inputPayload).toMatchObject({
      sourceFileId: sourceFile.id,
      metadata: { modelSource: "managed", modelProvider: "openai", modelId: "gpt-6-luna" },
    });
    // A translation given to the agent is the agent's.
    expect(job?.assigneeType).toBe("agent");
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

  it("refuses to translate a workbook into a language that has no column to write to", async () => {
    const { identity, organization, project } = await createFixture.createStoredProjectFixture();
    const headers = await createFixture.authHeadersFor(identity);
    const sourceFile = await insertStoredSourceFile({
      organizationId: organization.id,
      projectId: project.id,
      filename: "copy.xlsx",
      contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      sourceKind: "repository_file",
      metadata: { sourcePath: "content/copy.xlsx" },
    });
    await db.insert(schema.repositorySourceFiles).values({
      organizationId: organization.id,
      projectId: project.id,
      sourcePath: "content/copy.xlsx",
      importSettings: {
        ...defaultRepositorySourceFileImportSettings(),
        excel: { firstLineContainsHeader: false, columns: { source: 0, context: 1 } },
      },
    });
    const createJob = (job: { assignToAgent?: boolean; kind?: "proofread" }) =>
      createClient.api.orgs[":organizationSlug"].projects[":projectId"].jobs.$post(
        {
          param: {
            organizationSlug: identity.organization.slug ?? "missing-slug",
            projectId: project.id,
          },
          json: {
            type: "file",
            ...job,
            fileInput: {
              sourceFileId: sourceFile.id,
              fileFormat: "xlsx",
              sourceLocale: "en-US",
              targetLocales: ["fr-FR"],
            },
          },
        },
        { headers },
      );

    for (const job of [{ assignToAgent: true }, {}]) {
      const refused = await createJob(job);
      expect(refused.status).toBe(400);
      await expect(refused.json()).resolves.toMatchObject({
        error: "excel_target_column_missing",
        message:
          "Set a target column for fr-FR in the file's Import filters, then run the job again.",
      });
    }
    expect(await db.$count(schema.jobs, eq(schema.jobs.organizationId, organization.id))).toBe(0);
    expect(enqueueJob).not.toHaveBeenCalled();

    // A proofread writes no workbook.
    expect((await createJob({ kind: "proofread" })).status).toBe(201);
  });

  it("makes a translation not given to the agent a translate task for people", async () => {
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

    const agentAndPerson = await create({
      assignToAgent: true,
      ownerWorkosUserId: identity.user.workosUserId,
    });
    expect(agentAndPerson.status).toBe(400);
    await expect(agentAndPerson.json()).resolves.toMatchObject({ error: "invalid_job_assignees" });

    const proofreadForAgent = await create({ kind: "proofread", assignToAgent: true });
    expect(proofreadForAgent.status).toBe(400);
    await expect(proofreadForAgent.json()).resolves.toMatchObject({
      error: "invalid_job_assignees",
    });

    // Without the agent nobody is assigned: the translation waits for people.
    const open = await create({});
    expect(open.status).toBe(201);
    const openJob = ((await open.json()) as { job: { id: string } }).job;
    const [stored] = await db
      .select({
        kind: schema.jobs.kind,
        status: schema.jobs.status,
        assigneeType: schema.jobs.assigneeType,
        ownerUserId: schema.jobs.ownerUserId,
        inputPayload: schema.jobs.inputPayload,
      })
      .from(schema.jobs)
      .where(eq(schema.jobs.id, openJob.id));
    expect(stored).toMatchObject({
      kind: "translation",
      status: "waiting_for_review",
      assigneeType: null,
      ownerUserId: null,
      inputPayload: { metadata: { workflowTaskStep: "translate" } },
    });
    expect(enqueueJob).not.toHaveBeenCalled();
    expect(ensureAiFeaturesAllowedMock).not.toHaveBeenCalled();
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
            assignToAgent: true,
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
          assignToAgent: true,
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
          assignToAgent: true,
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
          assignToAgent: true,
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
          assignToAgent: true,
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
          assignToAgent: true,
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
          assignToAgent: true,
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
            ...(kind === "translation" ? { assignToAgent: true } : {}),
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

    // The job's Activity lists each change and who made it.
    const readDetailEvents = () =>
      db
        .select({ actorUserId: schema.jobEvents.actorUserId, payload: schema.jobEvents.payload })
        .from(schema.jobEvents)
        .where(
          and(eq(schema.jobEvents.jobId, job.id), eq(schema.jobEvents.type, "job_details_changed")),
        );
    const events = await readDetailEvents();
    expect(events).toEqual(
      expect.arrayContaining([
        {
          actorUserId: user.id,
          payload: { field: "title", from: null, to: "Updated launch copy" },
        },
        { actorUserId: user.id, payload: { field: "description" } },
        {
          actorUserId: user.id,
          payload: { field: "assignee", from: null, to: { kind: "user", userId: user.id } },
        },
      ]),
    );

    // Saving the same title again changes nothing, so Activity gets no new row.
    const unchanged = await client.api.orgs[":organizationSlug"].jobs[":jobId"].$patch(
      {
        param: {
          organizationSlug: identity.organization.slug ?? "missing-slug",
          jobId: job.id,
        },
        json: { title: "Updated launch copy" },
      },
      { headers },
    );
    expect(unchanged.status).toBe(200);
    expect(await readDetailEvents()).toHaveLength(events.length);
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

    const changes = await db
      .select({ payload: schema.jobEvents.payload })
      .from(schema.jobEvents)
      .where(eq(schema.jobEvents.jobId, job.id))
      .orderBy(schema.jobEvents.createdAt);
    expect(changes.map(({ payload }) => payload)).toEqual([
      { field: "due_date", from: null, to: dueAt },
      { field: "due_date", from: dueAt, to: null },
    ]);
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

  it("lets a translator change only the jobs they created", async () => {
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

    expect((await patch(managersJob.id)).status).toBe(403);
    const [unchanged] = await db
      .select({ status: schema.jobs.status, ownerUserId: schema.jobs.ownerUserId })
      .from(schema.jobs)
      .where(eq(schema.jobs.id, managersJob.id));
    expect(unchanged).toEqual({ status: managersJob.status, ownerUserId: translatorUserId });

    expect((await patch(ownJob.id)).status).toBe(200);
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

  it("counts a selected job that an earlier one's cascade cancelled as cancelled", async () => {
    const { organization, project } = await projectFixture.createStoredProjectFixture();
    const [first] = await insertNativeJob({
      organizationId: organization.id,
      projectId: project.id,
    });
    const [second] = await insertNativeJob({
      organizationId: organization.id,
      projectId: project.id,
    });
    await db.update(schema.jobs).set({ afterJobId: first.id }).where(eq(schema.jobs.id, second.id));

    const response = await postGoSvcJobAction(app, "jobs_bulk_cancel", {
      organizationId: organization.id,
      userId: randomUUID(),
      jobIds: [first.id, second.id],
      cascade: true,
    });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      result: {
        jobs: [
          { id: first.id, outcome: "cancelled", cancelledLaterJobIds: [second.id] },
          { id: second.id, outcome: "cancelled", cancelledLaterJobIds: [] },
        ],
      },
    });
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
});

describe("starting the workflow of work go-svc recorded", () => {
  const enqueueJob = vi.fn(async (event: TranslationJobEventData) => ({ ids: [event.jobId] }));
  const enqueueQa = vi.fn(async () => ({ ids: ["qa_run"] }));
  const startApp = createApp({
    jobQueue: { enqueue: enqueueJob },
    translationQaScanQueue: { enqueue: enqueueQa },
  });

  async function setUpJob(status: "queued" | "running" = "queued") {
    const { organization, project } = await projectFixture.createStoredProjectFixture();
    const [job] = await insertNativeJob({
      organizationId: organization.id,
      projectId: project.id,
      status,
    });
    await db.insert(schema.translationJobDetails).values({ jobId: job.id, type: "file" });
    const payload = {
      organizationId: organization.id,
      userId: randomUUID(),
      projectId: project.id,
    };
    return { organization, project, job, payload };
  }

  afterEach(() => {
    enqueueJob.mockClear();
    enqueueQa.mockClear();
  });

  it("starts a queued translation job of the workspace", async () => {
    const { project, job, payload } = await setUpJob();
    const response = await postGoSvcJobAction(startApp, "translation_job_start", {
      ...payload,
      jobId: job.id,
      created: true,
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ result: { started: true } });
    expect(enqueueJob).toHaveBeenCalledExactlyOnceWith({
      kind: "translation",
      jobId: job.id,
      projectId: project.id,
      type: "file",
    });

    const elsewhere = await postGoSvcJobAction(startApp, "translation_job_start", {
      ...payload,
      organizationId: randomUUID(),
      jobId: job.id,
    });
    expect(elsewhere.status).toBe(404);
    expect(enqueueJob).toHaveBeenCalledTimes(1);
  });

  it("starts a retry of the languages left with only those", async () => {
    const { job, payload } = await setUpJob();
    const response = await postGoSvcJobAction(startApp, "translation_job_start", {
      ...payload,
      jobId: job.id,
      targetLocales: ["de-DE"],
    });
    expect(response.status).toBe(200);
    expect(enqueueJob).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ jobId: job.id, targetLocales: ["de-DE"] }),
    );
  });

  it("leaves a job that has moved on alone", async () => {
    const { job, payload } = await setUpJob("running");
    const response = await postGoSvcJobAction(startApp, "translation_job_start", {
      ...payload,
      jobId: job.id,
    });
    expect(await response.json()).toEqual({ result: { started: false } });
    expect(enqueueJob).not.toHaveBeenCalled();
  });

  it("says when a job's workflow did not start", async () => {
    const { job, payload } = await setUpJob();
    enqueueJob.mockRejectedValueOnce(new Error("queue down"));
    const response = await postGoSvcJobAction(startApp, "translation_job_start", {
      ...payload,
      jobId: job.id,
    });
    expect(response.status).toBe(503);
    expect((await response.json()).error).toBe("workflow_queue_unavailable");
  });

  it("starts a claimed QA scan, and fails it when its workflow did not start", async () => {
    const { organization, project, payload } = await setUpJob();
    const leaseId = randomUUID();
    const [run] = await db
      .insert(schema.translationQaRuns)
      .values({
        organizationId: organization.id,
        projectId: project.id,
        trigger: "manual",
        status: "running",
        leaseId,
        summary: { byCheckType: {}, bySeverity: {}, byLocale: {} },
      })
      .returning({ id: schema.translationQaRuns.id });
    const start = (lease: string) =>
      postGoSvcJobAction(startApp, "qa_scan_start", {
        ...payload,
        runId: run!.id,
        leaseId: lease,
        staleRunIds: null,
      });

    expect((await start(randomUUID())).status).toBe(409);
    expect(enqueueQa).not.toHaveBeenCalled();

    expect((await start(leaseId)).status).toBe(200);
    expect(enqueueQa).toHaveBeenCalledExactlyOnceWith({
      runId: run!.id,
      organizationId: organization.id,
      projectId: project.id,
      leaseId,
    });

    enqueueQa.mockRejectedValueOnce(new Error("queue down"));
    const failed = await start(leaseId);
    expect(failed.status).toBe(503);
    expect((await failed.json()).error).toBe("workflow_queue_unavailable");
    const [stored] = await db
      .select({ status: schema.translationQaRuns.status })
      .from(schema.translationQaRuns)
      .where(eq(schema.translationQaRuns.id, run!.id));
    expect(stored?.status).toBe("failed");
  });
});
