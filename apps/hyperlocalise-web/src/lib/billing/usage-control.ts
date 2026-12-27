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
import { eq, inArray } from "drizzle-orm";

import { usageFeatureIds, type UsageFeatureId } from "@/lib/billing/autumn-ids";
import {
  billableAutumnTokenUsage,
  chargedAiCreditUsd,
  formatManagedAiCreditError,
  trackAutumnAiTokens,
  type AiCreditCredentialSource,
  type AiCreditTokenUsage,
  type AutumnTrackTokensInput,
  type ManagedAiCreditError,
} from "@/lib/billing/managed-ai-credit";
import { recordAiUsage, type AiMeterUsage } from "@/lib/billing/ai-usage-meter";
import type { InvalidUsageRecordError } from "@/lib/billing/meter";
import { isUsageBillingEnabled } from "@/lib/billing/usage-billing-flag";
import { normalizeUsdAmount } from "@/lib/billing/managed-ai-pricing";
import type { DatabaseClient } from "@/lib/database/client";
import { db, schema } from "@/lib/database/client";
import { env } from "@/lib/env";
import { err, ok, type Result } from "@/lib/primitives/result/results";
import { startReportingAtAiUse } from "@/lib/reporting/reporting-start";
import {
  PRODUCT_USAGE_ANALYTICS_EVENTS,
  productUsageEventForAutumnEventName,
  productUsageSourceForAutumnEventName,
  productUsageSourceForMeterSource,
  tokenBand,
} from "@/lib/analytics/events";
import { serverAnalytics } from "@/lib/analytics/server";

const AUTUMN_API_VERSION = "2.2.0";
const AUTUMN_TRACK_USAGE_URL = "https://api.useautumn.com/v1/balances.track";

export { usageFeatureIds, type UsageFeatureId };

export type UsageEventReference = {
  id: string;
};

type UsageEventDimensions = Record<string, string | number | boolean | null>;

export type UsageEventNotFoundError = {
  code: "usage_event_not_found";
  operationKey: string;
};

export type ReserveUsageEventError = {
  code: "usage_event_reservation_failed";
  operationKey: string;
};

export type MarkUsageEventSucceededError = UsageEventNotFoundError;

export type TrackUsageEventError =
  | UsageEventNotFoundError
  | {
      code: "usage_event_not_trackable";
      operationKey: string;
      status: (typeof schema.usageEvents.$inferSelect)["status"];
    }
  | {
      code: "autumn_usage_tracking_failed";
      operationKey: string;
      message: string;
      httpStatus?: number;
    };

export type TrackUsageEventResult = {
  status: "already_tracked" | "tracking_pending" | "tracking_succeeded";
};

export type UsageControlError =
  | ReserveUsageEventError
  | MarkUsageEventSucceededError
  | TrackUsageEventError
  | ManagedAiCreditError
  | InvalidUsageRecordError;

export function formatUsageControlError(error: UsageControlError): string {
  switch (error.code) {
    case "usage_event_not_found":
      return `usage event not found for operation key ${error.operationKey}`;
    case "usage_event_reservation_failed":
      return `failed to reserve usage event for operation key ${error.operationKey}`;
    case "usage_event_not_trackable":
      return `usage event ${error.operationKey} must be succeeded before tracking, got ${error.status}`;
    case "autumn_usage_tracking_failed":
    case "invalid_usage_record":
      return error.message;
    case "ai_credit_pricing_not_configured":
      return formatManagedAiCreditError(error);
  }
}

export async function reserveUsageEvent(input: {
  db?: DatabaseClient;
  organizationId: string;
  featureId: UsageFeatureId;
  operationKey: string;
  source: string;
  quantity?: number;
  dimensions?: UsageEventDimensions;
  modelId?: string;
  credentialSource?: AiCreditCredentialSource;
  jobId?: string;
  interactionId?: string;
}): Promise<Result<UsageEventReference, ReserveUsageEventError>> {
  const reserved = await insertUsageEvent(input);
  if (!reserved.ok) return reserved;

  if (reserved.value.createdAt) {
    await announceReservedUsageEvent(input, reserved.value.createdAt);
  }
  return ok({ id: reserved.value.id });
}

