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

import { LokaliseApiError } from "@/lib/providers/adapters/lokalise/lokalise-api";
import { PhraseTmsApiError } from "@/lib/providers/adapters/phrase/phrase-tms-api";
import { SmartlingApiError } from "@/lib/providers/adapters/smartling/smartling-api";

import { tmsFailure } from "./tms-failure";
import { TmsWorkError } from "./tms-work";

describe("tmsFailure", () => {
  it("repeats each TMS's own reason for refusing a request", () => {
    const smartling = new SmartlingApiError("x", 400, "VALIDATION_ERROR", {
      response: { code: "VALIDATION_ERROR", errors: [{ message: "Due date is in the past." }] },
    });
    const phrase = new PhraseTmsApiError("x", 400, {
      errorCode: "InvalidLanguage",
      errorDescription: "Language is not in the project",
    });
    const lokalise = new LokaliseApiError("x", 400, { error: { message: "Invalid user" } });

    expect(tmsFailure("smartling", smartling).error).toEqual({
      code: "smartling_request_failed",
      message: "Smartling refused the request (HTTP 400): Due date is in the past.",
    });
    expect(tmsFailure("phrase", phrase).error.message).toContain("Language is not in the project");
    expect(tmsFailure("lokalise", lokalise).error.message).toContain("Invalid user");
  });

  it("tells a rejected connection, a missing right and a missing job apart", () => {
    const failures = [401, 403, 404].map(
      (status) => tmsFailure("lokalise", new LokaliseApiError("x", status, null)).error,
    );

    expect(failures.map((failure) => failure.code)).toEqual([
      "lokalise_auth_invalid",
      "lokalise_forbidden",
      "lokalise_not_found",
    ]);
    // Connections from before the app asked for files and tasks need to be made again.
    expect(failures[1]!.message).toContain("Reconnect Lokalise");
  });

  it("keeps our own words, and shows nothing of an unknown error", () => {
    expect(tmsFailure("phrase", new TmsWorkError("code", "Words.")).error).toEqual({
      code: "code",
      message: "Words.",
    });
    expect(tmsFailure("phrase", new Error("secret host")).error.message).not.toContain("secret");
  });
});
