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
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

vi.mock("workflow", () => ({
  getWorkflowMetadata: vi.fn(() => ({ workflowRunId: "run_1" })),
}));

const mocks = vi.hoisted(() => ({
  claimTranslationJobStep: vi.fn(),
  ensureAiFeaturesAllowedStep: vi.fn(),
  failTranslationJobStep: vi.fn(),
  recordJobEventsStep: vi.fn(),
  planKeyTranslationJob: vi.fn(),
  translateKeyBatch: vi.fn(),
  findKeyTranslationMemoryFuzzyMatches: vi.fn(),
  completeKeyTranslationJob: vi.fn(),
  chargeFailedKeyTranslationRun: vi.fn(),
  countKeyJobCharacters: vi.fn(),
  holdLaraCredit: vi.fn(),
  releaseLaraCreditStep: vi.fn(),
}));

vi.mock("./steps/translation-job", () => ({
  claimTranslationJobStep: mocks.claimTranslationJobStep,
  ensureAiFeaturesAllowedStep: mocks.ensureAiFeaturesAllowedStep,
  failTranslationJobStep: mocks.failTranslationJobStep,
  recordJobEventsStep: mocks.recordJobEventsStep,
  releaseLaraCreditStep: mocks.releaseLaraCreditStep,
}));

vi.mock("@/lib/billing/lara-credit-hold", () => ({ holdLaraCredit: mocks.holdLaraCredit }));

vi.mock("@/lib/translation/key-translation-job", () => ({
  planKeyTranslationJob: mocks.planKeyTranslationJob,
  captureKeyTranslationAnalysis: vi.fn(),
  translateKeyBatch: mocks.translateKeyBatch,
  findKeyTranslationMemoryFuzzyMatches: mocks.findKeyTranslationMemoryFuzzyMatches,
  completeKeyTranslationJob: mocks.completeKeyTranslationJob,
  chargeFailedKeyTranslationRun: mocks.chargeFailedKeyTranslationRun,
  countKeyJobCharacters: mocks.countKeyJobCharacters,
}));

import {
  INVALID_TRANSLATION_MODEL,
  INVALID_TRANSLATION_MODEL_MESSAGE,
  InvalidTranslationModelError,
} from "@/lib/translation/translation-model-choice";

import { keyTranslationJobWorkflow } from "./key-translation-job";

const event = { kind: "translation", jobId: "job_1", projectId: "proj_1", type: "keys" } as const;
const tokenUsage = {
  inputTokens: 10,
  outputTokens: 5,
  totalTokens: 15,
  modelId: "openai/gpt-5",
  credentialSource: "gateway" as const,
};

function itemsFor(count: number) {
  return Array.from({ length: count }, (_, index) => ({
    translationKeyId: `key_${index}`,
    targetLocales: ["fr-FR"],
  }));
}

