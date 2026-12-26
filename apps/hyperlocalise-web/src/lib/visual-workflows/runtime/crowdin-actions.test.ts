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

import { crowdinFailure } from "./crowdin-actions";

const refused = (status: number, body: unknown) =>
  crowdinFailure(
    new CrowdinApiError(`Crowdin API returned HTTP ${status} for /tasks`, status, body),
  );

describe("crowdinFailure", () => {
  it("repeats what Crowdin says is wrong with the request", () => {
    expect(
      refused(400, {
        errors: [
          { error: { key: "languageId", errors: [{ code: "x", message: "Language not found" }] } },
        ],
      }),
    ).toMatchObject({
      ok: false,
      error: {
        code: "crowdin_request_failed",
        message: "Crowdin refused the request (HTTP 400): Language not found.",
      },
    });
    expect(refused(503, { error: { code: 503, message: "Service Unavailable." } })).toMatchObject({
      error: { message: "Crowdin refused the request (HTTP 503): Service Unavailable." },
    });
  });

  it("gives the status when Crowdin gives no reason", () => {
    expect(refused(502, "<html>")).toMatchObject({
      error: {
        code: "crowdin_request_failed",
        message: "Crowdin API returned HTTP 502 for /tasks",
      },
    });
  });

  it("tells a rejected connection, a missing permission and a missing file apart", () => {
    const codes = [401, 403, 404].map((status) => {
      const result = refused(status, null);
      return result.ok ? null : result.error.code;
    });
    expect(codes).toEqual(["crowdin_auth_invalid", "crowdin_forbidden", "crowdin_not_found"]);
  });
});
