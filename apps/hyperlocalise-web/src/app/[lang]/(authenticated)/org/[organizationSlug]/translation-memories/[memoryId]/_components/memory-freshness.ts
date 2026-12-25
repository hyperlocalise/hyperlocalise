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
import type { MemoryRecord } from "@/api/routes/memory/memory.schema";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-request";
import type {
  MemoryReadFailure,
  ProviderMemoryFreshness,
} from "@/packages/memories/refreshing-memories/provider-memory";

type Failure = NonNullable<ProviderMemoryFreshness["failure"]>;

function goSvcCause(error: unknown) {
  const cause = error instanceof GoSvcClientError ? error : (error as Error | null)?.cause;
  return cause instanceof GoSvcClientError ? cause : null;
}

export function memoryErrorStatus(error: unknown) {
  return goSvcCause(error)?.status ?? null;
}

/** A refused sign-in and a missing memory stay so, however often they are asked for. */
export function canReadAgain(error: unknown) {
  const status = memoryErrorStatus(error);
  return status !== 404 && status !== 409;
}

const CAUSES: Record<string, MemoryReadFailure> = {
  tms_not_connected: "not-connected",
  tms_timeout: "timeout",
  tms_unreachable: "unreachable",
  tms_provider_unsupported: "unsupported",
};

/** Why go-svc could not read a memory from its TMS (`tmsFailure`). */
export function memoryReadFailure(error: unknown): Failure {
  const cause = goSvcCause(error);
  if (!cause) return { cause: "other" };
  const known = CAUSES[cause.code];
  if (known) return { cause: known };
  // The connection lacks something, and only go-svc knows what.
  if (cause.code === "tms_account_required") {
    return { cause: "not-connected", detail: cause.message };
  }
  // The TMS answered, and refused the credentials (409) or had a problem.
  if (cause.code.endsWith("_auth_invalid")) return { cause: "sign-in-expired" };
  if (cause.code === "tms_request_failed") {
    return { cause: cause.status === 409 ? "sign-in-expired" : "unreachable" };
  }
  return { cause: "other" };
}

/**
 * How fresh a memory of a TMS is. A stored copy has that in its record. A live memory is read from
 * the TMS each time its page loads, so the page's own request is its sync.
 */
export function memoryFreshness(input: {
  isLive: boolean;
  memory:
    | Pick<MemoryRecord, "syncState" | "lastSyncedAt" | "lastSyncErrorAt" | "lastSyncErrorMessage">
    | undefined;
  query: { dataUpdatedAt: number; error: unknown };
}): ProviderMemoryFreshness {
  const { isLive, memory, query } = input;
  if (isLive) {
    return {
      lastSyncedAt: query.dataUpdatedAt ? new Date(query.dataUpdatedAt).toISOString() : null,
      failure: query.error ? memoryReadFailure(query.error) : null,
    };
  }
  const lastSyncedAt = memory?.lastSyncedAt ?? null;
  const failedAt = memory?.lastSyncErrorAt ?? null;
  // A sync that worked after the failure clears it.
  const hasFailed =
    memory?.syncState === "error" ||
    (failedAt !== null &&
      (lastSyncedAt === null || Date.parse(failedAt) > Date.parse(lastSyncedAt)));
  return {
    lastSyncedAt,
    failure: hasFailed ? { cause: "other", detail: memory?.lastSyncErrorMessage } : null,
  };
}
