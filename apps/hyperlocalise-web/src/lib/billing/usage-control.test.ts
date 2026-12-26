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

import { createAuthTestFixture } from "@/api/test-auth.fixture";
import { serverAnalytics } from "@/lib/analytics/server";
import { PRODUCT_USAGE_ANALYTICS_EVENTS } from "@/lib/analytics/events";
import { db, schema } from "@/lib/database/client";
import { isErr } from "@/lib/primitives/result/results";
import {
  completeAndTrackBillableUsage,
  markUsageEventSucceededByOperationKey,
  reserveUsageEvent,
  trackAiCreditUsageInAutumn,
  trackUsageEventInAutumnByOperationKey,
  usageFeatureIds,
} from "./usage-control";

const authFixture = createAuthTestFixture();

beforeAll(async () => {
  await db.$client.query("select 1");
});

afterEach(async () => {
  vi.restoreAllMocks();
  await authFixture.cleanup();
});

async function createOrganization() {
  const { organization } = await authFixture.createLocalWorkosIdentity();
  return organization;
}

async function reservedUsageEvent(operationKey = `usage_${randomUUID()}`) {
  const organization = await createOrganization();
  const eventResult = await reserveUsageEvent({
    organizationId: organization.id,
    featureId: usageFeatureIds.translationJobs,
    operationKey,
    source: "translation_job_create",
    quantity: 1,
  });
  if (isErr(eventResult)) {
    throw new Error(eventResult.error.code);
  }

  return { event: eventResult.value, operationKey, organization };
}

async function getUsageEvent(operationKey: string) {
  const [event] = await db
    .select()
    .from(schema.usageEvents)
    .where(eq(schema.usageEvents.operationKey, operationKey))
    .limit(1);

  return event;
}

