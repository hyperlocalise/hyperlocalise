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
import type { TypedResponse } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";

import { createLogger } from "@/lib/log";
import { TmsProviderLiveError } from "@/lib/providers/jobs/tms-provider-live-error";

const logger = createLogger("tms-provider-live");

type JsonContext = {
  json<T extends object, U extends ContentfulStatusCode>(
    body: T,
    status: U,
  ): Response & TypedResponse<T, U, "json">;
};

export const TMS_PROVIDER_UNAVAILABLE_CODE = "tms_provider_unavailable";

const PROVIDER_API_ERROR_NAMES = new Set([
  "CrowdinApiError",
  "LokaliseApiError",
  "PhraseApiError",
  "PhraseTmsApiError",
  "SmartlingApiError",
]);

/** The TMS itself is down, overloaded or unreachable, rather than refusing this request. */
function isTmsProviderOutage(error: unknown): error is Error {
  if (!(error instanceof Error)) {
    return false;
  }
  if (PROVIDER_API_ERROR_NAMES.has(error.name)) {
    const { status } = error as { status?: unknown };
    return typeof status === "number" && (status >= 500 || status === 429);
  }
  // What Node's fetch throws when it gets no response at all.
  return error instanceof TypeError && error.message === "fetch failed";
}

export type TmsProviderLiveErrorStatus = 400 | 401 | 404 | 409 | 500 | 501 | 503;
export type TmsProviderLiveErrorBody = {
  error: string;
  message: string;
};

export function getTmsProviderLiveErrorStatus(code: string): TmsProviderLiveErrorStatus {
  switch (code) {
    case "no_active_tms_provider":
    case "cat_segment_not_found":
      return 404;
    case "crowdin_auth_invalid":
    case "crowdin_user_auth_invalid":
    case "crowdin_user_connection_required":
    case "crowdin_user_connection_auth_mode_mismatch":
    case "phrase_auth_invalid":
    case "phrase_user_auth_invalid":
    case "phrase_user_connection_required":
    case "lokalise_auth_invalid":
    case "lokalise_user_auth_invalid":
    case "lokalise_user_connection_required":
    case "smartling_auth_invalid":
    case "smartling_user_auth_invalid":
    case "smartling_user_connection_required":
    case "tms_not_connected":
      return 401;
    // The translation changed in the TMS since the person loaded it.
    case "stale_base":
      return 409;
    case "invalid_encoded_job_id":
    case "invalid_crowdin_project_or_file_id":
    case "invalid_crowdin_project_or_string_id":
    case "invalid_crowdin_project_or_comment_id":
    case "crowdin_hidden_strings_forbidden":
    case "crowdin_translation_update_rejected":
    case "crowdin_cat_all_files_query_too_large":
    case "invalid_phrase_project_id":
    case "invalid_smartling_project_id":
    case "invalid_smartling_string_id":
    case "invalid_smartling_comment_id":
    case "smartling_translation_empty":
    case "smartling_translation_not_saved":
    case "phrase_target_locale_not_found":
    case "phrase_cat_queue_filter_unsupported":
    case "lokalise_cat_queue_filter_unsupported":
    case "invalid_lokalise_file_id":
    case "invalid_lokalise_key_id":
    case "lokalise_target_locale_not_found":
    case "lokalise_translation_not_saved":
    case "tms_request_failed":
    case "invalid_job_update":
    case "unsupported_job_field_update":
    case "invalid_crowdin_assignee_id":
    case "provider_base_url_invalid":
      return 400;
    case "provider_fetcher_unavailable":
    case "provider_description_edit_unsupported":
    case "provider_comments_read_unsupported":
    case "provider_cat_unsupported":
    case "provider_cat_all_files_unsupported":
      return 501;
    case TMS_PROVIDER_UNAVAILABLE_CODE:
    // go-svc, or the TMS behind it, gave no answer.
    case "network_error":
    case "tms_timeout":
    case "tms_unavailable":
    case "tms_unreachable":
    // WorkOS, which keeps members' accounts, gave no answer.
    case "tms_accounts_unavailable":
      return 503;
    default:
      return 500;
  }
}

export function tmsProviderLiveErrorResponse(
  c: JsonContext,
  error: unknown,
): Response & TypedResponse<TmsProviderLiveErrorBody, TmsProviderLiveErrorStatus, "json"> {
  if (error instanceof TmsProviderLiveError) {
    return c.json(
      { error: error.code, message: error.message },
      getTmsProviderLiveErrorStatus(error.code),
    );
  }

  if (isTmsProviderOutage(error)) {
    // The message can hold a search the person typed, so only its kind is logged.
    logger.warn(
      { errorName: error.name, status: (error as { status?: number }).status ?? null },
      "TMS provider unavailable",
    );
    return c.json(
      {
        error: TMS_PROVIDER_UNAVAILABLE_CODE,
        message: "The connected TMS isn't responding. Try again in a few minutes.",
      },
      getTmsProviderLiveErrorStatus(TMS_PROVIDER_UNAVAILABLE_CODE),
    );
  }

  throw error;
}
