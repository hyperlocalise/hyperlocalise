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
import type { Context } from "hono";
import { routePath } from "hono/route";

import { env } from "@/lib/env";
import { DEFAULT_GO_SVC_BASE_URL } from "@/lib/go-svc/go-svc-request";
import { recordIdsInPath } from "@/api/record-ids-in-path";
import { createLogger } from "@/lib/log";
import { currentRequestId, REQUEST_ID_HEADER } from "@/lib/request-log-context";

const logger = createLogger("go-svc-public-forward");

/**
 * The request headers go-svc reads on a public route: the caller's credential (a personal access
 * token in `x-api-key` or an agent's bearer token), the body's type and the caching headers.
 */
const FORWARDED_REQUEST_HEADERS = [
  "x-api-key",
  "authorization",
  "content-type",
  "content-length",
  "accept",
  "idempotency-key",
  "if-none-match",
] as const;

/** The response headers a public route answers with. */
const FORWARDED_RESPONSE_HEADERS = [
  "content-type",
  "content-disposition",
  "content-length",
  "content-security-policy",
  "cache-control",
  "cdn-cache-control",
  "etag",
  "www-authenticate",
  "x-content-type-options",
  "x-download-options",
  "idempotent-replayed",
  "retry-after",
] as const;

/**
 * The fields of a forwarding log line. The path and query are left out: they carry names, file
 * paths and other caller input.
 */
function forwardLogContext(c: Context, startedAt: number) {
  const route = routePath(c);
  return {
    method: c.req.method,
    route,
    ...recordIdsInPath(route, c.req.path),
    durationMs: Math.round(performance.now() - startedAt),
  };
}

/** The reason a fetch failed: undici hides the network error (ECONNREFUSED, a timeout) in `cause`. */
function fetchFailureDetails(error: unknown) {
  if (!(error instanceof Error)) {
    return { error: String(error) };
  }
  const cause = error.cause as { code?: unknown; message?: unknown } | undefined;
  return {
    error: error.message,
    errorName: error.name,
    causeCode: typeof cause?.code === "string" ? cause.code : undefined,
    causeMessage: typeof cause?.message === "string" ? cause.message : undefined,
  };
}

/**
 * Hands a public `/api/v1` request to go-svc, which serves it (HL-920), and answers with go-svc's
 * response unchanged. The path, query, credential and body are the caller's, so released CLIs,
 * the WordPress plugin and scripts keep calling this host and get the same contract, without
 * relying on how each one follows a redirect. go-svc checks the credential itself.
 */
export async function forwardPublicRequestToGoSvc(c: Context, goSvcPath: string) {
  const startedAt = performance.now();
  const incoming = c.req.raw;
  const target = new URL(goSvcPath, env.NEXT_PUBLIC_API_BASE_URL ?? DEFAULT_GO_SVC_BASE_URL);
  target.search = new URL(incoming.url).search;

  const headers = new Headers();
  for (const name of FORWARDED_REQUEST_HEADERS) {
    const value = incoming.headers.get(name);
    if (value !== null) {
      headers.set(name, value);
    }
  }

  const requestId = currentRequestId();
  if (requestId) {
    headers.set(REQUEST_ID_HEADER, requestId);
  }

  const hasBody = incoming.method !== "GET" && incoming.method !== "HEAD";
  let response: Response;
  try {
    response = await fetch(target, {
      method: incoming.method,
      headers,
      body: hasBody ? incoming.body : undefined,
      // A redirect would carry the caller's credential somewhere else.
      redirect: "manual",
      ...(hasBody ? { duplex: "half" } : {}),
    } as RequestInit);
  } catch (error) {
    logger.error(
      {
        ...forwardLogContext(c, startedAt),
        reason: "go_svc_unreachable",
        goSvcHost: target.host,
        ...fetchFailureDetails(error),
      },
      "public API request to go-svc failed",
    );
    return c.json({ error: "public_api_unavailable", message: "Public API is unavailable" }, 503);
  }

  if (response.status >= 500 || (response.status >= 300 && response.status < 400)) {
    logger.warn(
      {
        ...forwardLogContext(c, startedAt),
        reason: response.status >= 500 ? "go_svc_server_error" : "go_svc_redirect",
        goSvcHost: target.host,
        status: response.status,
        contentType: response.headers.get("content-type") ?? undefined,
      },
      "go-svc answered a public API request with an error",
    );
  }

  const answer = new Headers();
  for (const name of FORWARDED_RESPONSE_HEADERS) {
    const value = response.headers.get(name);
    if (value !== null) {
      answer.set(name, value);
    }
  }
  return new Response(response.body, { status: response.status, headers: answer });
}