type InsertedUsageEvent = UsageEventReference & {
  /** Null when the operation already had a row. */
  createdAt: Date | null;
};

async function insertUsageEvent(
  input: Parameters<typeof reserveUsageEvent>[0],
  extraValues: Partial<typeof schema.usageEvents.$inferInsert> = {},
): Promise<Result<InsertedUsageEvent, ReserveUsageEventError>> {
  const database = input.db ?? db;
  const [event] = await database
    .insert(schema.usageEvents)
    .values({
      organizationId: input.organizationId,
      featureId: input.featureId,
      operationKey: input.operationKey,
      source: input.source,
      quantity: input.quantity ?? 1,
      dimensions: input.dimensions,
      modelId: input.modelId,
      credentialSource: input.credentialSource,
      jobId: input.jobId,
      interactionId: input.interactionId,
      ...extraValues,
    })
    .onConflictDoNothing({ target: schema.usageEvents.operationKey })
    .returning({ id: schema.usageEvents.id, createdAt: schema.usageEvents.createdAt });

  if (event) return ok(event);

  const [existing] = await database
    .select({ id: schema.usageEvents.id })
    .from(schema.usageEvents)
    .where(eq(schema.usageEvents.operationKey, input.operationKey))
    .limit(1);

  if (existing) return ok({ ...existing, createdAt: null });
  return err({ code: "usage_event_reservation_failed", operationKey: input.operationKey });
}

async function announceReservedUsageEvent(
  input: { organizationId: string; featureId: UsageFeatureId },
  createdAt: Date,
) {
  if (input.featureId === usageFeatureIds.translationJobs) {
    serverAnalytics.track(PRODUCT_USAGE_ANALYTICS_EVENTS.translationJobCreated, {
      status: "created",
      source: "translation_job",
    });
  }
  // Reports' AI usage and Costs count token rows from the workspace's Reports start.
  if (input.featureId === usageFeatureIds.aiTokens) {
    await startReportingAtAiUse(input.organizationId, createdAt);
  }
}

export async function markUsageEventSucceededByOperationKey(input: {
  db?: DatabaseClient;
  operationKey: string;
  quantity?: number;
  dimensions?: UsageEventDimensions;
}): Promise<Result<void, MarkUsageEventSucceededError>> {
  const database = input.db ?? db;
  const updateValues: Partial<typeof schema.usageEvents.$inferInsert> = {
    status: "succeeded",
    autumnTrackError: null,
  };

  if (typeof input.quantity === "number") {
    updateValues.quantity = input.quantity;
  }

  if (input.dimensions) {
    updateValues.dimensions = input.dimensions;
  }

  const [event] = await database
    .update(schema.usageEvents)
    .set(updateValues)
    .where(eq(schema.usageEvents.operationKey, input.operationKey))
    .returning({ id: schema.usageEvents.id });

  if (!event) {
    return err({ code: "usage_event_not_found", operationKey: input.operationKey });
  }

  return ok(undefined);
}

function canTrackUsageEventStatus(status: (typeof schema.usageEvents.$inferSelect)["status"]) {
  return status === "succeeded" || status === "tracking_pending" || status === "tracking_failed";
}

function autumnTrackErrorMessage(error: unknown) {
  if (error instanceof Error) return error.message.slice(0, 500);
  return "autumn_tracking_failed";
}

function autumnEventName(event: typeof schema.usageEvents.$inferSelect) {
  const eventName = event.dimensions?.autumn_event_name;
  return typeof eventName === "string" && eventName.trim() ? eventName : null;
}

/**
 * Always track the reserved feature balance via `feature_id`.
 * Named Autumn events stay in properties for analytics — using `event_name` alone
 * would skip `translation_jobs` / `agent_runs` meters unless those events are
 * mapped in the Autumn dashboard.
 */
