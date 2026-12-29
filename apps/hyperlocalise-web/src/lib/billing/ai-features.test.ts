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
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const {
  autoTopupIsComingMock,
  autumnCheckMock,
  organizationHasOwnModelKeyMock,
  readAiDisabledByMock,
} = vi.hoisted(() => ({
  autoTopupIsComingMock: vi.fn(),
  autumnCheckMock: vi.fn(),
  organizationHasOwnModelKeyMock: vi.fn(),
  readAiDisabledByMock: vi.fn(),
}));

vi.mock("@/lib/billing/auto-topup", () => ({ autoTopupIsComing: autoTopupIsComingMock }));

vi.mock("autumn-js", () => ({
  Autumn: class Autumn {
    check(...args: unknown[]) {
      return autumnCheckMock(...args);
    }
  },
}));

vi.mock("@/lib/ai/ai-policy", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/ai/ai-policy")>()),
  readAiDisabledBy: readAiDisabledByMock,
}));

vi.mock("@/lib/billing/autumn-config", () => ({
  getAutumnApiUrl: () => undefined,
  getAutumnSecretKey: () => undefined,
}));

vi.mock("@/lib/providers/organization-language-model", () => ({
  organizationHasOwnModelKey: organizationHasOwnModelKeyMock,
}));

const { storedPreferencesMock } = vi.hoisted(() => ({ storedPreferencesMock: vi.fn() }));
vi.mock("@/lib/providers/model-preferences", () => ({ storedPreferences: storedPreferencesMock }));

import {
  AI_CREDIT_EXHAUSTED_CODE,
  AI_CREDIT_EXHAUSTED_MESSAGE,
  AI_FEATURES_CHECK_FAILED_CODE,
  AI_FEATURES_REQUIRED_CODE,
  AI_FEATURES_REQUIRED_MESSAGE,
  ensureAiFeaturesAllowed,
  ensureTranslationAiFeaturesAllowed,
  formatAiFeaturesRefusal,
} from "./ai-features";
import { initialPreferences } from "@/lib/providers/shared/model-preferences";

function mockAutumnChecks(allowed: { aiFeatures: boolean; aiCredit: boolean }) {
  autumnCheckMock.mockImplementation(async (params: { featureId: string }) => ({
    allowed: params.featureId === "ai_tokens" ? allowed.aiCredit : allowed.aiFeatures,
  }));
}

