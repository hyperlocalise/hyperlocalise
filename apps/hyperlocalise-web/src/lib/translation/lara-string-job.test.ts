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
import { randomUUID } from "node:crypto";

import { eq, like } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const mocks = vi.hoisted(() => ({
  generateText: vi.fn(),
  getManagedLaraClient: vi.fn(),
  completeAndTrackBillableUsage: vi.fn(),
  validateSegment: vi.fn(),
  trackStringTranslationTokenUsage: vi.fn(),
}));
vi.mock("ai", async (importOriginal) => ({
  ...(await importOriginal<typeof import("ai")>()),
  generateText: mocks.generateText,
}));
vi.mock("@/lib/providers/lara/managed-lara-client", () => ({
  getManagedLaraClient: mocks.getManagedLaraClient,
}));
vi.mock("@/lib/billing/usage-control", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/billing/usage-control")>()),
  completeAndTrackBillableUsage: mocks.completeAndTrackBillableUsage,
}));
vi.mock("@/lib/billing/agent-runtime-usage", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/billing/agent-runtime-usage")>()),
  trackStringTranslationTokenUsage: mocks.trackStringTranslationTokenUsage,
}));
vi.mock("@/lib/go-svc/go-svc-server-client", () => ({
  createGoSvcServerClient: () => ({ qaReport: { validateSegment: mocks.validateSegment } }),
}));

import { createProjectTestFixture } from "@/api/routes/project/project.fixture";
import { db, schema } from "@/lib/database/client";
import { ok } from "@/lib/primitives/result/results";
import { LaraClient } from "@/lib/providers/lara/lara-client";
import type { LaraEngineId } from "@/lib/providers/lara/lara-engines";
import { startLaraServer, writeLaraError } from "@/lib/providers/lara/lara-server.fixture";

import { claimTranslationJob, completeTranslationJob, executeClaimedTranslationJob } from "./jobs";
import { translationModelMetadata } from "./translation-model-choice";

const projectFixture = createProjectTestFixture();
let server: Awaited<ReturnType<typeof startLaraServer>>;

beforeEach(async () => {
  server = await startLaraServer();
  mocks.getManagedLaraClient.mockReturnValue(
    new LaraClient({ ...server.options, sleep: async () => undefined }),
  );
  mocks.completeAndTrackBillableUsage.mockResolvedValue(ok(undefined));
  mocks.validateSegment.mockResolvedValue({ checks: [] });
});
afterEach(async () => {
  await server.close();
  await projectFixture.cleanup();
  vi.clearAllMocks();
});

/** Claims and runs a string job pinned to Lara. */
function runLaraJob(targetLocales: string[], id: LaraEngineId = "lara") {
  return runJob(
    targetLocales,
    translationModelMetadata({ source: "managed", provider: "lara", id }),
  );
}

async function runJob(targetLocales: string[], metadata: Record<string, string>) {
  const { organization, project } = await projectFixture.createStoredProjectFixture();
  await db
    .update(schema.projects)
    .set({ placeholderPatterns: ["\\[\\[[A-Z]+\\]\\]"] })
    .where(eq(schema.projects.id, project.id));
  const jobId = `job_${randomUUID()}`;
  await db.insert(schema.jobs).values({
    id: jobId,
    organizationId: organization.id,
    projectId: project.id,
    kind: "translation",
    status: "queued",
    inputPayload: {
      sourceText: "Hello [[NAME]]",
      sourceLocale: "en-US",
      targetLocales,
      metadata,
    },
  });
  await db.insert(schema.translationJobDetails).values({ jobId, type: "string" });
  const claim = await claimTranslationJob({
    event: { kind: "translation", jobId, projectId: project.id, type: "string" },
    runId: "run_1",
  });
  if (claim.kind !== "claimed") throw new Error("the job was not claimed");
  return {
    job: { jobId, projectId: project.id, workflowRunId: "run_1" },
    execution: await executeClaimedTranslationJob(claim.job),
  };
}

describe("a string job on a model", () => {
  it("charges every unusable answer once and does not start over", async () => {
    mocks.generateText.mockResolvedValue({
      output: { translations: [{ locale: "fr-FR", text: "Bonjour 加载 [[NAME]]" }] },
      usage: { inputTokens: 10, outputTokens: 5, totalTokens: 15 },
      response: { modelId: "vendor/dated" },
      finishReason: "stop",
    });
    const { execution, job } = await runJob(["fr-FR"], {});
    expect(mocks.generateText).toHaveBeenCalledTimes(3);
    expect(execution).toMatchObject({ ok: false, cause: "validation_failed", final: true });
    expect(mocks.trackStringTranslationTokenUsage).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        projectId: job.projectId,
        source: "translation_job_failed",
        tokenUsage: expect.objectContaining({ totalTokens: 45, credentialSource: "gateway" }),
      }),
    );
  });
});

