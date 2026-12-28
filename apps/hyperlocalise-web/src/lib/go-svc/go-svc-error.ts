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
import { GoSvcClientError } from "./go-svc-request";

const TRANSPORT_ERROR_CODES = new Set(["network_error", "missing_access_token"]);

/** go-svc answers these when the route still belongs on the Next.js app. */
const CAT_DEFERRED_TO_APP = new Set(["provider_cat_deferred", "string_context_deferred"]);

export function isCatDeferredToApp(error: unknown): boolean {
  return error instanceof GoSvcClientError && CAT_DEFERRED_TO_APP.has(error.code);
}

/** Whether go-svc stopped a search of the editor because its regular expression took too long. */
export function isSearchPatternTooSlow(error: unknown): boolean {
  return error instanceof GoSvcClientError && error.code === "search_pattern_too_slow";
}

/** The client writes this text itself when go-svc answers without a message. It is not for people. */
function hasNoServerMessage(error: GoSvcClientError): boolean {
  return error.message === `go-svc request failed with status ${error.status}`;
}

/** The reason go-svc gave, or `fallback` when it gave none. */
export function goSvcErrorMessage(error: unknown, fallback: string): string {
  if (
    error instanceof GoSvcClientError &&
    (TRANSPORT_ERROR_CODES.has(error.code) || hasNoServerMessage(error))
  ) {
    console.warn("[go-svc] browser request failed", error);
    return fallback;
  }

  return error instanceof Error ? error.message : fallback;
}

/**
 * A request whose error says only what go-svc gave as the reason, for code that doesn't know
 * go-svc, such as a package. Without a reason the message is empty.
 */
export async function withGoSvcErrorReason<Result>(request: Promise<Result>): Promise<Result> {
  try {
    return await request;
  } catch (error) {
    throw new Error(goSvcErrorMessage(error, ""), { cause: error });
  }
}