describe("usage-control", () => {
  it("reserves usage events idempotently by operation key", async () => {
    const organization = await createOrganization();
    const operationKey = `usage_${randomUUID()}`;

    const first = await reserveUsageEvent({
      organizationId: organization.id,
      featureId: usageFeatureIds.translationJobs,
      operationKey,
      source: "translation_job_create",
      quantity: 1,
    });
    const second = await reserveUsageEvent({
      organizationId: organization.id,
      featureId: usageFeatureIds.translationJobs,
      operationKey,
      source: "translation_job_create",
      quantity: 1,
    });

    const rows = await db
      .select({ id: schema.usageEvents.id })
      .from(schema.usageEvents)
      .where(eq(schema.usageEvents.operationKey, operationKey));

    if (isErr(first) || isErr(second)) {
      throw new Error("Expected usage event reservations to succeed");
    }

    expect(second.value.id).toBe(first.value.id);
    expect(rows).toHaveLength(1);
  });

  it("emits product usage analytics when a translation job usage event is first reserved", async () => {
    const organization = await createOrganization();
    const operationKey = `usage_${randomUUID()}`;
    const trackSpy = vi.spyOn(serverAnalytics, "track").mockImplementation(() => {});

    const first = await reserveUsageEvent({
      organizationId: organization.id,
      featureId: usageFeatureIds.translationJobs,
      operationKey,
      source: "translation_job_create",
      quantity: 1,
    });
    const second = await reserveUsageEvent({
      organizationId: organization.id,
      featureId: usageFeatureIds.translationJobs,
      operationKey,
      source: "translation_job_create",
      quantity: 1,
    });

    if (isErr(first) || isErr(second)) {
      throw new Error("Expected usage event reservations to succeed");
    }

    expect(trackSpy).toHaveBeenCalledTimes(1);
    expect(trackSpy).toHaveBeenCalledWith(PRODUCT_USAGE_ANALYTICS_EVENTS.translationJobCreated, {
      status: "created",
      source: "translation_job",
    });
  });

  it("returns an error when marking a missing usage event succeeded", async () => {
    const operationKey = `missing_${randomUUID()}`;
    const result = await markUsageEventSucceededByOperationKey({ operationKey });

    expect(result).toMatchObject({
      ok: false,
      error: {
        code: "usage_event_not_found",
        operationKey,
      },
    });
  });

  it("posts succeeded usage events to Autumn before marking tracking succeeded", async () => {
    const { operationKey, organization } = await reservedUsageEvent();
    const markResult = await markUsageEventSucceededByOperationKey({ operationKey });
    expect(isErr(markResult)).toBe(false);

    const fetchFn = vi.fn(
      async () => new Response("{}", { status: 200 }),
    ) as unknown as typeof fetch;

    const trackResult = await trackUsageEventInAutumnByOperationKey({
      operationKey,
      autumnApiKey: "am_sk_test",
      fetchFn,
    });
    expect(trackResult).toMatchObject({
      ok: true,
      value: { status: "tracking_succeeded" },
    });

    expect(fetchFn).toHaveBeenCalledOnce();
    const [requestUrl, requestInit] = vi.mocked(fetchFn).mock.calls[0] ?? [];
    expect(requestUrl).toBe("https://api.useautumn.com/v1/balances.track");
    expect(requestInit).toMatchObject({
      method: "POST",
      headers: {
        Authorization: "Bearer am_sk_test",
        "Content-Type": "application/json",
        "x-api-version": "2.2.0",
      },
    });
    const requestBody = requestInit?.body;
    if (typeof requestBody !== "string") {
      throw new Error("Expected JSON string request body");
    }
    expect(JSON.parse(requestBody)).toMatchObject({
      customer_id: organization.id,
      feature_id: "translation_jobs",
      value: 1,
      idempotency_key: operationKey,
      properties: {
        operation_key: operationKey,
        source: "translation_job_create",
      },
    });

    await expect(getUsageEvent(operationKey)).resolves.toMatchObject({
      status: "tracking_succeeded",
      autumnTrackError: null,
      autumnTrackedAt: expect.any(Date),
    });
  });

  it("tracks reserved feature balances by feature_id and keeps event names in properties", async () => {
    const { operationKey, organization } = await reservedUsageEvent();
    const markResult = await markUsageEventSucceededByOperationKey({
      operationKey,
      quantity: 1,
      dimensions: { autumn_event_name: "translation_job.completed" },
    });
    expect(isErr(markResult)).toBe(false);

    const fetchFn = vi.fn(
      async () => new Response("{}", { status: 200 }),
    ) as unknown as typeof fetch;

    const trackResult = await trackUsageEventInAutumnByOperationKey({
      operationKey,
      autumnApiKey: "am_sk_test",
      fetchFn,
    });
    expect(trackResult).toMatchObject({
      ok: true,
      value: { status: "tracking_succeeded" },
    });

    const [, requestInit] = vi.mocked(fetchFn).mock.calls[0] ?? [];
    const requestBody = requestInit?.body;
    if (typeof requestBody !== "string") {
      throw new Error("Expected JSON string request body");
    }
    const parsedBody = JSON.parse(requestBody);
    expect(parsedBody).toMatchObject({
      customer_id: organization.id,
      feature_id: "translation_jobs",
      value: 1,
      idempotency_key: operationKey,
      properties: {
        event_name: "translation_job.completed",
      },
    });
    expect(parsedBody).not.toHaveProperty("event_name");
  });

  it("tracks AI credit usage with model id and input/output tokens", async () => {
    const { operationKey, organization } = await reservedUsageEvent();
    const trackTokens = vi.fn(async () => ({ value: 0.012 }));

    const trackResult = await trackAiCreditUsageInAutumn({
      organizationId: organization.id,
      parentOperationKey: operationKey,
      tokenUsage: { inputTokens: 40, outputTokens: 60, totalTokens: 100 },
      meter: { lineItemId: "ai.translate.tokens" },
      source: "translation_job_complete",
      modelId: "openai/gpt-6-luna",
      credentialSource: "gateway",
      autumnApiKey: "am_sk_test",
      trackTokens,
    });

    expect(trackResult).toMatchObject({
      ok: true,
      value: { status: "tracking_succeeded" },
    });
    expect(trackTokens).toHaveBeenCalledWith({
      customerId: organization.id,
      modelId: "openai/gpt-6-luna",
      inputTokens: 40,
      outputTokens: 60,
    });
    await expect(getUsageEvent(`${operationKey}:ai_tokens`)).resolves.toMatchObject({
      featureId: "ai_tokens",
      status: "tracking_succeeded",
      modelId: "openai/gpt-6-luna",
      quantity: 100,
    });
  });

  it("charges the tokens of each model of a job under its own key", async () => {
    const { operationKey, organization } = await reservedUsageEvent();
    const tokens = { inputTokens: 40, outputTokens: 60, totalTokens: 100 };
    const claude = {
      ...tokens,
      modelId: "anthropic/claude-sonnet-4-6",
      credentialSource: "byok" as const,
    };

    await completeAndTrackBillableUsage({
      organizationId: organization.id,
      operationKey,
      autumnEventName: "translation_job.completed",
      unit: "job",
      tokenUsage: tokens,
      aiCreditModelId: "openai/gpt-6-luna",
      aiCreditCredentialSource: "byok",
      otherModelUsage: [claude],
      meter: { lineItemId: "ai.translate.tokens" },
      aiCreditSource: "translation_job_complete",
    });

    const charged = await db
      .select({ modelId: schema.usageEvents.modelId })
      .from(schema.usageEvents)
      .where(
        and(
          eq(schema.usageEvents.organizationId, organization.id),
          eq(schema.usageEvents.featureId, "ai_tokens"),
        ),
      );
    expect(new Set(charged.map(({ modelId }) => modelId))).toEqual(
      new Set(["anthropic/claude-sonnet-4-6", "openai/gpt-6-luna"]),
    );
  });

  it("charges AI credit once when a finished charge is repeated", async () => {
    const { operationKey, organization } = await reservedUsageEvent();
    const trackTokens = vi.fn(async () => ({ value: 0.012 }));
    const trackSpy = vi.spyOn(serverAnalytics, "track").mockImplementation(() => {});
    const charge = () =>
      trackAiCreditUsageInAutumn({
        organizationId: organization.id,
        parentOperationKey: operationKey,
        tokenUsage: { inputTokens: 40, outputTokens: 60, totalTokens: 100 },
        source: "translation_job_complete",
        meter: { lineItemId: "ai.translate.tokens" },
        modelId: "openai/gpt-6-luna",
        credentialSource: "gateway",
        autumnApiKey: "am_sk_test",
        trackTokens,
      });

    await expect(charge()).resolves.toMatchObject({
      ok: true,
      value: { status: "tracking_succeeded" },
    });
    await expect(charge()).resolves.toMatchObject({
      ok: true,
      value: { status: "already_tracked" },
    });

    expect(trackTokens).toHaveBeenCalledTimes(1);
    expect(
      trackSpy.mock.calls.filter(
        ([event]) => event === PRODUCT_USAGE_ANALYTICS_EVENTS.aiTokensConsumed,
      ),
    ).toHaveLength(1);
    await expect(getUsageEvent(`${operationKey}:ai_tokens`)).resolves.toMatchObject({
      status: "tracking_succeeded",
      amountUsd: "0.012000000",
    });
  });

  it("charges AI credit on a repeat when the first charge failed", async () => {
    const { operationKey, organization } = await reservedUsageEvent();
    const trackTokens = vi
      .fn(async () => ({ value: 0.012 }))
      .mockRejectedValueOnce(new Error("Autumn usage tracking failed with HTTP 500"));
    const charge = () =>
      trackAiCreditUsageInAutumn({
        organizationId: organization.id,
        parentOperationKey: operationKey,
        tokenUsage: { inputTokens: 40, outputTokens: 60, totalTokens: 100 },
        source: "translation_job_complete",
        meter: { lineItemId: "ai.translate.tokens" },
        modelId: "openai/gpt-6-luna",
        credentialSource: "gateway",
        autumnApiKey: "am_sk_test",
        trackTokens,
      });

    await expect(charge()).resolves.toMatchObject({ ok: false });
    await expect(charge()).resolves.toMatchObject({
      ok: true,
      value: { status: "tracking_succeeded" },
    });

    expect(trackTokens).toHaveBeenCalledTimes(2);
  });

  it("records what Autumn took when the balance covers only part of the price", async () => {
    const { operationKey, organization } = await reservedUsageEvent();

    await trackAiCreditUsageInAutumn({
      organizationId: organization.id,
      parentOperationKey: operationKey,
      tokenUsage: { inputTokens: 40, outputTokens: 60, totalTokens: 100 },
      meter: { lineItemId: "ai.translate.tokens" },
      source: "translation_job_complete",
      modelId: "openai/gpt-6-luna",
      credentialSource: "gateway",
      autumnApiKey: "am_sk_test",
      trackTokens: vi.fn(async () => ({
        value: 0.5,
        balance: { unlimited: false },
        deductions: [{ featureId: "ai_tokens", value: 0.125 }],
      })),
    });

    await expect(getUsageEvent(`${operationKey}:ai_tokens`)).resolves.toMatchObject({
      status: "tracking_succeeded",
      amountUsd: "0.125000000",
    });
  });

  it("stores extra details such as the project on the AI token row", async () => {
    const { operationKey, organization } = await reservedUsageEvent();

    await trackAiCreditUsageInAutumn({
      organizationId: organization.id,
      parentOperationKey: operationKey,
      tokenUsage: { inputTokens: 40, outputTokens: 60, totalTokens: 100 },
      meter: { lineItemId: "ai.translate.tokens" },
      source: "content_editor_ai_suggestion",
      modelId: "openai/gpt-6-luna",
      credentialSource: "gateway",
      dimensions: { project_id: "project-1", unit: "overridden" },
      autumnApiKey: "am_sk_test",
      trackTokens: vi.fn(async () => ({ value: 0.012 })),
    });

    const row = await getUsageEvent(`${operationKey}:ai_tokens`);
    expect(row?.dimensions).toMatchObject({
      project_id: "project-1",
      unit: "model_tokens",
      autumn_event_name: "ai_tokens.consumed",
    });
  });

  it("refuses to track AI tokens without a model id", async () => {
    const { operationKey, organization } = await reservedUsageEvent();
    const trackTokens = vi.fn(async () => ({ value: 0.01 }));

    const trackResult = await trackAiCreditUsageInAutumn({
      organizationId: organization.id,
      parentOperationKey: operationKey,
      tokenUsage: { inputTokens: 40, outputTokens: 60, totalTokens: 100 },
      meter: { lineItemId: "ai.translate.tokens" },
      source: "translation_job_complete",
      autumnApiKey: "am_sk_test",
      trackTokens,
    });

    expect(trackResult).toMatchObject({
      ok: false,
      error: { code: "ai_credit_pricing_not_configured" },
    });
    expect(trackTokens).not.toHaveBeenCalled();
  });

  it("records BYOK AI credit usage at zero tokens without calling Autumn", async () => {
    const { operationKey, organization } = await reservedUsageEvent();
    const trackTokens = vi.fn(async () => ({ value: 1 }));

    const trackResult = await trackAiCreditUsageInAutumn({
      organizationId: organization.id,
      parentOperationKey: operationKey,
      tokenUsage: { inputTokens: 40, outputTokens: 60, totalTokens: 100 },
      meter: { lineItemId: "ai.translate.tokens" },
      source: "translation_job_complete",
      modelId: "anthropic/claude-sonnet-4.6",
      credentialSource: "byok",
      autumnApiKey: "am_sk_test",
      trackTokens,
    });

    expect(trackResult).toMatchObject({
      ok: true,
      value: { status: "tracking_succeeded" },
    });
    expect(trackTokens).not.toHaveBeenCalled();
    await expect(getUsageEvent(`${operationKey}:ai_tokens`)).resolves.toMatchObject({
      featureId: "ai_tokens",
      status: "tracking_succeeded",
      credentialSource: "byok",
      amountUsd: "0.000000000",
    });
  });

  it("emits product usage analytics when a billed feature completes", async () => {
    const { operationKey, organization } = await reservedUsageEvent();
    const trackSpy = vi.spyOn(serverAnalytics, "track").mockImplementation(() => {});
    const fetchFn = vi
      .fn()
      .mockResolvedValue(new Response("{}", { status: 200 })) as unknown as typeof fetch;

    await completeAndTrackBillableUsage({
      organizationId: organization.id,
      operationKey,
      autumnEventName: "translation_job.completed",
      unit: "job",
      tokenUsage: { inputTokens: 10, outputTokens: 20, totalTokens: 30 },
      meter: { lineItemId: "ai.translate.tokens" },
      aiCreditModelId: "openai/gpt-6-luna",
      aiCreditCredentialSource: "gateway",
      aiCreditSource: "translation_job_complete",
      autumnApiKey: "am_sk_test",
      fetchFn,
      trackTokens: vi.fn(async () => ({ value: 0.01 })),
    });

    expect(trackSpy).toHaveBeenCalledWith(PRODUCT_USAGE_ANALYTICS_EVENTS.translationJobCompleted, {
      status: "succeeded",
      source: "translation_job",
    });
    expect(trackSpy).toHaveBeenCalledWith(PRODUCT_USAGE_ANALYTICS_EVENTS.aiTokensConsumed, {
      source: "translation_job",
      token_band: "low",
    });
  });

  it("marks tracking failed when Autumn rejects the usage event", async () => {
    const { operationKey } = await reservedUsageEvent();
    const markResult = await markUsageEventSucceededByOperationKey({ operationKey });
    expect(isErr(markResult)).toBe(false);

    const fetchFn = vi.fn(
      async () => new Response("bad", { status: 500 }),
    ) as unknown as typeof fetch;

    const trackResult = await trackUsageEventInAutumnByOperationKey({
      operationKey,
      autumnApiKey: "am_sk_test",
      fetchFn,
    });

    expect(trackResult).toMatchObject({
      ok: false,
      error: {
        code: "autumn_usage_tracking_failed",
        operationKey,
        message: "Autumn usage tracking failed with HTTP 500",
        httpStatus: 500,
      },
    });

    await expect(getUsageEvent(operationKey)).resolves.toMatchObject({
      status: "tracking_failed",
      autumnTrackError: "Autumn usage tracking failed with HTTP 500",
    });
  });

  it("settles AI credit even when the parent feature meter fails", async () => {
    const { operationKey, organization } = await reservedUsageEvent();
    const fetchFn = vi
      .fn()
      .mockResolvedValueOnce(new Response("bad", { status: 500 })) as unknown as typeof fetch;
    const trackTokens = vi.fn(async () => ({ value: 0.01 }));

    const trackResult = await completeAndTrackBillableUsage({
      organizationId: organization.id,
      operationKey,
      autumnEventName: "translation_job.completed",
      unit: "job",
      tokenUsage: { inputTokens: 10, outputTokens: 20, totalTokens: 30 },
      meter: { lineItemId: "ai.translate.tokens" },
      aiCreditModelId: "openai/gpt-6-luna",
      aiCreditCredentialSource: "gateway",
      autumnApiKey: "am_sk_test",
      fetchFn,
      trackTokens,
    });

    expect(trackResult).toMatchObject({
      ok: false,
      error: {
        code: "autumn_usage_tracking_failed",
        operationKey,
      },
    });
    await expect(getUsageEvent(operationKey)).resolves.toMatchObject({
      status: "tracking_failed",
    });
    await expect(getUsageEvent(`${operationKey}:ai_tokens`)).resolves.toMatchObject({
      status: "tracking_succeeded",
    });
  });

  it("returns AI credit tracking failure after the feature meter succeeds", async () => {
    const { operationKey, organization } = await reservedUsageEvent();
    const fetchFn = vi
      .fn()
      .mockResolvedValueOnce(new Response("{}", { status: 200 })) as unknown as typeof fetch;
    const trackTokens = vi.fn(async () => {
      throw new Error("Autumn usage tracking failed with HTTP 500");
    });

    const trackResult = await completeAndTrackBillableUsage({
      organizationId: organization.id,
      operationKey,
      autumnEventName: "translation_job.completed",
      unit: "job",
      tokenUsage: { inputTokens: 10, outputTokens: 20, totalTokens: 30 },
      meter: { lineItemId: "ai.translate.tokens" },
      aiCreditModelId: "openai/gpt-6-luna",
      aiCreditCredentialSource: "gateway",
      autumnApiKey: "am_sk_test",
      fetchFn,
      trackTokens,
    });

    expect(trackResult).toMatchObject({
      ok: false,
      error: {
        code: "autumn_usage_tracking_failed",
        operationKey: `${operationKey}:ai_tokens`,
      },
    });
    await expect(getUsageEvent(operationKey)).resolves.toMatchObject({
      status: "tracking_succeeded",
    });
    await expect(getUsageEvent(`${operationKey}:ai_tokens`)).resolves.toMatchObject({
      status: "tracking_failed",
    });
  });

  it("does not track reserved events before they are marked succeeded", async () => {
    const { operationKey } = await reservedUsageEvent();
    const fetchFn = vi.fn(
      async () => new Response("{}", { status: 200 }),
    ) as unknown as typeof fetch;

    const trackResult = await trackUsageEventInAutumnByOperationKey({
      operationKey,
      autumnApiKey: "am_sk_test",
      fetchFn,
    });

    expect(trackResult).toMatchObject({
      ok: false,
      error: {
        code: "usage_event_not_trackable",
        operationKey,
        status: "reserved",
      },
    });

    expect(fetchFn).not.toHaveBeenCalled();
  });
});