describe("a string job on Lara", () => {
  it("translates every language without an LLM call or a token charge", async () => {
    const { job, execution } = await runLaraJob(["fr-FR", "de-DE", "ja-JP"]);
    if (!execution.ok) throw new Error(execution.message);
    expect(execution.result).toEqual({
      translations: ["fr-FR", "de-DE", "ja-JP"].map((locale) => ({
        locale,
        text: `Hello [[NAME]] [${locale}]`,
      })),
      laraCharacters: { lara: { "fr-FR": 14, "de-DE": 14, "ja-JP": 14 } },
    });

    const stored = await completeTranslationJob({ ...job, result: execution.result });
    expect(stored.status).toBe("succeeded");
    expect(mocks.generateText).not.toHaveBeenCalled();
    expect(mocks.completeAndTrackBillableUsage).toHaveBeenCalledWith(
      expect.objectContaining({ tokenUsage: null }),
    );
    // The project's own placeholders reach the checks.
    expect(mocks.validateSegment).toHaveBeenCalledWith(
      expect.objectContaining({ placeholderPatterns: ["\\[\\[[A-Z]+\\]\\]"] }),
      expect.anything(),
    );
  });

  it("runs, names and bills a job on Lara Think as Lara Think", async () => {
    const { job, execution } = await runLaraJob(["fr-FR", "de-DE"], "lara-think-low");
    if (!execution.ok) throw new Error(execution.message);
    await completeTranslationJob({ ...job, result: execution.result });

    expect(server.requests.map(({ body }) => [body.reasoning, body.effort])).toEqual([
      [true, "low"],
      [true, "low"],
    ]);
    const [stored] = await db
      .select({ provenance: schema.jobs.generationProvenance })
      .from(schema.jobs)
      .where(eq(schema.jobs.id, job.jobId));
    expect(stored?.provenance).toMatchObject({
      model: { provider: "lara", model: "lara-think-low" },
    });
    const rows = await db
      .select({ payload: schema.usageOutbox.payload })
      .from(schema.usageOutbox)
      .where(like(schema.usageOutbox.operationKey, `job:${job.jobId}:%`));
    expect(rows.map(({ payload }) => [payload.lineItemId, payload.quantity])).toEqual([
      ["mt.lara_think.low.characters", "14"],
      ["mt.lara_think.low.characters", "14"],
    ]);
  });

  it("succeeds with the languages that worked and records why the others didn't", async () => {
    server.translate = (body, response) => body.target === "de-DE" && writeLaraError(response, 429);
    const { job, execution } = await runLaraJob(["fr-FR", "de-DE", "tlh"]);
    if (!execution.ok) throw new Error(execution.message);

    const stored = await completeTranslationJob({ ...job, result: execution.result });
    expect(stored).toMatchObject({
      status: "succeeded",
      outcomePayload: {
        translations: [{ locale: "fr-FR" }],
        failedLocales: ["de-DE", "tlh"],
        failureCounts: { model_rate_limited: 1, model_language_unsupported: 1 },
      },
    });
    const billed = await db
      .select({ operationKey: schema.usageOutbox.operationKey })
      .from(schema.usageOutbox)
      .innerJoin(schema.jobs, eq(schema.jobs.organizationId, schema.usageOutbox.organizationId))
      .where(eq(schema.jobs.id, job.jobId));
    expect(billed).toEqual([{ operationKey: `job:${job.jobId}:run:run_1:lara:fr-FR` }]);
  });

  it("fails without another paid request when the only answer breaks the checks", async () => {
    mocks.validateSegment.mockResolvedValue({
      checks: [{ id: "icu", status: "fail", message: "broken" }],
    });
    const { execution } = await runLaraJob(["fr-FR"]);
    expect(execution).toMatchObject({
      ok: false,
      failedLocales: ["fr-FR"],
      cause: "validation_failed",
      final: true,
    });
    expect(server.requests).toHaveLength(1);
  });

  it("can run again after a rate limit", async () => {
    server.translate = (_body, response) => writeLaraError(response, 429);
    const { execution } = await runLaraJob(["fr-FR"]);
    expect(execution).toMatchObject({ ok: false, cause: "model_rate_limited" });
    expect(execution).not.toHaveProperty("final");
  });
});
