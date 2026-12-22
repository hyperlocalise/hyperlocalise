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
import { timestampFromDate } from "@bufbuild/protobuf/wkt";
import type { MessageInitShape } from "@bufbuild/protobuf";
import { eq } from "drizzle-orm";

import type { DatabaseClient } from "@/lib/database/client";
import { jobs } from "@/lib/database/schema/jobs";
import { err, ok, type Result } from "@/lib/primitives/result/results";

import { CredentialSource, type RecordRequestSchema } from "./gen/billing/v1/meter_pb";
import type {
  AiCreditCredentialSource,
  AiCreditTokenPools,
  AiCreditTokenUsage,
} from "./managed-ai-credit";
import type { UsageMeterMode } from "./meter-mode";
import { recordUsage, type InvalidUsageRecordError } from "./meter";

/** Turns the usage of one AI charge into records for the meter. */

/** Line items billed per token. The names come from `proto/billing/v1/line-items.json`. */
export type AiTokenLineItemId = "ai.translate.tokens" | "ai.chat.tokens" | "ai.agent.tokens";

/** Media is recorded by what was made, and not by the made-up token counts the old charge sends. */
export type AiMediaUsage = {
  lineItemId: "media.image" | "media.video";
  unit: "image" | "second";
  quantity: number;
  modelId: string;
  /** The billing service looks the cost up by it. Only an AI Gateway generation (`gen_…`) counts. */
  providerGenerationId?: string;
  hasAudio?: boolean;
};

export type AiMeterUsage = { lineItemId: AiTokenLineItemId } | AiMediaUsage;

/**
 * The longest prompt one record may hold when it adds up several model calls. Some models cost more
 * once a single prompt passes a limit, which is 100k tokens or higher for the models we use, and
 * the billing service prices a record as if it were one call.
 */
export const MAX_COMBINED_PROMPT_TOKENS = 90_000;

const GATEWAY_GENERATION_PREFIX = "gen_";

const TOKEN_POOLS = [
  "inputTokens",
  "outputTokens",
  "cacheReadTokens",
  "cacheWriteTokens",
  "reasoningTokens",
  "audioInputTokens",
  "audioOutputTokens",
] as const satisfies readonly (keyof AiCreditTokenPools)[];

type TokenPools = Record<(typeof TOKEN_POOLS)[number], number>;

function mapPools(count: (pool: (typeof TOKEN_POOLS)[number]) => number): TokenPools {
  return Object.fromEntries(TOKEN_POOLS.map((pool) => [pool, count(pool)])) as TokenPools;
}

function tokenSum(pools: TokenPools) {
  return TOKEN_POOLS.reduce((sum, pool) => sum + pools[pool], 0);
}

export function promptTokens(usage: AiCreditTokenPools) {
  return (
    usage.inputTokens +
    (usage.cacheReadTokens ?? 0) +
    (usage.cacheWriteTokens ?? 0) +
    (usage.audioInputTokens ?? 0)
  );
}

/**
 * Splits usage that adds up several calls, so that together they are not priced as one long prompt.
 * Each call with a long prompt of its own is kept whole. Go does the same in `meter.SplitTokens`.
 */
export function splitTokenUsage(usage: AiCreditTokenUsage): TokenPools[] {
  const longCalls = (usage.longCalls ?? []).map((call) => mapPools((pool) => call[pool] ?? 0));
  const rest = mapPools((pool) =>
    Math.max(
      0,
      longCalls.reduce((left, call) => left - call[pool], usage[pool] ?? 0),
    ),
  );
  const parts = Math.max(1, Math.ceil(promptTokens(rest) / MAX_COMBINED_PROMPT_TOKENS));
  const even = Array.from({ length: parts }, (_, part) =>
    mapPools(
      (pool) =>
        Math.floor((rest[pool] * (part + 1)) / parts) - Math.floor((rest[pool] * part) / parts),
    ),
  );
  return [...longCalls, ...even].filter((pools) => tokenSum(pools) > 0);
}

export type AiUsageToRecord = {
  mode: Exclude<UsageMeterMode, "off">;
  organizationId: string;
  operationKey: string;
  meter: AiMeterUsage;
  tokenUsage: AiCreditTokenUsage;
  modelId: string;
  credentialSource: AiCreditCredentialSource;
  jobId?: string;
  interactionId?: string;
  projectId?: string;
};

/**
 * Writes the outbox rows of one AI charge: all of them, or none when the meter refuses one. The
 * charge's own operation key is used for a single record; several add `:call:<n>` to it.
 */
export async function recordAiUsage(
  database: DatabaseClient,
  usage: AiUsageToRecord,
): Promise<Result<void, InvalidUsageRecordError>> {
  const job = usage.jobId ? await readJobReferences(database, usage.jobId) : undefined;
  const shared = {
    organizationId: usage.organizationId,
    credentialSource:
      usage.credentialSource === "byok" ? CredentialSource.BYOK : CredentialSource.GATEWAY,
    jobId: usage.jobId ?? "",
    interactionId: usage.interactionId ?? job?.interactionId ?? "",
    projectId: usage.projectId ?? job?.projectId ?? "",
    completedAt: timestampFromDate(new Date()),
  };
  const records = usageRecords(usage).map((record) => ({ ...shared, ...record }));

  try {
    await database.transaction(async (tx) => {
      for (const record of records) {
        const result = await recordUsage(tx, usage.mode, record);
        if (!result.ok) throw new RefusedRecord(result.error);
      }
    });
  } catch (error) {
    if (error instanceof RefusedRecord) return err(error.problem);
    throw error;
  }
  return ok(undefined);
}

/** Rolls back the records written before the refused one. */
class RefusedRecord extends Error {
  constructor(readonly problem: InvalidUsageRecordError) {
    super(problem.message);
  }
}

function usageRecords(usage: AiUsageToRecord): MessageInitShape<typeof RecordRequestSchema>[] {
  const { meter, operationKey } = usage;
  if ("quantity" in meter) {
    return [
      {
        operationKey,
        lineItemId: meter.lineItemId,
        quantity: String(meter.quantity),
        unit: meter.unit,
        modelId: meter.modelId,
        providerGenerationId: meter.providerGenerationId?.startsWith(GATEWAY_GENERATION_PREFIX)
          ? meter.providerGenerationId
          : "",
        ...(meter.hasAudio === undefined ? {} : { media: { hasAudio: meter.hasAudio } }),
      },
    ];
  }

  const parts = splitTokenUsage(usage.tokenUsage);
  return parts.map((pools, index) => ({
    operationKey: parts.length === 1 ? operationKey : `${operationKey}:call:${index}`,
    lineItemId: meter.lineItemId,
    quantity: String(tokenSum(pools)),
    unit: "token",
    modelId: usage.modelId,
    tokens: Object.fromEntries(TOKEN_POOLS.map((pool) => [pool, BigInt(pools[pool])])),
  }));
}

/** The chat or agent run that started the job, so that a run's lines can be shown together. */
async function readJobReferences(database: DatabaseClient, jobId: string) {
  const [job] = await database
    .select({ interactionId: jobs.interactionId, projectId: jobs.projectId })
    .from(jobs)
    .where(eq(jobs.id, jobId))
    .limit(1);
  return job;
}
