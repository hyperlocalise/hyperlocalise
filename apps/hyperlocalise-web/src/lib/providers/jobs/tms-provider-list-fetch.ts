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
import { ApiResponseError, readApiResponseError } from "@/lib/api-error";

/** Failures whose message says nothing about the list, so the caller's own is shown instead. */
const GENERIC_FAILURE_CODES = new Set(["internal_error", "tms_provider_unavailable"]);

function readErrorBody(body: unknown, fallback: string) {
  if (!body || typeof body !== "object") {
    return { code: null, message: fallback };
  }

  const { error, message } = body as { error?: unknown; message?: unknown };
  const code = typeof error === "string" ? error : null;

  if (typeof message === "string") {
    return { code, message };
  }

  if (code) {
    return { code, message: code };
  }

  return { code: null, message: fallback };
}

export async function readTmsProviderListResponse<TItem>(
  response: Response,
  listKey: string,
  fallbackMessage: string,
): Promise<TItem[]> {
  if (!response.ok) {
    if (response.status === 404) {
      const body = await response.json().catch(() => null);
      if (
        body &&
        typeof body === "object" &&
        (body as { error?: string }).error === "no_active_tms_provider"
      ) {
        return [];
      }

      const { code, message } = readErrorBody(body, fallbackMessage);
      throw new ApiResponseError(message, { code, status: response.status });
    }

    const error = await readApiResponseError(response, fallbackMessage);
    throw error.code && GENERIC_FAILURE_CODES.has(error.code)
      ? new ApiResponseError(fallbackMessage, { code: error.code, status: error.status })
      : error;
  }

  const body = (await response.json()) as Record<string, unknown>;
  const items = body[listKey];

  if (!Array.isArray(items)) {
    throw new ApiResponseError(fallbackMessage, {
      code: "invalid_response",
      status: response.status,
    });
  }

  return items as TItem[];
}
