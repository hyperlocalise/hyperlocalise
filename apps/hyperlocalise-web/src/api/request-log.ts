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
import type { Context, MiddlewareHandler } from "hono";
import type { EvlogVariables } from "evlog/hono";
import { matchedRoutes, routePath } from "hono/route";

import { recordIdsInPath } from "@/api/record-ids-in-path";
import { safeErrorForLog } from "@/lib/safe-error-log-fields";
import { REQUEST_ID_HEADER, runWithRequestLogContext } from "@/lib/request-log-context";

const MAX_REQUEST_ID_LENGTH = 200;
const MAX_INVALID_FIELDS = 10;
const ERROR_CODE_PATTERN = /^[\w.:-]{1,100}$/;

/**
 * Adds to the request line evlog writes: the route template, the IDs of the records it was for,
 * why the request was refused, and an ID that is also Vercel's and go-svc's. The template takes the
 * place of the path, which names workspaces. Register it right after `evlog()`.
 */
export function requestLog(): MiddlewareHandler<EvlogVariables> {
  return async (c, next) => {
    const log = c.get("log");
    const requestId = incomingRequestId(c) ?? String(log.getContext().requestId);
    log.set({ requestId });

    await runWithRequestLogContext({ requestId }, next);

    const route = answeredRoute(c);
    log.set({ route, path: route, ...recordIdsInPath(route, c.req.path) });
    if (c.error) {
      // evlog logs this error next, with its message as it is.
      c.error = safeErrorForLog(c.error);
    }
    if (c.res.status < 400) {
      return;
    }
    const failure = await readFailure(c.res);
    log.set(failure);
    // evlog already makes 5xx an error; a refusal would otherwise be logged as info.
    if (c.res.status < 500) {
      log.warn(failure.code ?? "request refused");
    }
  };
}

/** Vercel sets `x-vercel-id` itself, so it wins over an ID the caller chose. */
function incomingRequestId(c: Context) {
  const id = c.req.header("x-vercel-id") ?? c.req.header(REQUEST_ID_HEADER);
  return id?.trim().slice(0, MAX_REQUEST_ID_LENGTH) || undefined;
}

/**
 * The template of the route that answered. When a middleware answered first, such as a refused
 * sign-in, it is the route the request was for.
 */
function answeredRoute(c: Context) {
  const handlers = matchedRoutes(c).filter((route) => route.method !== "ALL");
  const current = routePath(c);
  return handlers.find((route) => route.path === current)?.path ?? handlers[0]?.path ?? "unmatched";
}

/**
 * The error code of a JSON error answer, and which fields were invalid. The answer's message is
 * left out: some messages quote file names and other customer text.
 */
async function readFailure(
  response: Response,
): Promise<{ code?: string; invalidFields?: string[] }> {
  if (!response.headers.get("content-type")?.includes("json")) {
    return {};
  }
  let body: { error?: unknown; details?: { issues?: unknown } | null } | null;
  try {
    body = await response.clone().json();
  } catch {
    // An empty or cut-off body has no code to log.
    return {};
  }
  const code = body?.error;
  const invalidFields = topLevelFields(body?.details?.issues);
  return {
    ...(typeof code === "string" && ERROR_CODE_PATTERN.test(code) ? { code } : {}),
    ...(invalidFields.length > 0 ? { invalidFields } : {}),
  };
}

/** Only the first part of each path: deeper parts can be keys the caller made up. */
function topLevelFields(issues: unknown): string[] {
  if (!Array.isArray(issues)) {
    return [];
  }
  const fields = issues
    .map((issue: { path?: unknown } | null) => (Array.isArray(issue?.path) ? issue.path[0] : null))
    .filter((field) => typeof field === "string");
  return [...new Set(fields)].slice(0, MAX_INVALID_FIELDS);
}