async function trackUsageEventInAutumn(input: {
  event: typeof schema.usageEvents.$inferSelect;
  apiKey: string;
  fetchFn: typeof fetch;
}): Promise<Result<void, Extract<TrackUsageEventError, { code: "autumn_usage_tracking_failed" }>>> {
  let response: Response;
  const eventName = autumnEventName(input.event);

  try {
    response = await input.fetchFn(AUTUMN_TRACK_USAGE_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${input.apiKey}`,
        "Content-Type": "application/json",
        "x-api-version": AUTUMN_API_VERSION,
      },
      body: JSON.stringify({
        customer_id: input.event.organizationId,
        feature_id: input.event.featureId,
        value: input.event.quantity,
        idempotency_key: input.event.operationKey,
        properties: {
          operation_key: input.event.operationKey,
          source: input.event.source,
          job_id: input.event.jobId,
          interaction_id: input.event.interactionId,
          ...(eventName ? { event_name: eventName } : {}),
        },
      }),
    });
  } catch (error) {
    return err({
      code: "autumn_usage_tracking_failed",
      operationKey: input.event.operationKey,
      message: autumnTrackErrorMessage(error),
    });
  }

  if (response.ok || response.status === 409) return ok(undefined);
  return err({
    code: "autumn_usage_tracking_failed",
    operationKey: input.event.operationKey,
    message: `Autumn usage tracking failed with HTTP ${response.status}`,
    httpStatus: response.status,
  });
}

export type AiTokenUsage = AiCreditTokenUsage;

/** Tokens spent on one model, for work whose languages use different ones. */
export type ModelTokenUsage = AiTokenUsage & {
  modelId?: string;
  credentialSource?: AiCreditCredentialSource;
};

type TrackAiTokensFn = (input: AutumnTrackTokensInput) => Promise<{ value: number }>;

/** Tells the charges of one piece of work on several models apart. */
export function modelUsageKeySuffix(usage: Pick<ModelTokenUsage, "modelId" | "credentialSource">) {
  return `${usage.credentialSource ?? "gateway"}:${usage.modelId ?? "unknown"}`;
}

type AiCreditUsage = {
  db?: DatabaseClient;
  organizationId: string;
  parentOperationKey: string;
  /** Keeps the charges of one piece of work on several models apart. */
  operationKeySuffix?: string;
  tokenUsage: AiTokenUsage;
  /** What the meter records for this work. */
  meter: AiMeterUsage;
  source: string;
  modelId?: string;
  credentialSource?: AiCreditCredentialSource;
  jobId?: string;
  interactionId?: string;
  /** Extra details stored on the token row, such as `project_id`. */
  dimensions?: UsageEventDimensions;
};

/**
 * Charge AI Credit (`ai_tokens`) for the model tokens of a billed job or run. BYOK is $0.
 *
 * The workspace's billing feature flag decides who charges: Autumn directly, from the model ID and token counts,
 * or the billing service, from the records written here. The first attempt at an operation
 * decides, and every retry follows it.
 */
export async function trackAiCreditUsageInAutumn(
  input: AiCreditUsage & {
    autumnApiKey?: string;
    fetchFn?: typeof fetch;
    trackTokens?: TrackAiTokensFn;
  },
): Promise<Result<TrackUsageEventResult, UsageControlError>> {
  if (input.tokenUsage.totalTokens <= 0) {
    return ok({ status: "already_tracked" });
  }

  const operationKey = aiCreditOperationKey(input);
  if (!input.modelId) {
    return err({
      code: "ai_credit_pricing_not_configured",
      surface: input.source,
    });
  }

  const credentialSource = input.credentialSource ?? "gateway";
  const dimensions = aiCreditDimensions(input);
  const reserveResult = await reserveAiCreditEvent({
    ...input,
    operationKey,
    modelId: input.modelId,
    credentialSource,
    billingEnabled: await isUsageBillingEnabled(input.db ?? db, input.organizationId),
  });

  if (!reserveResult.ok) {
    return reserveResult;
  }

  // The billing service charges it. Never touch the row here: that could charge it again.
  if (reserveResult.value.metered) {
    if (!reserveResult.value.isNew) return ok({ status: "already_tracked" });
    announceAiTokensConsumed(input);
    return ok({ status: "tracking_succeeded" });
  }

  // Marking the row succeeded clears that it was charged, and Autumn's token charge has no
  // idempotency key: a finished charge that is repeated has to stop here.
  const [reserved] = await (input.db ?? db)
    .select({ status: schema.usageEvents.status })
    .from(schema.usageEvents)
    .where(eq(schema.usageEvents.operationKey, operationKey))
    .limit(1);
  if (reserved?.status === "tracking_succeeded") {
    return ok({ status: "already_tracked" });
  }

  const markResult = await markUsageEventSucceededByOperationKey({
    db: input.db,
    operationKey,
    quantity: input.tokenUsage.totalTokens,
    dimensions,
  });

  if (!markResult.ok) {
    return markResult;
  }

  announceAiTokensConsumed(input);

  return trackAiTokensInAutumnByOperationKey({
    db: input.db,
    operationKey,
    organizationId: input.organizationId,
    modelId: input.modelId,
    credentialSource,
    tokenUsage: input.tokenUsage,
    autumnApiKey: input.autumnApiKey,
    trackTokens: input.trackTokens,
  });
}

/**
 * Records AI usage that was free before the meter, so there is no old charge to fall back to. While
 * the flag is off it does nothing.
 */
export async function recordMeterOnlyAiUsage(
  input: AiCreditUsage & { modelId: string; credentialSource: AiCreditCredentialSource },
): Promise<Result<void, UsageControlError>> {
  if (input.tokenUsage.totalTokens <= 0) return ok(undefined);

  const operationKey = aiCreditOperationKey(input);
  const event = aiCreditEvent({ ...input, operationKey });
  if (!(await isUsageBillingEnabled(input.db ?? db, input.organizationId))) return ok(undefined);

  const result = await (input.db ?? db).transaction(
    async (tx): Promise<Result<InsertedUsageEvent, UsageControlError>> => {
      // The row comes first: a repeated attempt can split into other record keys, so only the row
      // tells that the operation is already recorded.
      const inserted = await insertUsageEvent(
        { ...event, db: tx },
        chargedByMeter(input.credentialSource),
      );
      if (!inserted.ok || !inserted.value.createdAt) return inserted;

      const recorded = await recordAiUsage(tx, {
        ...input,
        operationKey,
        projectId: projectIdOf(input),
      });
      if (!recorded.ok) {
        await tx.delete(schema.usageEvents).where(eq(schema.usageEvents.id, inserted.value.id));
        return recorded;
      }
      return inserted;
    },
  );
  if (!result.ok) return result;

  if (result.value.createdAt) {
    await announceReservedUsageEvent(event, result.value.createdAt);
    announceAiTokensConsumed(input);
  }
  return ok(undefined);
}

function aiCreditOperationKey(
  input: Pick<AiCreditUsage, "parentOperationKey" | "operationKeySuffix">,
) {
  return [input.parentOperationKey, "ai_tokens", input.operationKeySuffix]
    .filter(Boolean)
    .join(":");
}

function aiCreditDimensions(
  input: Pick<AiCreditUsage, "dimensions" | "tokenUsage" | "parentOperationKey">,
): UsageEventDimensions {
  return {
    ...input.dimensions,
    autumn_event_name: "ai_tokens.consumed",
    unit: "model_tokens",
    input_tokens: input.tokenUsage.inputTokens,
    output_tokens: input.tokenUsage.outputTokens,
    parent_operation_key: input.parentOperationKey,
  };
}

function aiCreditEvent(
  input: AiCreditUsage & {
    operationKey: string;
    modelId: string;
    credentialSource: AiCreditCredentialSource;
  },
) {
  return {
    organizationId: input.organizationId,
    featureId: usageFeatureIds.aiTokens,
    operationKey: input.operationKey,
    source: input.source,
    quantity: input.tokenUsage.totalTokens,
    modelId: input.modelId,
    credentialSource: input.credentialSource,
    jobId: input.jobId,
    interactionId: input.interactionId,
    dimensions: aiCreditDimensions(input),
  };
}

/**
 * The state of a token row that the billing service charges. The amount stays unknown here: the
 * service writes it to `usage_outbox`.
 */
function chargedByMeter(credentialSource: AiCreditCredentialSource) {
  return {
    status: "tracking_succeeded" as const,
    amountUsd: credentialSource === "byok" ? normalizeUsdAmount(0) : null,
  };
}

function projectIdOf({ dimensions }: Pick<AiCreditUsage, "dimensions">) {
  return typeof dimensions?.project_id === "string" ? dimensions.project_id : undefined;
}

function announceAiTokensConsumed(input: Pick<AiCreditUsage, "source" | "tokenUsage">) {
  serverAnalytics.track(PRODUCT_USAGE_ANALYTICS_EVENTS.aiTokensConsumed, {
    source: productUsageSourceForMeterSource(input.source),
    token_band: tokenBand(input.tokenUsage.totalTokens),
  });
}

/**
 * Reserves the token row and, with the new billing on, writes the meter's records with it. Both are
 * saved together, once per operation, so a retry finds the records and never charges them again.
 */
async function reserveAiCreditEvent(
  input: AiCreditUsage & {
    operationKey: string;
    modelId: string;
    credentialSource: AiCreditCredentialSource;
    billingEnabled: boolean;
  },
): Promise<Result<{ metered: boolean; isNew: boolean }, ReserveUsageEventError>> {
  const event = aiCreditEvent(input);
  const reserved = await (input.db ?? db).transaction(
    async (
      tx,
    ): Promise<Result<InsertedUsageEvent & { metered: boolean }, ReserveUsageEventError>> => {
      const inserted = await insertUsageEvent({ ...event, db: tx });
      if (!inserted.ok) return inserted;
      if (!inserted.value.createdAt) {
        return ok({ ...inserted.value, metered: await isMetered(tx, input.operationKey) });
      }
      if (!input.billingEnabled) return ok({ ...inserted.value, metered: false });

      const recorded = await recordAiUsage(tx, { ...input, projectId: projectIdOf(input) });
      if (!recorded.ok) {
        // The old charge still works, so the usage is not lost.
        console.error("[usage-control] the usage meter refused an AI charge", {
          organizationId: input.organizationId,
          operationKey: input.operationKey,
          error: recorded.error.message,
        });
        return ok({ ...inserted.value, metered: false });
      }

      await tx
        .update(schema.usageEvents)
        .set(chargedByMeter(input.credentialSource))
        .where(eq(schema.usageEvents.id, inserted.value.id));
      return ok({ ...inserted.value, metered: true });
    },
  );
  if (!reserved.ok) return reserved;

  const { createdAt, metered } = reserved.value;
  if (createdAt) await announceReservedUsageEvent(event, createdAt);
  return ok({ metered, isNew: createdAt !== null });
}

/** Whether an earlier attempt recorded the operation, so that the billing service charges it. */
async function isMetered(database: DatabaseClient, operationKey: string) {
  const [record] = await database
    .select({ id: schema.usageOutbox.id })
    .from(schema.usageOutbox)
    .where(inArray(schema.usageOutbox.operationKey, [operationKey, `${operationKey}:call:0`]))
    .limit(1);
  return record !== undefined;
}

async function trackAiTokensInAutumnByOperationKey(input: {
  db?: DatabaseClient;
  operationKey: string;
  organizationId: string;
  modelId: string;
  credentialSource: AiCreditCredentialSource;
  tokenUsage: AiTokenUsage;
  autumnApiKey?: string;
  trackTokens?: TrackAiTokensFn;
}): Promise<Result<TrackUsageEventResult, TrackUsageEventError | ManagedAiCreditError>> {
  const database = input.db ?? db;
  const [event] = await database
    .select()
    .from(schema.usageEvents)
    .where(eq(schema.usageEvents.operationKey, input.operationKey))
    .limit(1);

  if (!event) {
    return err({ code: "usage_event_not_found", operationKey: input.operationKey });
  }

  if (event.status === "tracking_succeeded") return ok({ status: "already_tracked" });

  if (!canTrackUsageEventStatus(event.status)) {
    return err({
      code: "usage_event_not_trackable",
      operationKey: input.operationKey,
      status: event.status,
    });
  }

  if (input.credentialSource === "byok") {
    const [updatedEvent] = await database
      .update(schema.usageEvents)
      .set({
        status: "tracking_succeeded",
        amountUsd: normalizeUsdAmount(0),
        modelId: input.modelId,
        autumnTrackError: null,
      })
      .where(eq(schema.usageEvents.id, event.id))
      .returning({ id: schema.usageEvents.id });

    if (!updatedEvent) {
      return err({ code: "usage_event_not_found", operationKey: input.operationKey });
    }
    return ok({ status: "tracking_succeeded" });
  }

  const autumnApiKey = input.autumnApiKey ?? env.AUTUMN_API_KEY;
  if (!autumnApiKey && !input.trackTokens) {
    const [updatedEvent] = await database
      .update(schema.usageEvents)
      .set({ status: "tracking_pending", autumnTrackError: "autumn_not_configured" })
      .where(eq(schema.usageEvents.id, event.id))
      .returning({ id: schema.usageEvents.id });

    if (!updatedEvent) {
      return err({ code: "usage_event_not_found", operationKey: input.operationKey });
    }
    return ok({ status: "tracking_pending" });
  }

  const [pendingEvent] = await database
    .update(schema.usageEvents)
    .set({ status: "tracking_pending", autumnTrackError: null, modelId: input.modelId })
    .where(eq(schema.usageEvents.id, event.id))
    .returning({ id: schema.usageEvents.id });

  if (!pendingEvent) {
    return err({ code: "usage_event_not_found", operationKey: input.operationKey });
  }

  try {
    const trackTokens =
      input.trackTokens ?? ((params) => trackAutumnAiTokens(autumnApiKey!, params));
    const tracked = await trackTokens({
      customerId: input.organizationId,
      modelId: input.modelId,
      ...billableAutumnTokenUsage(input.credentialSource, input.tokenUsage),
    });
    const [trackedEvent] = await database
      .update(schema.usageEvents)
      .set({
        status: "tracking_succeeded",
        amountUsd: normalizeUsdAmount(positiveNumber(chargedAiCreditUsd(tracked))),
        autumnTrackedAt: new Date(),
        autumnTrackError: null,
      })
      .where(eq(schema.usageEvents.id, event.id))
      .returning({ id: schema.usageEvents.id });

    if (!trackedEvent) {
      return err({ code: "usage_event_not_found", operationKey: input.operationKey });
    }
    return ok({ status: "tracking_succeeded" });
  } catch (error) {
    const message = autumnTrackErrorMessage(error);
    const [failedEvent] = await database
      .update(schema.usageEvents)
      .set({ status: "tracking_failed", autumnTrackError: message })
      .where(eq(schema.usageEvents.id, event.id))
      .returning({ id: schema.usageEvents.id });

    if (!failedEvent) {
      return err({ code: "usage_event_not_found", operationKey: input.operationKey });
    }
    return err({
      code: "autumn_usage_tracking_failed",
      operationKey: input.operationKey,
      message,
    });
  }
}

function positiveNumber(value: number | null | undefined) {
  return typeof value === "number" && Number.isFinite(value) ? Math.max(0, value) : 0;
}

export async function trackUsageEventInAutumnByOperationKey(input: {
  db?: DatabaseClient;
  operationKey: string;
  autumnApiKey?: string;
  fetchFn?: typeof fetch;
}): Promise<Result<TrackUsageEventResult, TrackUsageEventError>> {
  const database = input.db ?? db;
  const [event] = await database
    .select()
    .from(schema.usageEvents)
    .where(eq(schema.usageEvents.operationKey, input.operationKey))
    .limit(1);

  if (!event) {
    return err({ code: "usage_event_not_found", operationKey: input.operationKey });
  }

  if (event.status === "tracking_succeeded") return ok({ status: "already_tracked" });

  if (!canTrackUsageEventStatus(event.status)) {
    return err({
      code: "usage_event_not_trackable",
      operationKey: input.operationKey,
      status: event.status,
    });
  }

  const autumnApiKey = input.autumnApiKey ?? env.AUTUMN_API_KEY;
  if (!autumnApiKey) {
    const [updatedEvent] = await database
      .update(schema.usageEvents)
      .set({ status: "tracking_pending", autumnTrackError: "autumn_not_configured" })
      .where(eq(schema.usageEvents.id, event.id))
      .returning({ id: schema.usageEvents.id });

    if (!updatedEvent) {
      return err({ code: "usage_event_not_found", operationKey: input.operationKey });
    }
    return ok({ status: "tracking_pending" });
  }

  const [pendingEvent] = await database
    .update(schema.usageEvents)
    .set({ status: "tracking_pending", autumnTrackError: null })
    .where(eq(schema.usageEvents.id, event.id))
    .returning({ id: schema.usageEvents.id });

  if (!pendingEvent) {
    return err({ code: "usage_event_not_found", operationKey: input.operationKey });
  }

  const trackingResult = await trackUsageEventInAutumn({
    event,
    apiKey: autumnApiKey,
    fetchFn: input.fetchFn ?? fetch,
  });

  if (!trackingResult.ok) {
    const [failedEvent] = await database
      .update(schema.usageEvents)
      .set({ status: "tracking_failed", autumnTrackError: trackingResult.error.message })
      .where(eq(schema.usageEvents.id, event.id))
      .returning({ id: schema.usageEvents.id });

    if (!failedEvent) {
      return err({ code: "usage_event_not_found", operationKey: input.operationKey });
    }
    return err(trackingResult.error);
  }

  const [trackedEvent] = await database
    .update(schema.usageEvents)
    .set({ status: "tracking_succeeded", autumnTrackedAt: new Date(), autumnTrackError: null })
    .where(eq(schema.usageEvents.id, event.id))
    .returning({ id: schema.usageEvents.id });

  if (!trackedEvent) {
    return err({ code: "usage_event_not_found", operationKey: input.operationKey });
  }

  return ok({ status: "tracking_succeeded" });
}

/**
 * Mark a reserved usage event succeeded (quantity 1 for the feature meter),
 * push it to Autumn by `feature_id`, and optionally burn AI Credit tokens.
 */
export async function completeAndTrackBillableUsage(input: {
  db?: DatabaseClient;
  organizationId: string;
  operationKey: string;
  autumnEventName: string;
  unit?: string;
  tokenUsage?: AiTokenUsage | null;
  /** What the meter records for `tokenUsage`. */
  meter: AiMeterUsage;
  aiCreditModelId?: string;
  aiCreditCredentialSource?: AiCreditCredentialSource;
  /** Tokens the same work spent on other models, each charged at its own price. */
  otherModelUsage?: readonly ModelTokenUsage[];
  /**
   * Tells the runs of retried work apart: the work counts once, but each run is charged for its own
   * tokens. Leave it out for work that ran once.
   */
  runKey?: string;
  jobId?: string;
  interactionId?: string;
  aiCreditSource?: string;
  dimensions?: UsageEventDimensions;
  autumnApiKey?: string;
  fetchFn?: typeof fetch;
  trackTokens?: TrackAiTokensFn;
}): Promise<Result<TrackUsageEventResult, UsageControlError>> {
  const tokenUsage = input.tokenUsage && input.tokenUsage.totalTokens > 0 ? input.tokenUsage : null;
  const otherModelUsage = (input.otherModelUsage ?? []).filter((usage) => usage.totalTokens > 0);
  const allUsage = [...(tokenUsage ? [tokenUsage] : []), ...otherModelUsage];
  const tokenTotal = (pool: "inputTokens" | "outputTokens") =>
    allUsage.length > 0 ? allUsage.reduce((total, usage) => total + usage[pool], 0) : null;

  // Marking the row succeeded clears that it was counted: retried work counts only once.
  const [reserved] = await (input.db ?? db)
    .select({ status: schema.usageEvents.status })
    .from(schema.usageEvents)
    .where(eq(schema.usageEvents.operationKey, input.operationKey))
    .limit(1);
  let trackUsageResult: Result<TrackUsageEventResult, UsageControlError> = ok({
    status: "already_tracked",
  });
  if (reserved?.status !== "tracking_succeeded") {
    const markUsageResult = await markUsageEventSucceededByOperationKey({
      db: input.db,
      operationKey: input.operationKey,
      quantity: 1,
      dimensions: {
        ...input.dimensions,
        autumn_event_name: input.autumnEventName,
        unit: allUsage.length > 0 ? "model_tokens" : (input.unit ?? "unit"),
        input_tokens: tokenTotal("inputTokens"),
        output_tokens: tokenTotal("outputTokens"),
      },
    });

    if (!markUsageResult.ok) {
      return markUsageResult;
    }

    const productEvent = productUsageEventForAutumnEventName(input.autumnEventName);
    if (productEvent) {
      serverAnalytics.track(productEvent, {
        status: "succeeded",
        source: productUsageSourceForAutumnEventName(input.autumnEventName),
      });
    }

    trackUsageResult = await trackUsageEventInAutumnByOperationKey({
      db: input.db,
      operationKey: input.operationKey,
      autumnApiKey: input.autumnApiKey,
      fetchFn: input.fetchFn,
    });
  }

  const runSuffix = input.runKey ? `run:${input.runKey}` : undefined;
  const charges = [
    ...(tokenUsage
      ? [
          {
            tokenUsage,
            modelId: input.aiCreditModelId,
            credentialSource: input.aiCreditCredentialSource,
            operationKeySuffix: runSuffix,
          },
        ]
      : []),
    ...otherModelUsage.map(({ modelId, credentialSource, ...usage }) => ({
      tokenUsage: usage,
      modelId,
      credentialSource,
      operationKeySuffix: [runSuffix, modelUsageKeySuffix({ modelId, credentialSource })]
        .filter(Boolean)
        .join(":"),
    })),
  ];
  // A charge that fails must not stop the ones for the other models.
  let failed: Result<TrackUsageEventResult, UsageControlError> | null = null;
  for (const charge of charges) {
    const aiCreditResult = await trackAiCreditUsageInAutumn({
      ...charge,
      db: input.db,
      organizationId: input.organizationId,
      parentOperationKey: input.operationKey,
      meter: input.meter,
      source: input.aiCreditSource ?? "ai_token_usage",
      jobId: input.jobId,
      interactionId: input.interactionId,
      autumnApiKey: input.autumnApiKey,
      fetchFn: input.fetchFn,
      trackTokens: input.trackTokens,
    });

    if (!aiCreditResult.ok) {
      console.error("[usage-control] AI credit tracking failed after feature usage succeeded", {
        organizationId: input.organizationId,
        operationKey: input.operationKey,
        error: formatUsageControlError(aiCreditResult.error),
      });
      failed ??= aiCreditResult;
    }
  }

  return failed ?? trackUsageResult;
}
