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

import { GoSvcClientError } from "@/lib/go-svc/go-svc-request";

import { isSessionExpiredError, signInAgainUrl } from "./content-editor-session-expired-error";

describe("isSessionExpiredError", () => {
  it("knows a refused token, a missing token and a failed refresh", () => {
    expect(
      isSessionExpiredError(
        new GoSvcClientError({ code: "unauthorized", message: "Unauthorized", status: 401 }),
      ),
    ).toBe(true);
    expect(
      isSessionExpiredError(
        new GoSvcClientError({ code: "missing_access_token", message: "No token" }),
      ),
    ).toBe(true);
    expect(isSessionExpiredError(new Error("Failed to refresh access token"))).toBe(true);
  });

  it("leaves other failures alone", () => {
    expect(
      isSessionExpiredError(
        new GoSvcClientError({ code: "forbidden", message: "Forbidden", status: 403 }),
      ),
    ).toBe(false);
    expect(
      isSessionExpiredError(new GoSvcClientError({ code: "network_error", message: "Offline" })),
    ).toBe(false);
    expect(isSessionExpiredError(new Error("Something else"))).toBe(false);
  });
});

describe("signInAgainUrl", () => {
  it("comes back to the same page, string and all", () => {
    expect(
      signInAgainUrl({ pathname: "/acme/projects/p1/editor", search: "?segment=s1", hash: "" }),
    ).toBe("/auth/sign-in?returnTo=%2Facme%2Fprojects%2Fp1%2Feditor%3Fsegment%3Ds1");
  });
});
