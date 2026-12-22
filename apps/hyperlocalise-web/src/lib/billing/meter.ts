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
import {
  create,
  fromJson,
  toJson,
  type JsonObject,
  type JsonValue,
  type MessageInitShape,
} from "@bufbuild/protobuf";

import type { DatabaseClient } from "@/lib/database/client";
import { usageOutbox } from "@/lib/database/schema/billing";
import { createGoSvcServerClient } from "@/lib/go-svc/go-svc-server-client";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-request";
import { err, ok, type Result } from "@/lib/primitives/result/results";

import type { UsageMeterMode } from "./meter-mode";
import {
  AuthorizeRequestSchema,
  AuthorizeResponseSchema,
  CredentialSource,
  RecordRequestSchema,
  type AuthorizeResponse,
  type RecordRequest,
} from "./gen/billing/v1/meter_pb";

/**
 * How product code reports billable usage and asks whether expensive work may start. Quantities and
 * references only: prices are the billing service's business.
 *
 * The Go client, `internal/meter`, follows the same rules.
 */

/** Longer than go-svc's own limit for the call it passes on. */
const AUTHORIZE_TIMEOUT_MS = 8_000;

const PLAIN_DECIMAL = /^[0-9]+(\.[0-9]+)?$/;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export type InvalidUsageRecordError = { code: "invalid_usage_record"; message: string };

export type AuthorizeUsageError =
  | { code: "invalid_authorize_request"; message: string }
  /** There is no answer: cheap work may go ahead, and expensive work must not. */
  | { code: "billing_unavailable"; message: string };

/**
 * Saves one finished unit of work in `usage_outbox`. Pass the transaction that saves the work
 * itself, so that neither exists without the other. go-svc sends the row to the billing service
 * later. In `shadow` the billing service prices the record and never charges it.
 *
 * The operation key must be the same on every attempt at the same work: a key that was already
 * recorded is left as it is, and the call succeeds.
 *
 * An invalid record writes nothing and leaves the transaction usable. A database error is thrown.
 */
export async function recordUsage(
  database: DatabaseClient,
  mode: Exclude<UsageMeterMode, "off">,
  init: MessageInitShape<typeof RecordRequestSchema>,
): Promise<Result<void, InvalidUsageRecordError>> {
  const record = create(RecordRequestSchema, init);
  record.shadow = mode === "shadow";
  const problem = findProblem(record);
  if (problem) return err({ code: "invalid_usage_record", message: problem });

  let payload: JsonObject;
  try {
    payload = toJson(RecordRequestSchema, record) as JsonObject;
  } catch (error) {
    const message = error instanceof Error ? error.message : "the record cannot be stored";
    return err({ code: "invalid_usage_record", message });
  }
  await database
    .insert(usageOutbox)
    .values({
      operationKey: record.operationKey,
      organizationId: record.organizationId,
      payload,
    })
    .onConflictDoNothing({ target: usageOutbox.operationKey });
  return ok(undefined);
}

/**
 * Asks whether expensive work may start, and holds its estimated amount. It goes through go-svc,
 * because the billing service accepts connections only from inside our AWS network.
 *
 * Throws the abort reason when `options.signal` is aborted.
 */
export async function authorizeUsage(
  init: MessageInitShape<typeof AuthorizeRequestSchema>,
  options: { signal?: AbortSignal } = {},
): Promise<Result<AuthorizeResponse, AuthorizeUsageError>> {
  const request = toJson(AuthorizeRequestSchema, create(AuthorizeRequestSchema, init));
  const timeout = AbortSignal.timeout(AUTHORIZE_TIMEOUT_MS);
  try {
    const answer = await createGoSvcServerClient().billing.authorizeUsage(request, {
      signal: options.signal ? AbortSignal.any([options.signal, timeout]) : timeout,
    });
    // go-svc may be newer than this app.
    return ok(
      fromJson(AuthorizeResponseSchema, answer as JsonValue, { ignoreUnknownFields: true }),
    );
  } catch (error) {
    options.signal?.throwIfAborted();
    const message = error instanceof Error ? error.message : "The billing service did not answer";
    if (error instanceof GoSvcClientError && error.status === 400) {
      return err({ code: "invalid_authorize_request", message });
    }
    return err({ code: "billing_unavailable", message });
  }
}

function findProblem(record: RecordRequest): string | null {
  if (!record.operationKey) return "operationKey is required";
  if (!UUID.test(record.organizationId)) return "organizationId must be a UUID";
  const references = {
    interactionId: record.interactionId,
    actorUserId: record.actorUserId,
    apiKeyId: record.apiKeyId,
  };
  for (const [name, id] of Object.entries(references)) {
    if (id && !UUID.test(id)) return `${name} must be a UUID`;
  }
  if (!record.lineItemId) return "lineItemId is required";
  if (!PLAIN_DECIMAL.test(record.quantity)) {
    return "quantity must be a plain decimal that is not negative";
  }
  if (!record.unit) return "unit is required";
  if (!record.completedAt) return "completedAt is required";
  return findPeriodProblem(record) ?? findTokenProblem(record);
}

function findPeriodProblem({ periodStart, periodEnd }: RecordRequest): string | null {
  if (!periodStart && !periodEnd) return null;
  const startsFirst =
    periodStart &&
    periodEnd &&
    (periodStart.seconds < periodEnd.seconds ||
      (periodStart.seconds === periodEnd.seconds && periodStart.nanos < periodEnd.nanos));
  return startsFirst ? null : "periodStart must be before periodEnd, and both must be set";
}

function findTokenProblem(record: RecordRequest): string | null {
  const { tokens } = record;
  if (!tokens) return null;
  if (!record.modelId) return "modelId is required with tokens";
  if (record.credentialSource === CredentialSource.UNSPECIFIED) {
    return "credentialSource is required with tokens";
  }
  const pools = [
    tokens.inputTokens,
    tokens.outputTokens,
    tokens.cacheReadTokens,
    tokens.cacheWriteTokens,
    tokens.reasoningTokens,
    tokens.audioInputTokens,
    tokens.audioOutputTokens,
  ];
  if (pools.some((count) => count < BigInt(0))) return "token counts must not be negative";
  const total = pools.reduce((sum, count) => sum + count, BigInt(0));
  // A media line item is measured in images or seconds, and its tokens only help to price it.
  return record.unit !== "token" || record.quantity === total.toString()
    ? null
    : `quantity must be the sum of the token pools, ${total}`;
}
