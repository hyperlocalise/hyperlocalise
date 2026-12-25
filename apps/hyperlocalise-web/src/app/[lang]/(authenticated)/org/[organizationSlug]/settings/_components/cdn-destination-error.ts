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
import { GoSvcClientError } from "@/lib/go-svc/go-svc-client";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { DestinationError } from "@/packages/workspace/connecting-storage/destinations";

function toDestinationError(error: GoSvcClientError) {
  const details =
    error.details && typeof error.details === "object"
      ? (error.details as Record<string, unknown>)
      : {};
  return new DestinationError(goSvcErrorMessage(error, ""), {
    code: error.code,
    probeReason: typeof details.reason === "string" ? details.reason : undefined,
    distributions: Array.isArray(details.distributions)
      ? details.distributions.filter((name): name is string => typeof name === "string")
      : [],
    cause: error,
  });
}

/** A request about a storage destination whose error says what the storage forms need to know. */
export async function withDestinationError<Result>(request: Promise<Result>): Promise<Result> {
  try {
    return await request;
  } catch (error) {
    throw error instanceof GoSvcClientError ? toDestinationError(error) : error;
  }
}
