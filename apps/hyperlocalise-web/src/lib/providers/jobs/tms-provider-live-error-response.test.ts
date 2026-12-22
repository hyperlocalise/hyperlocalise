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
import { describe, expect, it } from "vite-plus/test";

import { CrowdinApiError } from "@/lib/providers/adapters/crowdin/crowdin-api";

import { TmsProviderLivePartialCreateError } from "./tms-provider-live-error";
import {
  getTmsProviderLiveErrorStatus,
  tmsProviderLiveErrorResponse,
} from "./tms-provider-live-error-response";

describe("getTmsProviderLiveErrorStatus", () => {
  it.each([
    ["crowdin_user_auth_invalid", 401],
    ["crowdin_user_connection_required", 401],
    ["crowdin_user_connection_auth_mode_mismatch", 401],
    ["phrase_user_auth_invalid", 401],
    ["phrase_user_connection_required", 401],
    ["crowdin_auth_invalid", 401],
    ["no_active_tms_provider", 404],
    ["invalid_encoded_job_id", 400],
    ["invalid_crowdin_assignee_id", 400],
    ["crowdin_cat_all_files_query_too_large", 400],
    ["crowdin_hidden_strings_forbidden", 400],
    ["crowdin_translation_update_rejected", 400],
    ["invalid_smartling_project_id", 400],
    ["invalid_smartling_string_id", 400],
    ["smartling_auth_invalid", 401],
    ["provider_fetcher_unavailable", 501],
    ["provider_description_edit_unsupported", 501],
    ["provider_task_create_partial", 207],
    ["tms_provider_unavailable", 503],
    ["unknown_code", 500],
  ] as const)("maps %s to %i", (code, status) => {
    expect(getTmsProviderLiveErrorStatus(code)).toBe(status);
  });
});

describe("tmsProviderLiveErrorResponse", () => {
  const jsonContext = {
    json: (body: object, status: number) => new Response(JSON.stringify(body), { status }) as never,
  };

  it.each([
    ["a server error", new CrowdinApiError("Crowdin API returned HTTP 503", 503, null)],
    ["a rate limit", new CrowdinApiError("Crowdin API returned HTTP 429", 429, null)],
    ["no response", new TypeError("fetch failed")],
  ])("says the TMS is not responding after %s", async (_name, error) => {
    const response = tmsProviderLiveErrorResponse(jsonContext, error);

    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toMatchObject({ error: "tms_provider_unavailable" });
  });

  it.each([
    ["a refused request", new CrowdinApiError("Crowdin API returned HTTP 400", 400, null)],
    ["a bug of ours", new TypeError("x is not a function")],
  ])("rethrows %s", (_name, error) => {
    expect(() => tmsProviderLiveErrorResponse(jsonContext, error)).toThrow(error);
  });

  it("includes created jobs for partial provider create failures", async () => {
    const jobs = [{ id: "job-1" }, { id: "job-2" }];
    let captured: { body: unknown; status: number } | null = null;
    const c = {
      json(body: object, status: number) {
        captured = { body, status };
        return new Response(JSON.stringify(body), { status }) as never;
      },
    };

    tmsProviderLiveErrorResponse(
      c,
      new TmsProviderLivePartialCreateError(
        "Created 2 of 3 jobs, then failed: boom",
        jobs.length,
        jobs,
      ),
    );

    expect(captured).toEqual({
      status: 207,
      body: {
        error: "provider_task_create_partial",
        message: "Created 2 of 3 jobs, then failed: boom",
        createdCount: 2,
        jobs,
      },
    });
  });
});