describe("ensureAiFeaturesAllowed", () => {
  beforeEach(() => {
    readAiDisabledByMock.mockResolvedValue(null);
    organizationHasOwnModelKeyMock.mockResolvedValue(false);
  });

  afterEach(() => {
    autumnCheckMock.mockReset();
    organizationHasOwnModelKeyMock.mockReset();
  });

  it.each([
    [true, true],
    [false, false],
  ])("allows work at an empty balance when a top-up is coming: %s", async (isComing, ok) => {
    mockAutumnChecks({ aiFeatures: true, aiCredit: false });
    autoTopupIsComingMock.mockResolvedValueOnce(isComing);

    const result = await ensureAiFeaturesAllowed({
      organizationId: "org_123",
      projectId: "project_1",
      autumnApiKey: "autumn_key",
    });

    expect(result.ok).toBe(ok);
    expect(autoTopupIsComingMock).toHaveBeenCalledWith("org_123", "autumn_key");
  });

  it("allows in tests when no Autumn key is provided", async () => {
    const result = await ensureAiFeaturesAllowed({
      organizationId: "org_123",
      projectId: "project_1",
    });

    expect(result.ok).toBe(true);
    expect(autumnCheckMock).not.toHaveBeenCalled();
  });

  it.each([
    ["workspace", "AI is switched off for this workspace."],
    ["team", "AI is switched off for this project's team."],
    ["project", "AI is switched off for this project."],
  ])("denies when AI is off for the %s, before it looks at the plan", async (level, message) => {
    readAiDisabledByMock.mockResolvedValue(level);

    const result = await ensureAiFeaturesAllowed({
      organizationId: "org_123",
      projectId: "project_1",
      autumnApiKey: "autumn_key",
      modelSource: "byok",
    });

    expect(result).toMatchObject({ ok: false, error: { code: "ai_disabled", message } });
    if (!result.ok) expect(formatAiFeaturesRefusal(result.error)).toBe(message);
    expect(readAiDisabledByMock).toHaveBeenCalledWith(
      expect.objectContaining({ organizationId: "org_123", projectId: "project_1" }),
    );
    expect(autumnCheckMock).not.toHaveBeenCalled();
  });

  it("denies when the switches cannot be read", async () => {
    readAiDisabledByMock.mockRejectedValue(new Error("connection lost"));

    const result = await ensureAiFeaturesAllowed({ organizationId: "org_123", projectId: null });

    expect(result).toMatchObject({ ok: false, error: { code: AI_FEATURES_CHECK_FAILED_CODE } });
  });

  it("denies when the Autumn key is empty", async () => {
    const result = await ensureAiFeaturesAllowed({
      organizationId: "org_123",
      projectId: "project_1",
      autumnApiKey: "",
    });

    expect(result).toMatchObject({
      ok: false,
      error: { code: AI_FEATURES_REQUIRED_CODE },
    });
    expect(autumnCheckMock).not.toHaveBeenCalled();
  });

  it("allows when Autumn reports the feature is enabled and AI credit is left", async () => {
    mockAutumnChecks({ aiFeatures: true, aiCredit: true });

    const result = await ensureAiFeaturesAllowed({
      organizationId: "org_123",
      projectId: "project_1",
      autumnApiKey: "am_sk_test",
    });

    expect(result.ok).toBe(true);
    expect(autumnCheckMock).toHaveBeenCalledWith({
      customerId: "org_123",
      featureId: "ai_features",
    });
    expect(autumnCheckMock).toHaveBeenCalledWith({
      customerId: "org_123",
      featureId: "ai_tokens",
      requiredBalance: 0.01,
    });
  });

  it.each(["managed", "byok"] as const)(
    "checks the selected %s source independently of the workspace key",
    async (modelSource) => {
      organizationHasOwnModelKeyMock.mockResolvedValue(modelSource === "managed");
      mockAutumnChecks({ aiFeatures: true, aiCredit: false });
      const result = await ensureAiFeaturesAllowed({
        organizationId: "org_123",
        projectId: "project_1",
        autumnApiKey: "am_sk_test",
        modelSource,
      });
      expect(result.ok).toBe(modelSource === "byok");
      expect(organizationHasOwnModelKeyMock).not.toHaveBeenCalled();
    },
  );

  it("denies when the AI credit is used up", async () => {
    mockAutumnChecks({ aiFeatures: true, aiCredit: false });

    const result = await ensureAiFeaturesAllowed({
      organizationId: "org_123",
      projectId: "project_1",
      autumnApiKey: "am_sk_test",
    });

    expect(result).toMatchObject({
      ok: false,
      error: { code: AI_CREDIT_EXHAUSTED_CODE, message: AI_CREDIT_EXHAUSTED_MESSAGE },
    });
    expect(organizationHasOwnModelKeyMock).toHaveBeenCalledWith("org_123", "ask");
  });

  it("skips the AI credit check when the workspace has its own model key", async () => {
    organizationHasOwnModelKeyMock.mockResolvedValue(true);
    mockAutumnChecks({ aiFeatures: true, aiCredit: false });

    const result = await ensureAiFeaturesAllowed({
      organizationId: "org_123",
      projectId: "project_1",
      autumnApiKey: "am_sk_test",
    });

    expect(result.ok).toBe(true);
    expect(autumnCheckMock).toHaveBeenCalledTimes(1);
    expect(autumnCheckMock).toHaveBeenCalledWith({
      customerId: "org_123",
      featureId: "ai_features",
    });
  });

  it("reports the plan before the AI credit when both deny", async () => {
    mockAutumnChecks({ aiFeatures: false, aiCredit: false });

    const result = await ensureAiFeaturesAllowed({
      organizationId: "org_123",
      projectId: "project_1",
      autumnApiKey: "am_sk_test",
    });

    expect(result).toMatchObject({
      ok: false,
      error: { code: AI_FEATURES_REQUIRED_CODE },
    });
  });

  it("denies when Autumn reports the feature is disabled", async () => {
    mockAutumnChecks({ aiFeatures: false, aiCredit: true });

    const result = await ensureAiFeaturesAllowed({
      organizationId: "org_123",
      projectId: "project_1",
      autumnApiKey: "am_sk_test",
    });

    expect(result).toMatchObject({
      ok: false,
      error: { code: AI_FEATURES_REQUIRED_CODE },
    });
  });

  it("fails closed when Autumn throws", async () => {
    autumnCheckMock.mockRejectedValue(new Error("autumn unavailable"));

    const result = await ensureAiFeaturesAllowed({
      organizationId: "org_123",
      projectId: "project_1",
      autumnApiKey: "am_sk_test",
    });

    expect(result).toMatchObject({
      ok: false,
      error: {
        code: AI_FEATURES_CHECK_FAILED_CODE,
        message: "autumn unavailable",
      },
    });
  });

  it("fails closed when only the AI credit check throws", async () => {
    autumnCheckMock.mockImplementation(async (params: { featureId: string }) => {
      if (params.featureId === "ai_tokens") {
        throw new Error("Request timed out");
      }
      return { allowed: true };
    });

    const result = await ensureAiFeaturesAllowed({
      organizationId: "org_123",
      projectId: "project_1",
      autumnApiKey: "am_sk_test",
    });

    expect(result).toMatchObject({
      ok: false,
      error: { code: AI_FEATURES_CHECK_FAILED_CODE, message: "Request timed out" },
    });
  });

  it("fails closed when the own-key lookup throws, without the database's message", async () => {
    organizationHasOwnModelKeyMock.mockRejectedValue(new Error("database unavailable"));
    mockAutumnChecks({ aiFeatures: true, aiCredit: true });

    const result = await ensureAiFeaturesAllowed({
      organizationId: "org_123",
      projectId: "project_1",
      autumnApiKey: "am_sk_test",
    });

    expect(result).toMatchObject({
      ok: false,
      error: { code: AI_FEATURES_CHECK_FAILED_CODE, message: "Unable to verify AI credit." },
    });
  });

  it("reports a plan without AI even when the credit check fails", async () => {
    autumnCheckMock.mockImplementation(async (params: { featureId: string }) => {
      if (params.featureId === "ai_tokens") {
        throw new Error("Request timed out");
      }
      return { allowed: false };
    });

    const result = await ensureAiFeaturesAllowed({
      organizationId: "org_123",
      projectId: "project_1",
      autumnApiKey: "am_sk_test",
    });

    expect(result).toMatchObject({ ok: false, error: { code: AI_FEATURES_REQUIRED_CODE } });
  });
});

