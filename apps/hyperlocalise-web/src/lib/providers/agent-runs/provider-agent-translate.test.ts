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

import { eq } from "drizzle-orm";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { db, schema } from "@/lib/database/client";
import type { ExternalTmsTaskContent } from "@/lib/providers/jobs/tms-provider-types";

import { createProjectTestFixture } from "../../../api/routes/project/project.fixture";
import * as agentRuns from "../agent-runs/agent-runs";
import {
  completeAgentRun,
  createAgentRun,
  getAgentRun,
  startAgentRun,
} from "../agent-runs/agent-runs";
import { executeProviderAgentTranslation } from "./provider-agent-translate";

const projectFixture = createProjectTestFixture();
const pullExternalTmsTaskContentMock = vi.fn();
const loadOrganizationTranslationGeneratorMock = vi.fn();
const { ensureAiFeaturesAllowedMock, holdLaraCreditMock, releaseLaraCreditMock } = vi.hoisted(
  () => ({
    ensureAiFeaturesAllowedMock: vi.fn(),
    holdLaraCreditMock: vi.fn(),
    releaseLaraCreditMock: vi.fn(),
  }),
);

vi.mock("@/lib/billing/lara-credit-hold", () => ({
  holdLaraCredit: holdLaraCreditMock,
  releaseLaraCredit: releaseLaraCreditMock,
}));

vi.mock("@/lib/providers/shared/tms-provider-content", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/lib/providers/shared/tms-provider-content")>();
  return {
    ...actual,
    pullExternalTmsTaskContent: (...args: unknown[]) => pullExternalTmsTaskContentMock(...args),
  };
});

vi.mock("@/lib/translation/generation", () => ({
  loadOrganizationTranslationGenerator: (...args: unknown[]) =>
    loadOrganizationTranslationGeneratorMock(...args),
}));

vi.mock("@/lib/billing/ai-features", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/billing/ai-features")>();
  return {
    ...actual,
    ensureAiFeaturesAllowed: (...args: unknown[]) => ensureAiFeaturesAllowedMock(...args),
  };
});

beforeAll(async () => {
  await db.$client.query("select 1");
});

beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response("{}", { status: 200 })) as unknown as typeof fetch,
  );
  ensureAiFeaturesAllowedMock.mockResolvedValue({ ok: true, value: undefined });
  holdLaraCreditMock.mockResolvedValue({ ok: true, value: null });
});

afterEach(async () => {
  vi.unstubAllGlobals();
  await projectFixture.cleanup();
  pullExternalTmsTaskContentMock.mockReset();
  loadOrganizationTranslationGeneratorMock.mockReset();
  ensureAiFeaturesAllowedMock.mockReset();
  holdLaraCreditMock.mockReset();
  releaseLaraCreditMock.mockReset();
});

async function createExternalTmsProject() {
  const { project } = await projectFixture.createStoredProjectFixture();

  await db
    .update(schema.projects)
    .set({
      source: "external_tms",
      externalProviderKind: "crowdin",
      externalProjectId: "123",
    })
    .where(eq(schema.projects.id, project.id));

  return project;
}

const pulledContent: ExternalTmsTaskContent = {
  externalJobId: "task-1",
  sourceLocale: "en",
  targetLocales: ["fr"],
  units: [
    {
      externalStringId: "1",
      key: "hello",
      sourceText: "Hello",
      translations: [],
    },
    {
      externalStringId: "2",
      key: "world",
      sourceText: "World",
      translations: [{ locale: "fr", text: "Monde", isApproved: true }],
    },
  ],
};

