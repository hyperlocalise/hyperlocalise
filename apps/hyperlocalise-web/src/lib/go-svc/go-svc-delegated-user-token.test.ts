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

import { mintGoSvcDelegatedUserToken } from "./go-svc-delegated-user-token";

describe("mintGoSvcDelegatedUserToken", () => {
  // delegated-user-token_test.go in go-svc expects the same token from the same input.
  it("signs the token go-svc verifies", () => {
    expect(
      mintGoSvcDelegatedUserToken(
        "this-is-a-test-cookie-password-at-least-32-characters",
        { workosUserId: "user_mcp", organizationSlug: "acme" },
        1_800_000_000,
      ),
    ).toBe(
      "hlu1.eyJzdWIiOiJ1c2VyX21jcCIsIm9yZyI6ImFjbWUiLCJleHAiOjE4MDAwMDAwMDB9.Imwhuu1R8ZjgpzPArU3YbJJv-ZlOnhXVEMzlBW43A5w",
    );
  });
});