describe("ensureTranslationAiFeaturesAllowed", () => {
  afterEach(() => {
    autumnCheckMock.mockReset();
    organizationHasOwnModelKeyMock.mockReset();
    storedPreferencesMock.mockReset();
  });

  it("checks the credit when one language of the job has a managed model", async () => {
    const own = { source: "byok", provider: "openai", id: "gpt-6-luna" } as const;
    storedPreferencesMock.mockResolvedValue({
      ...initialPreferences(own),
      translationByLocale: {
        ja: { source: "managed", provider: "anthropic", id: "claude-sonnet-4-6" },
      },
    });
    mockAutumnChecks({ aiFeatures: true, aiCredit: false });
    const input = {
      organizationId: "org_123",
      projectId: "project_1",
      autumnApiKey: "am_sk_test",
      metadata: undefined,
    };

    await expect(
      ensureTranslationAiFeaturesAllowed({ ...input, targetLocales: ["fr-FR", "ja-JP"] }),
    ).resolves.toMatchObject({ ok: false, error: { code: AI_CREDIT_EXHAUSTED_CODE } });
  });

  it("checks the credit by the workspace's translation preference, not its ask one", async () => {
    organizationHasOwnModelKeyMock.mockImplementation(
      async (_organizationId: string, capability: string) => capability === "ask",
    );
    mockAutumnChecks({ aiFeatures: true, aiCredit: false });

    const result = await ensureTranslationAiFeaturesAllowed({
      organizationId: "org_123",
      projectId: "project_1",
      targetLocales: ["fr-FR"],
      autumnApiKey: "am_sk_test",
      metadata: undefined,
    });

    expect(organizationHasOwnModelKeyMock).toHaveBeenCalledWith("org_123", "translation");
    expect(result).toMatchObject({ ok: false, error: { code: AI_CREDIT_EXHAUSTED_CODE } });
  });

  it("follows the job's pinned model over the workspace preference", async () => {
    organizationHasOwnModelKeyMock.mockResolvedValue(false);
    mockAutumnChecks({ aiFeatures: true, aiCredit: false });

    const result = await ensureTranslationAiFeaturesAllowed({
      organizationId: "org_123",
      projectId: "project_1",
      targetLocales: ["fr-FR"],
      autumnApiKey: "am_sk_test",
      metadata: { modelSource: "byok", modelProvider: "openai", modelId: "gpt-6-luna" },
    });

    expect(result.ok).toBe(true);
    expect(organizationHasOwnModelKeyMock).not.toHaveBeenCalled();
  });

  it("refuses a Lara job when no AI credit is left, even with a workspace key", async () => {
    organizationHasOwnModelKeyMock.mockResolvedValue(true);
    mockAutumnChecks({ aiFeatures: true, aiCredit: false });

    const result = await ensureTranslationAiFeaturesAllowed({
      organizationId: "org_123",
      projectId: "project_1",
      targetLocales: ["fr-FR"],
      autumnApiKey: "am_sk_test",
      metadata: { modelSource: "managed", modelProvider: "lara", modelId: "lara" },
    });

    expect(result).toMatchObject({ ok: false, error: { code: AI_CREDIT_EXHAUSTED_CODE } });
  });

  it("refuses a pinned model that no longer validates", async () => {
    const result = await ensureTranslationAiFeaturesAllowed({
      organizationId: "org_123",
      projectId: "project_1",
      targetLocales: ["fr-FR"],
      autumnApiKey: "am_sk_test",
      metadata: { modelSource: "managed", modelProvider: "openai", modelId: "retired" },
    });

    expect(result).toMatchObject({ ok: false, error: { code: "invalid_translation_model" } });
    expect(autumnCheckMock).not.toHaveBeenCalled();
  });
});

describe("formatAiFeaturesRefusal", () => {
  it("names the used-up AI credit", () => {
    expect(formatAiFeaturesRefusal({ code: AI_CREDIT_EXHAUSTED_CODE, message: "ignored" })).toBe(
      AI_CREDIT_EXHAUSTED_MESSAGE,
    );
  });

  it("keeps the plan wording for other refusals", () => {
    expect(
      formatAiFeaturesRefusal({ code: AI_FEATURES_CHECK_FAILED_CODE, message: "timeout" }),
    ).toBe(AI_FEATURES_REQUIRED_MESSAGE);
  });
});
