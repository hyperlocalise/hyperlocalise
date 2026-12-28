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

vi.mock("@/lib/env", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/env")>();

  return {
    ...actual,
    env: new Proxy(actual.env, {
      get(target, property, receiver) {
        if (property === "AUTUMN_API_KEY") return "am_sk_test";
        return Reflect.get(target, property, receiver);
      },
    }),
  };
});

// These tests count the calls to Autumn, and reading the flag calls WorkOS.
vi.mock("@/lib/billing/usage-billing-flag", () => ({ isUsageBillingEnabled: async () => false }));

import { createProjectTestFixture } from "@/api/routes/project/project.fixture";
import { db, schema } from "@/lib/database/client";
import {
  completeFileTranslationJobStep,
  failTranslationJobStep,
  markEmailTranslationJobSucceeded,
} from "@/workflows/steps/translation-job";

const projectFixture = createProjectTestFixture();

beforeAll(async () => {
  await db.$client.query("select 1");
});

afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  await projectFixture.cleanup();
});

type CapturedAutumnRequest = {
  url: string;
  body: Record<string, unknown>;
};

function stubAutumnFetch(status = 200) {
  const requests: CapturedAutumnRequest[] = [];
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);
    const rawBody =
      typeof init?.body === "string"
        ? init.body
        : init?.body instanceof Uint8Array
          ? new TextDecoder().decode(init.body)
          : init?.body instanceof ArrayBuffer
            ? new TextDecoder().decode(init.body)
            : input instanceof Request
              ? await input.clone().text()
              : "";
    requests.push({
      url,
      body: rawBody ? (JSON.parse(rawBody) as Record<string, unknown>) : {},
    });
    if (url.includes("/v1/balances.track_tokens")) {
      return new Response(
        JSON.stringify({
          customer_id: "org_test",
          value: 0.01,
          balance: null,
        }),
        {
          status,
          headers: { "Content-Type": "application/json" },
        },
      );
    }
    return new Response(status === 200 ? "{}" : "bad", { status });
  });
  vi.stubGlobal("fetch", fetchMock as unknown as typeof fetch);
  return Object.assign(fetchMock, { requests });
}

async function insertRunningTranslationJob(input: {
  organizationId: string;
  projectId: string;
  createdByUserId: string;
  workflowRunId: string;
  type: "string" | "file";
  usageSource: string;
}) {
  return db.transaction(async (tx) => {
    const [job] = await tx
      .insert(schema.jobs)
      .values({
        id: `job_${randomUUID()}`,
        organizationId: input.organizationId,
        projectId: input.projectId,
        createdByUserId: input.createdByUserId,
        kind: "translation",
        status: "running",
        workflowRunId: input.workflowRunId,
        inputPayload: {},
      })
      .returning();

    if (!job) {
      throw new Error("failed to create test translation job");
    }

    await tx.insert(schema.translationJobDetails).values({
      jobId: job.id,
      type: input.type,
    });

    const operationKey = `job:${job.id}:translation_jobs`;
    await tx.insert(schema.usageEvents).values({
      organizationId: input.organizationId,
      featureId: "translation_jobs",
      operationKey,
      source: input.usageSource,
      quantity: 1,
      jobId: job.id,
    });

    return { job, operationKey };
  });
}

async function getJobState(jobId: string) {
  const [job] = await db
    .select({
      status: schema.jobs.status,
      outcomeKind: schema.translationJobDetails.outcomeKind,
      outcomePayload: schema.jobs.outcomePayload,
      lastError: schema.jobs.lastError,
      completedAt: schema.jobs.completedAt,
    })
    .from(schema.jobs)
    .innerJoin(schema.translationJobDetails, eq(schema.translationJobDetails.jobId, schema.jobs.id))
    .where(eq(schema.jobs.id, jobId))
    .limit(1);

  return job;
}

async function getUsageEvent(operationKey: string) {
  const [event] = await db
    .select({
      featureId: schema.usageEvents.featureId,
      status: schema.usageEvents.status,
      quantity: schema.usageEvents.quantity,
      dimensions: schema.usageEvents.dimensions,
      source: schema.usageEvents.source,
      jobId: schema.usageEvents.jobId,
      autumnTrackError: schema.usageEvents.autumnTrackError,
      autumnTrackedAt: schema.usageEvents.autumnTrackedAt,
    })
    .from(schema.usageEvents)
    .where(eq(schema.usageEvents.operationKey, operationKey))
    .limit(1);

  return event;
}

function autumnRequestBodies(fetchMock: ReturnType<typeof stubAutumnFetch>) {
  return fetchMock.requests;
}