describe("executeProviderAgentTranslation", () => {
  it("pulls provider content, proposes translations, and stores changed items", async () => {
    const project = await createExternalTmsProject();

    pullExternalTmsTaskContentMock.mockResolvedValue({
      runId: "pull-run-1",
      counts: { unitsDiscovered: 2, translationsDiscovered: 1, approvedTranslations: 1 },
      content: pulledContent,
    });

    loadOrganizationTranslationGeneratorMock.mockResolvedValue({
      ok: true,
      project: { name: project.name, translationContext: project.translationContext },
      translateStringJob: vi.fn(async () => ({
        translations: [{ locale: "fr", text: "Bonjour" }],
      })),
    });

    const run = await createAgentRun({
      organizationId: project.organizationId,
      providerKind: "crowdin",
      externalJobId: "task-1",
      kind: "translate",
      inputSnapshot: { projectId: project.id, action: "translate_with_agent" },
    });

    const result = await executeProviderAgentTranslation({
      agentRunId: run.id,
      organizationId: project.organizationId,
    });

    expect(result).toMatchObject({
      ok: true,
      proposedCount: 1,
      unitsProcessed: 2,
      skippedExistingLocales: 1,
      pullRunId: "pull-run-1",
    });

    const completed = await getAgentRun({
      runId: run.id,
      organizationId: project.organizationId,
    });

    expect(completed?.status).toBe("succeeded");
    expect(completed?.changedItems).toEqual([
      expect.objectContaining({
        itemId: "1:fr",
        externalStringId: "1",
        key: "hello",
        locale: "fr",
        sourceText: "Hello",
        from: "",
        to: "Bonjour",
        reviewState: "pending",
        changedFields: ["target"],
      }),
    ]);
    expect(completed?.outputSummary).toMatchObject({
      pullRunId: "pull-run-1",
      proposedCount: 1,
      unitsProcessed: 2,
      skippedExistingLocales: 1,
    });
  });

  it.each([
    ["finishes", true],
    ["is refused", false],
  ])("holds credit for the strings still missing when the run %s", async (_name, allowed) => {
    const project = await createExternalTmsProject();
    pullExternalTmsTaskContentMock.mockResolvedValue({
      runId: "pull-run-1",
      counts: { unitsDiscovered: 2, translationsDiscovered: 1, approvedTranslations: 1 },
      content: pulledContent,
    });
    const translateStringJob = vi.fn(async () => ({
      translations: [{ locale: "fr", text: "Bonjour" }],
    }));
    loadOrganizationTranslationGeneratorMock.mockResolvedValue({
      ok: true,
      project: { name: project.name, translationContext: project.translationContext },
      translateStringJob,
    });
    holdLaraCreditMock.mockResolvedValue(
      allowed
        ? { ok: true, value: "hold_1" }
        : { ok: false, error: { code: "ai_credit_too_low", message: "Not enough credit" } },
    );
    const run = await createAgentRun({
      organizationId: project.organizationId,
      providerKind: "crowdin",
      externalJobId: "task-1",
      kind: "translate",
      inputSnapshot: { projectId: project.id, action: "translate_with_agent" },
    });

    const result = await executeProviderAgentTranslation({
      agentRunId: run.id,
      organizationId: project.organizationId,
    });

    const [[held]] = holdLaraCreditMock.mock.calls;
    expect(held).toMatchObject({
      organizationId: project.organizationId,
      workKey: `agent-run:${run.id}`,
    });
    // "Hello" only: "World" already has its French.
    expect(held.characters()).toBe(5);
    expect(result).toMatchObject(allowed ? { ok: true } : { ok: false, code: "ai_credit_too_low" });
    expect(translateStringJob).toHaveBeenCalledTimes(allowed ? 1 : 0);
    expect(releaseLaraCreditMock).toHaveBeenCalledExactlyOnceWith({
      organizationId: project.organizationId,
      holdId: allowed ? "hold_1" : null,
    });
  });

  it("aggregates cache and reasoning token buckets from string translations", async () => {
    const project = await createExternalTmsProject();

    pullExternalTmsTaskContentMock.mockResolvedValue({
      runId: "pull-run-tokens",
      counts: { unitsDiscovered: 1, translationsDiscovered: 0, approvedTranslations: 0 },
      content: {
        externalJobId: "task-tokens",
        sourceLocale: "en",
        targetLocales: ["fr"],
        units: [
          {
            externalStringId: "1",
            key: "hello",
            sourceText: "Hello",
            translations: [],
          },
        ],
      },
    });

    loadOrganizationTranslationGeneratorMock.mockResolvedValue({
      ok: true,
      project: { name: project.name, translationContext: project.translationContext },
      translateStringJob: vi.fn(async () => ({
        translations: [{ locale: "fr", text: "Bonjour" }],
        tokenUsage: {
          inputTokens: 10,
          outputTokens: 4,
          totalTokens: 19,
          cacheReadTokens: 3,
          cacheWriteTokens: 1,
          reasoningTokens: 1,
          modelId: "openai/gpt-6-luna",
          credentialSource: "gateway",
        },
      })),
    });

    const run = await createAgentRun({
      organizationId: project.organizationId,
      providerKind: "crowdin",
      externalJobId: "task-tokens",
      kind: "translate",
      inputSnapshot: { projectId: project.id, action: "translate_with_agent" },
    });

    await executeProviderAgentTranslation({
      agentRunId: run.id,
      organizationId: project.organizationId,
    });

    const completed = await getAgentRun({
      runId: run.id,
      organizationId: project.organizationId,
    });
    expect(completed?.outputSummary).toMatchObject({
      tokenUsage: {
        inputTokens: 10,
        outputTokens: 4,
        totalTokens: 19,
        cacheReadTokens: 3,
        cacheWriteTokens: 1,
        reasoningTokens: 1,
        modelId: "openai/gpt-6-luna",
        credentialSource: "gateway",
      },
    });
  });

  it("pulls Smartling job content through the provider-neutral sync layer", async () => {
    const project = await createExternalTmsProject();
    await db
      .update(schema.projects)
      .set({
        externalProviderKind: "smartling",
      })
      .where(eq(schema.projects.id, project.id));

    pullExternalTmsTaskContentMock.mockResolvedValue({
      runId: "pull-run-smartling",
      status: "succeeded",
      providerKind: "smartling",
      providerCredentialId: "cred-smartling",
      projectId: project.id,
      content: pulledContent,
      counts: {
        unitsDiscovered: 2,
        translationsDiscovered: 1,
        approvedTranslations: 1,
      },
      failures: [],
    });

    loadOrganizationTranslationGeneratorMock.mockResolvedValue({
      ok: true,
      project: { name: project.name, translationContext: project.translationContext },
      translateStringJob: vi.fn(async () => ({
        translations: [{ locale: "fr", text: "Bonjour" }],
      })),
    });

    const run = await createAgentRun({
      organizationId: project.organizationId,
      providerKind: "smartling",
      externalJobId: "smartling-job-1",
      kind: "translate",
      inputSnapshot: { projectId: project.id, action: "translate_with_agent" },
    });

    const result = await executeProviderAgentTranslation({
      agentRunId: run.id,
      organizationId: project.organizationId,
    });

    expect(result.ok).toBe(true);
    expect(pullExternalTmsTaskContentMock).toHaveBeenCalledWith(
      expect.objectContaining({
        providerKind: "smartling",
        externalJobId: "smartling-job-1",
      }),
    );
  });

  it("fails when projectId is missing from the input snapshot", async () => {
    const project = await createExternalTmsProject();

    const run = await createAgentRun({
      organizationId: project.organizationId,
      providerKind: "crowdin",
      externalJobId: "task-2",
      kind: "translate",
      inputSnapshot: { action: "translate_with_agent" },
    });

    const result = await executeProviderAgentTranslation({
      agentRunId: run.id,
      organizationId: project.organizationId,
    });

    expect(result).toMatchObject({
      ok: false,
      code: "missing_project_id",
    });
  });

  it("fails the agent run when startAgentRun throws", async () => {
    const project = await createExternalTmsProject();

    const startSpy = vi
      .spyOn(agentRuns, "startAgentRun")
      .mockRejectedValueOnce(new Error("db unavailable"));

    const run = await createAgentRun({
      organizationId: project.organizationId,
      providerKind: "crowdin",
      externalJobId: "task-start-fail",
      kind: "translate",
      inputSnapshot: { projectId: project.id, action: "translate_with_agent" },
    });

    const result = await executeProviderAgentTranslation({
      agentRunId: run.id,
      organizationId: project.organizationId,
    });

    startSpy.mockRestore();

    expect(result).toMatchObject({
      ok: false,
      code: "agent_run_start_failed",
    });
    expect(pullExternalTmsTaskContentMock).not.toHaveBeenCalled();

    const failed = await getAgentRun({
      runId: run.id,
      organizationId: project.organizationId,
    });

    expect(failed?.status).toBe("failed");
    expect(failed?.outputSummary).toMatchObject({ code: "agent_run_start_failed" });
  });

  it("fails when the translation project no longer exists", async () => {
    const project = await createExternalTmsProject();

    pullExternalTmsTaskContentMock.mockResolvedValue({
      runId: "pull-run-missing-project",
      counts: { unitsDiscovered: 1, translationsDiscovered: 0, approvedTranslations: 0 },
      content: {
        externalJobId: "task-missing-project",
        sourceLocale: "en",
        targetLocales: ["fr"],
        units: [
          {
            externalStringId: "1",
            key: "gone",
            sourceText: "Gone",
            translations: [],
          },
        ],
      },
    });

    loadOrganizationTranslationGeneratorMock.mockResolvedValue({
      ok: true,
      project: { name: project.name, translationContext: project.translationContext },
      translateStringJob: vi.fn(async () => ({
        translations: [{ locale: "fr", text: "Parti" }],
      })),
    });

    const run = await createAgentRun({
      organizationId: project.organizationId,
      providerKind: "crowdin",
      externalJobId: "task-missing-project",
      kind: "translate",
      inputSnapshot: { projectId: project.id, action: "translate_with_agent" },
    });

    await db.delete(schema.projects).where(eq(schema.projects.id, project.id));

    const result = await executeProviderAgentTranslation({
      agentRunId: run.id,
      organizationId: project.organizationId,
    });

    expect(result).toMatchObject({
      ok: false,
      code: "translation_project_not_found",
    });

    const failed = await getAgentRun({
      runId: run.id,
      organizationId: project.organizationId,
    });

    expect(failed?.status).toBe("failed");
    expect(failed?.outputSummary).toMatchObject({
      code: "translation_project_not_found",
      pullRunId: "pull-run-missing-project",
    });
    expect(failed?.warnings).toEqual(expect.arrayContaining([expect.stringContaining(project.id)]));
  });

  it("returns idempotent success when the agent run already completed", async () => {
    const project = await createExternalTmsProject();

    const run = await createAgentRun({
      organizationId: project.organizationId,
      providerKind: "crowdin",
      externalJobId: "task-already-done",
      kind: "translate",
      inputSnapshot: { projectId: project.id, action: "translate_with_agent" },
    });

    await startAgentRun({
      runId: run.id,
      organizationId: project.organizationId,
    });

    await completeAgentRun({
      runId: run.id,
      organizationId: project.organizationId,
      outputSummary: {
        pullRunId: "pull-run-done",
        proposedCount: 2,
        unitsProcessed: 3,
        skippedExistingLocales: 1,
      },
    });

    const result = await executeProviderAgentTranslation({
      agentRunId: run.id,
      organizationId: project.organizationId,
    });

    expect(result).toMatchObject({
      ok: true,
      alreadyCompleted: true,
      proposedCount: 2,
      unitsProcessed: 3,
      skippedExistingLocales: 1,
      pullRunId: "pull-run-done",
    });
    expect(pullExternalTmsTaskContentMock).not.toHaveBeenCalled();
  });

  it("retries a running agent run after a worker crash", async () => {
    const project = await createExternalTmsProject();

    pullExternalTmsTaskContentMock.mockResolvedValue({
      runId: "pull-run-retry",
      counts: { unitsDiscovered: 1, translationsDiscovered: 0, approvedTranslations: 0 },
      content: {
        externalJobId: "task-retry",
        sourceLocale: "en",
        targetLocales: ["fr"],
        units: [
          {
            externalStringId: "1",
            key: "retry",
            sourceText: "Retry me",
            translations: [],
          },
        ],
      },
    });

    loadOrganizationTranslationGeneratorMock.mockResolvedValue({
      ok: true,
      project: { name: project.name, translationContext: project.translationContext },
      translateStringJob: vi.fn(async () => ({
        translations: [{ locale: "fr", text: "Reessayer" }],
      })),
    });

    const run = await createAgentRun({
      organizationId: project.organizationId,
      providerKind: "crowdin",
      externalJobId: "task-retry",
      kind: "translate",
      inputSnapshot: { projectId: project.id, action: "translate_with_agent" },
    });

    await startAgentRun({
      runId: run.id,
      organizationId: project.organizationId,
    });

    const result = await executeProviderAgentTranslation({
      agentRunId: run.id,
      organizationId: project.organizationId,
    });

    expect(result).toMatchObject({
      ok: true,
      proposedCount: 1,
      unitsProcessed: 1,
    });

    const completed = await getAgentRun({
      runId: run.id,
      organizationId: project.organizationId,
    });

    expect(completed?.status).toBe("succeeded");
  });

  it("stops managed translation when the organization lacks AI features", async () => {
    const project = await createExternalTmsProject();
    const translateStringJob = vi.fn(async () => ({
      translations: [{ locale: "fr", text: "Bonjour" }],
    }));

    pullExternalTmsTaskContentMock.mockResolvedValue({
      runId: "pull-run-ai-features",
      counts: { unitsDiscovered: 1, translationsDiscovered: 0, approvedTranslations: 0 },
      content: {
        externalJobId: "task-ai-features",
        sourceLocale: "en",
        targetLocales: ["fr"],
        units: [
          {
            externalStringId: "1",
            key: "hello",
            sourceText: "Hello",
            translations: [],
          },
        ],
      },
    });
    loadOrganizationTranslationGeneratorMock.mockResolvedValue({
      ok: true,
      project: { name: project.name, translationContext: project.translationContext },
      translateStringJob,
    });
    ensureAiFeaturesAllowedMock.mockResolvedValue({
      ok: false,
      error: {
        code: "ai_features_required",
        message: "AI features are not included in your current plan.",
      },
    });

    const run = await createAgentRun({
      organizationId: project.organizationId,
      providerKind: "crowdin",
      externalJobId: "task-ai-features",
      kind: "translate",
      inputSnapshot: { projectId: project.id, action: "translate_with_agent" },
    });

    const result = await executeProviderAgentTranslation({
      agentRunId: run.id,
      organizationId: project.organizationId,
    });

    expect(result).toMatchObject({
      ok: false,
      code: "ai_features_required",
    });
    expect(ensureAiFeaturesAllowedMock).toHaveBeenCalledWith({
      organizationId: project.organizationId,
      capability: "translation",
    });
    expect(translateStringJob).not.toHaveBeenCalled();

    const failed = await getAgentRun({
      runId: run.id,
      organizationId: project.organizationId,
    });
    expect(failed?.status).toBe("failed");
    expect(failed?.outputSummary).toMatchObject({
      code: "ai_features_required",
      pullRunId: "pull-run-ai-features",
    });
  });
});