describe("keyTranslationJobWorkflow", () => {
  it("finds fuzzy memory matches once per language and hands each batch its own", async () => {
    mocks.planKeyTranslationJob.mockResolvedValue({
      organizationId: "org_1",
      sourceLocale: "en-US",
      modelGroups: [{ model: null, locales: ["fr-FR", "de-DE"] }],
      targetLocales: ["fr-FR", "de-DE"],
      overwriteUnapproved: false,
      items: Array.from({ length: 20 }, (_, index) => ({
        translationKeyId: `key_${index}`,
        targetLocales: ["fr-FR", "de-DE"],
      })),
      stringCount: 20,
      plannedAt: "2026-11-10 00:00:00+00",
      knowledgeMemoryEnabled: false,
      strictTerminology: false,
      pretranslation: {
        memoryThreshold: 90,
        confirmExactMatches: false,
        lockExactMatches: false,
        aiFill: true,
        strictTerminology: false,
      },
    });
    const match = { score: 95, normalizedText: "close" };
    mocks.findKeyTranslationMemoryFuzzyMatches.mockImplementation(
      async (input: { targetLocale: string }) =>
        input.targetLocale === "fr-FR" ? { key_1: match, key_15: match } : {},
    );
    mocks.translateKeyBatch.mockResolvedValue({ translated: {}, failed: {}, tokenUsage: null });
    mocks.completeKeyTranslationJob.mockResolvedValue({ completed: true });

    await keyTranslationJobWorkflow(event);

    expect(mocks.findKeyTranslationMemoryFuzzyMatches).toHaveBeenCalledTimes(2);
    expect(mocks.findKeyTranslationMemoryFuzzyMatches).toHaveBeenCalledWith(
      expect.objectContaining({ targetLocale: "fr-FR", memoryThreshold: 90 }),
    );
    expect(mocks.translateKeyBatch).toHaveBeenCalledTimes(2);
    expect(mocks.translateKeyBatch.mock.calls[0]![0].fuzzyMatches).toEqual({
      "fr-FR": { key_1: match },
      "de-DE": {},
    });
    expect(mocks.translateKeyBatch.mock.calls[1]![0].fuzzyMatches).toEqual({
      "fr-FR": { key_15: match },
      "de-DE": {},
    });
  });

  it("skips the fuzzy memory lookup when only exact matches are reused", async () => {
    mocks.translateKeyBatch.mockResolvedValue({ translated: {}, failed: {}, tokenUsage: null });
    mocks.completeKeyTranslationJob.mockResolvedValue({ completed: true });

    await keyTranslationJobWorkflow(event);

    expect(mocks.findKeyTranslationMemoryFuzzyMatches).not.toHaveBeenCalled();
    expect(mocks.translateKeyBatch.mock.calls[0]![0].fuzzyMatches).toBeUndefined();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.ensureAiFeaturesAllowedStep.mockResolvedValue({ ok: true });
    mocks.holdLaraCredit.mockResolvedValue({ ok: true, value: null });
    mocks.claimTranslationJobStep.mockResolvedValue({
      kind: "claimed",
      job: {
        id: "job_1",
        projectId: "proj_1",
        type: "keys",
        inputPayload: {},
        workflowRunId: "run_1",
        knowledgeMemoryEnabled: false,
      },
    });
    mocks.planKeyTranslationJob.mockResolvedValue({
      organizationId: "org_1",
      sourceLocale: "en-US",
      modelGroups: [{ model: null, locales: ["fr-FR"] }],
      targetLocales: ["fr-FR"],
      overwriteUnapproved: false,
      items: itemsFor(20),
      stringCount: 20,
      plannedAt: "2026-11-10 00:00:00+00",
      knowledgeMemoryEnabled: false,
      strictTerminology: false,
    });
  });

  it("charges the tokens already used when the job is cancelled between batches", async () => {
    mocks.translateKeyBatch
      .mockResolvedValueOnce({ translated: { "fr-FR": 10 }, failed: {}, tokenUsage })
      .mockResolvedValueOnce({
        translated: { "fr-FR": 3 },
        failed: {},
        tokenUsage,
        stopped: true,
      });

    const result = await keyTranslationJobWorkflow(event);

    expect(result).toEqual({ status: "stopped" });
    expect(mocks.completeKeyTranslationJob).not.toHaveBeenCalled();
    expect(mocks.chargeFailedKeyTranslationRun).toHaveBeenCalledTimes(1);
    expect(mocks.chargeFailedKeyTranslationRun).toHaveBeenCalledWith({
      jobId: "job_1",
      workflowRunId: "run_1",
      organizationId: "org_1",
      projectId: "proj_1",
      tokenUsage: expect.objectContaining({ inputTokens: 20, outputTokens: 10, totalTokens: 30 }),
      reason: "cancelled",
    });
  });

  it("translates each language on its model and charges each model apart", async () => {
    const claude = { source: "managed", provider: "anthropic", id: "claude-sonnet-4-6" } as const;
    mocks.planKeyTranslationJob.mockResolvedValue({
      organizationId: "org_1",
      sourceLocale: "en-US",
      modelGroups: [
        { model: null, locales: ["fr-FR"] },
        { model: claude, locales: ["ja-JP"] },
      ],
      targetLocales: ["fr-FR", "ja-JP"],
      overwriteUnapproved: false,
      items: [{ translationKeyId: "key_0", targetLocales: ["fr-FR", "ja-JP"] }],
      stringCount: 1,
      plannedAt: "2026-11-10 00:00:00+00",
      knowledgeMemoryEnabled: false,
      strictTerminology: false,
    });
    mocks.translateKeyBatch.mockImplementation(
      async ({ model, items }: { model: unknown; items: { targetLocales: string[] }[] }) => ({
        translated: { [items[0]!.targetLocales[0]!]: 1 },
        failed: {},
        tokenUsage: model ? { ...tokenUsage, modelId: "anthropic/claude-sonnet-4-6" } : tokenUsage,
      }),
    );
    mocks.completeKeyTranslationJob.mockResolvedValue({ completed: true });

    await expect(keyTranslationJobWorkflow(event)).resolves.toEqual({ status: "succeeded" });

    const batches = mocks.translateKeyBatch.mock.calls.map(([batch]) => batch);
    expect(batches.map(({ model, items }) => ({ model, items }))).toEqual([
      { model: null, items: [{ translationKeyId: "key_0", targetLocales: ["fr-FR"] }] },
      { model: claude, items: [{ translationKeyId: "key_0", targetLocales: ["ja-JP"] }] },
    ]);
    expect(mocks.completeKeyTranslationJob).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        tokenUsage: expect.objectContaining({ modelId: "openai/gpt-5", totalTokens: 15 }),
        otherModelUsage: [
          expect.objectContaining({ modelId: "anthropic/claude-sonnet-4-6", totalTokens: 15 }),
        ],
      }),
    );
  });

  it("charges the tokens when the job is cancelled just before it completes", async () => {
    mocks.translateKeyBatch.mockResolvedValue({
      translated: { "fr-FR": 10 },
      failed: {},
      tokenUsage,
    });
    mocks.completeKeyTranslationJob.mockResolvedValue({ completed: false });

    const result = await keyTranslationJobWorkflow(event);

    expect(result).toEqual({ status: "stopped" });
    expect(mocks.completeKeyTranslationJob).toHaveBeenCalledTimes(1);
    expect(mocks.chargeFailedKeyTranslationRun).toHaveBeenCalledWith(
      expect.objectContaining({
        tokenUsage: expect.objectContaining({ totalTokens: 30 }),
        reason: "cancelled",
      }),
    );
    expect(mocks.failTranslationJobStep).not.toHaveBeenCalled();
  });

  it("charges the characters Lara translated, whether the job completes or is cancelled", async () => {
    const batch = {
      translated: { "fr-FR": 10 },
      failed: {},
      tokenUsage: null,
      laraCharacters: { lara: { "fr-FR": 100 } },
    };
    mocks.translateKeyBatch.mockResolvedValue(batch);
    mocks.completeKeyTranslationJob.mockResolvedValue({ completed: true });
    await keyTranslationJobWorkflow(event);
    expect(mocks.completeKeyTranslationJob).toHaveBeenCalledWith(
      expect.objectContaining({ tokenUsage: null, laraCharacters: { lara: { "fr-FR": 200 } } }),
    );
    expect(mocks.chargeFailedKeyTranslationRun).not.toHaveBeenCalled();

    mocks.translateKeyBatch.mockResolvedValueOnce({ ...batch, stopped: true });
    await keyTranslationJobWorkflow(event);
    expect(mocks.chargeFailedKeyTranslationRun).toHaveBeenCalledWith(
      expect.objectContaining({
        tokenUsage: null,
        laraCharacters: { lara: { "fr-FR": 100 } },
        reason: "cancelled",
      }),
    );
  });

  it("holds credit for the job's strings, and releases it after the usage is recorded", async () => {
    mocks.holdLaraCredit.mockResolvedValue({ ok: true, value: "hold_1" });
    mocks.translateKeyBatch.mockResolvedValue({ translated: {}, failed: {}, tokenUsage: null });
    mocks.completeKeyTranslationJob.mockResolvedValue({ completed: true });

    await keyTranslationJobWorkflow(event);

    expect(mocks.holdLaraCredit).toHaveBeenCalledExactlyOnceWith({
      organizationId: "org_1",
      workKey: "job:job_1:run:run_1",
      model: null,
      characters: expect.any(Function),
    });
    expect(mocks.releaseLaraCreditStep).toHaveBeenCalledExactlyOnceWith({
      organizationId: "org_1",
      holdId: "hold_1",
    });
    expect(mocks.releaseLaraCreditStep.mock.invocationCallOrder[0]).toBeGreaterThan(
      mocks.completeKeyTranslationJob.mock.invocationCallOrder[0]!,
    );
  });

  it("releases the held credit after a crash has charged what was used", async () => {
    mocks.holdLaraCredit.mockResolvedValue({ ok: true, value: "hold_1" });
    mocks.translateKeyBatch
      .mockResolvedValueOnce({ translated: { "fr-FR": 10 }, failed: {}, tokenUsage })
      .mockRejectedValue(new Error("boom"));
    mocks.completeKeyTranslationJob.mockResolvedValue({ completed: true });

    await keyTranslationJobWorkflow(event).catch(() => undefined);

    const recorded = [
      ...mocks.completeKeyTranslationJob.mock.invocationCallOrder,
      ...mocks.chargeFailedKeyTranslationRun.mock.invocationCallOrder,
    ];
    expect(recorded).not.toEqual([]);
    expect(mocks.releaseLaraCreditStep).toHaveBeenCalledOnce();
    expect(mocks.releaseLaraCreditStep.mock.invocationCallOrder[0]).toBeGreaterThan(
      Math.max(...recorded),
    );
  });

  it("fails the job before translating when the credit does not cover it", async () => {
    mocks.holdLaraCredit.mockResolvedValue({
      ok: false,
      error: { code: "ai_credit_too_low", message: "Not enough credit" },
    });

    await keyTranslationJobWorkflow(event).catch(() => undefined);

    expect(mocks.translateKeyBatch).not.toHaveBeenCalled();
    expect(mocks.failTranslationJobStep).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ code: "ai_credit_too_low", message: "Not enough credit" }),
    );
    expect(mocks.releaseLaraCreditStep).not.toHaveBeenCalled();
  });

  it("charges nothing extra when a stopped run made no model call", async () => {
    mocks.translateKeyBatch.mockResolvedValue({
      translated: {},
      failed: {},
      tokenUsage: null,
      stopped: true,
    });

    const result = await keyTranslationJobWorkflow(event);

    expect(result).toEqual({ status: "stopped" });
    expect(mocks.chargeFailedKeyTranslationRun).not.toHaveBeenCalled();
  });

  it("charges a completed job once through its completion, not as an unfinished run", async () => {
    mocks.translateKeyBatch.mockResolvedValue({
      translated: { "fr-FR": 10 },
      failed: {},
      tokenUsage,
    });
    mocks.completeKeyTranslationJob.mockResolvedValue({ completed: true });

    const result = await keyTranslationJobWorkflow(event);

    expect(result).toEqual({ status: "succeeded" });
    expect(mocks.completeKeyTranslationJob).toHaveBeenCalledWith(
      expect.objectContaining({ madeModelCalls: true }),
    );
    expect(mocks.chargeFailedKeyTranslationRun).not.toHaveBeenCalled();
  });

  it("does not charge a job whose strings all came from the translation memory", async () => {
    mocks.translateKeyBatch.mockResolvedValue({
      translated: { "fr-FR": 10 },
      memory: { "fr-FR": 10 },
      failed: {},
      tokenUsage: null,
    });
    mocks.completeKeyTranslationJob.mockResolvedValue({ completed: true });

    const result = await keyTranslationJobWorkflow(event);

    expect(result).toEqual({ status: "succeeded" });
    expect(mocks.completeKeyTranslationJob).toHaveBeenCalledWith(
      expect.objectContaining({ madeModelCalls: false }),
    );
  });

  it("succeeds without a charge when AI fill is off and the memory filled nothing", async () => {
    mocks.translateKeyBatch.mockResolvedValue({ translated: {}, failed: {}, tokenUsage: null });
    mocks.completeKeyTranslationJob.mockResolvedValue({ completed: true });

    const result = await keyTranslationJobWorkflow(event);

    expect(result).toEqual({ status: "succeeded" });
    expect(mocks.failTranslationJobStep).not.toHaveBeenCalled();
    expect(mocks.completeKeyTranslationJob).toHaveBeenCalledWith(
      expect.objectContaining({ madeModelCalls: false }),
    );
  });

  it("records strings whose source changed mid-run in the outcome", async () => {
    mocks.translateKeyBatch.mockResolvedValue({
      translated: { "fr-FR": 9 },
      failed: {},
      stale: { "fr-FR": 1 },
      tokenUsage,
    });
    mocks.completeKeyTranslationJob.mockResolvedValue({ completed: true });

    const result = await keyTranslationJobWorkflow(event);

    expect(result).toEqual({ status: "succeeded" });
    expect(mocks.completeKeyTranslationJob).toHaveBeenCalledWith(
      expect.objectContaining({
        outcome: expect.objectContaining({ stale: { "fr-FR": 2 } }),
      }),
    );
  });

  it("fails with its own code when every translation was made from a changed source", async () => {
    mocks.translateKeyBatch.mockResolvedValue({
      translated: {},
      failed: {},
      stale: { "fr-FR": 1 },
      tokenUsage,
    });

    await keyTranslationJobWorkflow(event);

    expect(mocks.failTranslationJobStep).toHaveBeenCalledWith(
      expect.objectContaining({
        code: "key_translation_source_changed",
        failedLocales: ["fr-FR"],
      }),
    );
    expect(mocks.chargeFailedKeyTranslationRun).toHaveBeenCalledOnce();
    expect(mocks.completeKeyTranslationJob).not.toHaveBeenCalled();
  });

  it("fails a job whose pinned model no longer validates, without retrying or translating", async () => {
    mocks.planKeyTranslationJob.mockRejectedValue(new InvalidTranslationModelError());

    await keyTranslationJobWorkflow(event);

    expect(mocks.planKeyTranslationJob).toHaveBeenCalledOnce();
    expect(mocks.failTranslationJobStep).toHaveBeenCalledOnce();
    expect(mocks.failTranslationJobStep).toHaveBeenCalledWith(
      expect.objectContaining({
        jobId: "job_1",
        code: INVALID_TRANSLATION_MODEL,
        message: INVALID_TRANSLATION_MODEL_MESSAGE,
      }),
    );
    expect(mocks.ensureAiFeaturesAllowedStep).not.toHaveBeenCalled();
    expect(mocks.translateKeyBatch).not.toHaveBeenCalled();
    expect(mocks.completeKeyTranslationJob).not.toHaveBeenCalled();
    expect(mocks.chargeFailedKeyTranslationRun).not.toHaveBeenCalled();
  });

  it("lets other planning errors fail the job as an execution failure", async () => {
    mocks.planKeyTranslationJob.mockRejectedValue(new Error("database unavailable"));

    await keyTranslationJobWorkflow(event);

    expect(mocks.failTranslationJobStep).toHaveBeenCalledWith(
      expect.objectContaining({ code: "translation_execution_failed", stage: "plan" }),
    );
    expect(JSON.stringify(mocks.failTranslationJobStep.mock.calls)).not.toContain(
      "database unavailable",
    );
  });

  it("adds up why strings failed over all batches and names the main reason", async () => {
    mocks.translateKeyBatch
      .mockResolvedValueOnce({
        translated: {},
        failed: { "fr-FR": 10 },
        failureCounts: { "fr-FR": { model_timeout: 4, model_rate_limited: 6 } },
        tokenUsage: null,
      })
      .mockResolvedValueOnce({
        translated: {},
        failed: { "fr-FR": 2 },
        failureCounts: { "fr-FR": { model_timeout: 2 } },
        tokenUsage: null,
      });

    await keyTranslationJobWorkflow(event);

    const details = {
      cause: "model_rate_limited",
      failureCounts: { model_timeout: 6, model_rate_limited: 6 },
    };
    expect(mocks.failTranslationJobStep).toHaveBeenCalledWith(
      expect.objectContaining({
        code: "key_translation_failed",
        failedLocales: ["fr-FR"],
        ...details,
      }),
    );
    expect(
      mocks.recordJobEventsStep.mock.calls
        .flatMap(([call]) => call.events)
        .filter((recorded) => recorded.type === "locale_failed"),
    ).toEqual([{ type: "locale_failed", locale: "fr-FR", payload: details }]);
  });
});