function autumnRequestBody(fetchMock: ReturnType<typeof stubAutumnFetch>) {
  const [request] = autumnRequestBodies(fetchMock);
  if (!request) {
    throw new Error("Expected Autumn request body to be a JSON string");
  }
  return request.body;
}

describe("translation job workflow billing", () => {
  it("tracks completed email translation jobs against the translation_jobs feature meter", async () => {
    const fetchMock = stubAutumnFetch();
    const { project, user } = await projectFixture.createStoredProjectFixture();
    const workflowRunId = `run_${randomUUID()}`;
    const { job, operationKey } = await insertRunningTranslationJob({
      organizationId: project.organizationId,
      projectId: project.id,
      createdByUserId: user.id,
      workflowRunId,
      type: "file",
      usageSource: "email_translation_job_create",
    });

    await markEmailTranslationJobSucceeded({
      jobId: job.id,
      workflowRunId,
      sourceFilename: "welcome.html",
      outputFilename: "welcome.fr.html",
      targetLocale: "fr-FR",
    });

    await expect(getJobState(job.id)).resolves.toMatchObject({
      status: "succeeded",
      outcomeKind: "file_result",
      outcomePayload: {
        kind: "email_file_result",
        sourceFilename: "welcome.html",
        outputFilename: "welcome.fr.html",
        targetLocale: "fr-FR",
      },
      lastError: null,
      completedAt: expect.any(Date),
    });
    await expect(getUsageEvent(operationKey)).resolves.toMatchObject({
      featureId: "translation_jobs",
      status: "tracking_succeeded",
      quantity: 1,
      source: "email_translation_job_create",
      jobId: job.id,
      dimensions: {
        autumn_event_name: "translation_job.completed",
        unit: "job",
        input_tokens: null,
        output_tokens: null,
      },
      autumnTrackError: null,
      autumnTrackedAt: expect.any(Date),
    });

    expect(fetchMock).toHaveBeenCalledOnce();
    const body = autumnRequestBody(fetchMock);
    expect(body).toMatchObject({
      customer_id: project.organizationId,
      feature_id: "translation_jobs",
      value: 1,
      idempotency_key: operationKey,
      properties: {
        operation_key: operationKey,
        source: "email_translation_job_create",
        event_name: "translation_job.completed",
        job_id: job.id,
      },
    });
    expect(body).not.toHaveProperty("event_name");
  });

  it("keeps completed file translation jobs succeeded when Autumn tracking fails", async () => {
    const fetchMock = stubAutumnFetch(500);
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    const { project, user } = await projectFixture.createStoredProjectFixture();
    const workflowRunId = `run_${randomUUID()}`;
    const { job, operationKey } = await insertRunningTranslationJob({
      organizationId: project.organizationId,
      projectId: project.id,
      createdByUserId: user.id,
      workflowRunId,
      type: "file",
      usageSource: "translation_job_create",
    });

    await expect(
      completeFileTranslationJobStep({
        jobId: job.id,
        projectId: project.id,
        workflowRunId,
        outputFiles: [{ fileId: "file_fr", locale: "fr-FR", filename: "messages.fr.json" }],
      }),
    ).resolves.toBeUndefined();

    await expect(getJobState(job.id)).resolves.toMatchObject({
      status: "succeeded",
      outcomeKind: "file_result",
      outcomePayload: {
        outputFiles: [{ fileId: "file_fr", locale: "fr-FR", filename: "messages.fr.json" }],
      },
      lastError: null,
      completedAt: expect.any(Date),
    });
    await expect(getUsageEvent(operationKey)).resolves.toMatchObject({
      featureId: "translation_jobs",
      status: "tracking_failed",
      quantity: 1,
      source: "translation_job_create",
      jobId: job.id,
      dimensions: {
        autumn_event_name: "translation_job.completed",
        unit: "job",
      },
      autumnTrackError: "Autumn usage tracking failed with HTTP 500",
      autumnTrackedAt: null,
    });
    expect(autumnRequestBody(fetchMock)).toMatchObject({
      customer_id: project.organizationId,
      feature_id: "translation_jobs",
      value: 1,
      idempotency_key: operationKey,
      properties: {
        operation_key: operationKey,
        source: "translation_job_create",
        event_name: "translation_job.completed",
        job_id: job.id,
      },
    });
    expect(consoleError).toHaveBeenCalledWith(
      "[file-translation-job] Autumn usage tracking failed after job succeeded",
      expect.objectContaining({
        jobId: job.id,
        operationKey,
        error: "Autumn usage tracking failed with HTTP 500",
      }),
    );
  });

  it("persists leftover locales and follow-up metadata on a succeeded file job", async () => {
    stubAutumnFetch();
    const { project, user } = await projectFixture.createStoredProjectFixture();
    const workflowRunId = `run_${randomUUID()}`;
    const { job } = await insertRunningTranslationJob({
      organizationId: project.organizationId,
      projectId: project.id,
      createdByUserId: user.id,
      workflowRunId,
      type: "file",
      usageSource: "translation_job_create",
    });

    await completeFileTranslationJobStep({
      jobId: job.id,
      projectId: project.id,
      workflowRunId,
      outputFiles: [{ fileId: "file_de", locale: "de-DE", filename: "messages.de.json" }],
      failedLocales: ["ja-JP", "ko-KR"],
      followUpJobId: "job_retry",
      message:
        "the translation environment disconnected mid-run. This is usually temporary. Try again.",
      code: "sandbox_timeout",
    });

    await expect(getJobState(job.id)).resolves.toMatchObject({
      status: "succeeded",
      outcomeKind: "file_result",
      lastError: null,
      outcomePayload: {
        outputFiles: [{ fileId: "file_de", locale: "de-DE", filename: "messages.de.json" }],
        failedLocales: ["ja-JP", "ko-KR"],
        followUpJobId: "job_retry",
        message:
          "the translation environment disconnected mid-run. This is usually temporary. Try again.",
        code: "sandbox_timeout",
      },
    });
  });

  it("keeps the files of languages an earlier run finished", async () => {
    stubAutumnFetch();
    const { project, user } = await projectFixture.createStoredProjectFixture();
    const workflowRunId = `run_${randomUUID()}`;
    const { job } = await insertRunningTranslationJob({
      organizationId: project.organizationId,
      projectId: project.id,
      createdByUserId: user.id,
      workflowRunId,
      type: "file",
      usageSource: "translation_job_create",
    });
    await db
      .update(schema.jobs)
      .set({ inputPayload: { targetLocales: ["fr-FR", "de-DE", "es-ES"] } })
      .where(eq(schema.jobs.id, job.id));
    const addFile = async (locale: string) => {
      const id = `file_${randomUUID()}`;
      const filename = `messages.${locale}.json`;
      await db.insert(schema.storedFiles).values({
        id,
        organizationId: project.organizationId,
        projectId: project.id,
        role: "output",
        sourceKind: "job_output",
        storageProvider: "s3",
        storageKey: id,
        storageUrl: id,
        filename,
        contentType: "application/json",
        byteSize: 2,
        sha256: "hash",
      });
      return { fileId: id, locale, filename };
    };
    const french = await addFile("fr-FR");
    const oldGerman = await addFile("de-DE");
    await db.insert(schema.jobEvents).values(
      [french, oldGerman].map(({ fileId, locale }) => ({
        jobId: job.id,
        organizationId: project.organizationId,
        workflowRunId: "run_earlier",
        type: "locale_completed" as const,
        locale,
        payload: { fileId },
      })),
    );

    const german = { fileId: "file_new_de", locale: "de-DE", filename: "messages.de-DE.json" };
    await completeFileTranslationJobStep({
      jobId: job.id,
      projectId: project.id,
      workflowRunId,
      outputFiles: [german],
      failedLocales: ["es-ES"],
    });

    expect((await getJobState(job.id))?.outcomePayload).toEqual({
      outputFiles: [french, german],
      failedLocales: ["es-ES"],
    });
  });

  it("meters sandbox CLI token pools against ai_tokens after a file job succeeds", async () => {
    const fetchMock = stubAutumnFetch();
    const { project, user } = await projectFixture.createStoredProjectFixture();
    const workflowRunId = `run_${randomUUID()}`;
    const { job, operationKey } = await insertRunningTranslationJob({
      organizationId: project.organizationId,
      projectId: project.id,
      createdByUserId: user.id,
      workflowRunId,
      type: "file",
      usageSource: "translation_job_create",
    });

    await completeFileTranslationJobStep({
      jobId: job.id,
      projectId: project.id,
      workflowRunId,
      outputFiles: [{ fileId: "file_fr", locale: "fr-FR", filename: "messages.fr.json" }],
      tokenUsage: [
        {
          inputTokens: 40,
          outputTokens: 12,
          totalTokens: 55,
          cacheReadTokens: 3,
          modelId: "openai/gpt-6-luna",
          credentialSource: "gateway",
        },
      ],
    });

    await expect(getUsageEvent(operationKey)).resolves.toMatchObject({
      featureId: "translation_jobs",
      status: "tracking_succeeded",
      quantity: 1,
      dimensions: {
        autumn_event_name: "translation_job.completed",
        unit: "model_tokens",
        input_tokens: 40,
        output_tokens: 12,
      },
    });
    await expect(getUsageEvent(`${operationKey}:ai_tokens`)).resolves.toMatchObject({
      featureId: "ai_tokens",
      status: "tracking_succeeded",
      quantity: 55,
      source: "translation_job_complete",
      jobId: job.id,
      dimensions: {
        autumn_event_name: "ai_tokens.consumed",
        unit: "model_tokens",
        input_tokens: 40,
        output_tokens: 12,
        parent_operation_key: operationKey,
      },
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    const requests = autumnRequestBodies(fetchMock);
    expect(requests).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          url: "https://api.useautumn.com/v1/balances.track",
          body: expect.objectContaining({
            feature_id: "translation_jobs",
            value: 1,
            idempotency_key: operationKey,
          }),
        }),
        expect.objectContaining({
          url: "https://api.useautumn.com/v1/balances.track_tokens",
          body: expect.objectContaining({
            model_id: "openai/gpt-6-luna",
            input_tokens: 40,
            output_tokens: 12,
          }),
        }),
      ]),
    );
  });

  it("charges a retry of the languages left for its own tokens, and counts the job once", async () => {
    const fetchMock = stubAutumnFetch();
    const { project, user } = await projectFixture.createStoredProjectFixture();
    const { job, operationKey } = await insertRunningTranslationJob({
      organizationId: project.organizationId,
      projectId: project.id,
      createdByUserId: user.id,
      workflowRunId: "run_1",
      type: "file",
      usageSource: "translation_job_create",
    });
    const finish = (workflowRunId: string, locale: string, totalTokens: number) =>
      completeFileTranslationJobStep({
        jobId: job.id,
        projectId: project.id,
        workflowRunId,
        outputFiles: [{ fileId: `file_${locale}`, locale, filename: `${locale}.json` }],
        tokenUsage: [
          {
            inputTokens: totalTokens - 1,
            outputTokens: 1,
            totalTokens,
            modelId: "openai/gpt-6-luna",
            credentialSource: "gateway",
          },
        ],
      });
    await finish("run_1", "fr-FR", 55);
    await db.insert(schema.jobEvents).values({
      jobId: job.id,
      organizationId: project.organizationId,
      type: "job_retried",
      payload: { targetLocales: ["de-DE"], previousStatus: "succeeded" },
    });
    await db.update(schema.jobs).set({ workflowRunId: "run_2" }).where(eq(schema.jobs.id, job.id));
    await finish("run_2", "de-DE", 20);
    // The step can run again.
    await finish("run_2", "de-DE", 20);

    await expect(getUsageEvent(`${operationKey}:ai_tokens`)).resolves.toMatchObject({
      quantity: 55,
    });
    await expect(getUsageEvent(`${operationKey}:ai_tokens:run:run_2`)).resolves.toMatchObject({
      quantity: 20,
      status: "tracking_succeeded",
    });
    const urls = autumnRequestBodies(fetchMock).map(({ url }) => url.split("/").at(-1));
    expect(urls.filter((path) => path === "balances.track")).toHaveLength(1);
    expect(urls.filter((path) => path === "balances.track_tokens")).toHaveLength(2);
  });

  it("keeps the languages a job had when a retry of the ones left fails", async () => {
    const { project, user } = await projectFixture.createStoredProjectFixture();
    const { job } = await insertRunningTranslationJob({
      organizationId: project.organizationId,
      projectId: project.id,
      createdByUserId: user.id,
      workflowRunId: "run_2",
      type: "file",
      usageSource: "translation_job_create",
    });
    await db
      .update(schema.jobs)
      .set({ inputPayload: { targetLocales: ["fr-FR", "de-DE"] } })
      .where(eq(schema.jobs.id, job.id));
    const fileId = `file_${randomUUID()}`;
    const incompleteFileId = `file_${randomUUID()}`;
    await db.insert(schema.storedFiles).values(
      [
        { id: fileId, filename: "messages.fr-FR.json" },
        { id: incompleteFileId, filename: "messages.de-DE.json" },
      ].map((file) => ({
        ...file,
        organizationId: project.organizationId,
        projectId: project.id,
        role: "output" as const,
        sourceKind: "job_output" as const,
        storageProvider: "vercel_blob" as const,
        storageKey: file.id,
        storageUrl: file.id,
        contentType: "application/json",
        byteSize: 2,
        sha256: "x",
      })),
    );
    const event = { jobId: job.id, organizationId: project.organizationId };
    await db.insert(schema.jobEvents).values([
      { ...event, type: "locale_completed", locale: "fr-FR", payload: { fileId } },
      {
        ...event,
        type: "locale_failed",
        locale: "de-DE",
        payload: { fileId: incompleteFileId, failedCount: 1, totalCount: 20 },
      },
      {
        ...event,
        type: "job_retried",
        payload: { targetLocales: ["de-DE"], previousStatus: "succeeded" },
      },
    ]);

    await failTranslationJobStep({
      jobId: job.id,
      projectId: project.id,
      workflowRunId: "run_2",
      code: "file_translation_failed",
      message: "it failed",
    });

    await expect(getJobState(job.id)).resolves.toMatchObject({
      status: "succeeded",
      outcomeKind: "file_result",
      lastError: null,
      outcomePayload: {
        outputFiles: [{ fileId, locale: "fr-FR", filename: "messages.fr-FR.json" }],
        incompleteFiles: [
          {
            fileId: incompleteFileId,
            locale: "de-DE",
            filename: "messages.de-DE.json",
            failedCount: 1,
            totalCount: 20,
          },
        ],
        failedLocales: ["de-DE"],
        code: "file_translation_failed",
        message: "it failed",
      },
    });
  });

  it("meters email CLI token pools against ai_tokens after the job succeeds", async () => {
    const fetchMock = stubAutumnFetch();
    const { project, user } = await projectFixture.createStoredProjectFixture();
    const workflowRunId = `run_${randomUUID()}`;
    const { job, operationKey } = await insertRunningTranslationJob({
      organizationId: project.organizationId,
      projectId: project.id,
      createdByUserId: user.id,
      workflowRunId,
      type: "file",
      usageSource: "email_translation_job_create",
    });

    await markEmailTranslationJobSucceeded({
      jobId: job.id,
      workflowRunId,
      sourceFilename: "welcome.html",
      outputFilename: "welcome.fr.html",
      targetLocale: "fr-FR",
      tokenUsage: { inputTokens: 8, outputTokens: 3, totalTokens: 11 },
    });

    await expect(getUsageEvent(`${operationKey}:ai_tokens`)).resolves.toMatchObject({
      featureId: "ai_tokens",
      status: "tracking_succeeded",
      quantity: 11,
      source: "email_translation_job_complete",
      jobId: job.id,
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("records what Lara translated, once per language, also when the job fails", async () => {
    stubAutumnFetch();
    const { project, user } = await projectFixture.createStoredProjectFixture();
    const newJob = async () => {
      const workflowRunId = `run_${randomUUID()}`;
      const { job } = await insertRunningTranslationJob({
        organizationId: project.organizationId,
        projectId: project.id,
        createdByUserId: user.id,
        workflowRunId,
        type: "file",
        usageSource: "translation_job_create",
      });
      return { jobId: job.id, workflowRunId };
    };
    const recorded = async ({ jobId, workflowRunId }: { jobId: string; workflowRunId: string }) => {
      const rows = await db
        .select({ key: schema.usageOutbox.operationKey })
        .from(schema.usageOutbox)
        .where(eq(schema.usageOutbox.organizationId, project.organizationId));
      return rows
        .map(({ key }) => key)
        .filter((key) => key.startsWith(`job:${jobId}:run:${workflowRunId}:lara:`))
        .toSorted();
    };

    const completed = await newJob();
    const completion = {
      ...completed,
      projectId: project.id,
      outputFiles: [],
      laraCharacters: { lara: { "fr-FR": 10, "de-DE": 3 } },
    };
    await completeFileTranslationJobStep(completion);
    await completeFileTranslationJobStep(completion);
    expect(await recorded(completed)).toEqual([
      expect.stringMatching(/:lara:de-DE$/),
      expect.stringMatching(/:lara:fr-FR$/),
    ]);

    const failed = await newJob();
    await failTranslationJobStep({
      ...failed,
      projectId: project.id,
      code: "file_translation_failed",
      message: "stopped",
      laraCharacters: { lara: { "fr-FR": 4 } },
    });
    expect(await recorded(failed)).toHaveLength(1);

    const email = await newJob();
    await markEmailTranslationJobSucceeded({
      ...email,
      sourceFilename: "welcome.html",
      outputFilename: "welcome.fr.html",
      targetLocale: "fr-FR",
      laraCharacters: { lara: { "fr-FR": 7 } },
    });
    expect(await recorded(email)).toHaveLength(1);
  });
});
