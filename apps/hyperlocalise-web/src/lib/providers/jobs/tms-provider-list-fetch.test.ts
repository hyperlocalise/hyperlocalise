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

import { GoSvcClientError } from "@/lib/go-svc/go-svc-client";

import { loadTmsLiveList } from "./tms-provider-list-fetch";

function failing(code: string, status: number, message = "Generic") {
  return async (): Promise<never> => {
    throw new GoSvcClientError({ code, message, status });
  };
}

describe("loadTmsLiveList", () => {
  it("returns an empty list when no TMS is connected", async () => {
    await expect(loadTmsLiveList(failing("tms_not_connected", 409), "Failed")).resolves.toEqual([]);
  });

  it("says why the TMS refused the list", async () => {
    await expect(
      loadTmsLiveList(
        failing("crowdin_user_connection_required", 400, "Connect Crowdin"),
        "Failed to load TMS jobs",
      ),
    ).rejects.toThrow("Connect Crowdin");
  });

  it("says so when the TMS refuses the saved credentials", async () => {
    await expect(
      loadTmsLiveList(
        failing("smartling_auth_invalid", 409, "Smartling refused the saved credentials."),
        "Failed to load TMS projects",
      ),
    ).rejects.toThrow("Smartling refused the saved credentials.");
  });

  it("names the list that failed on an internal error", async () => {
    await expect(
      loadTmsLiveList(failing("internal_error", 500), "Failed to load TMS jobs"),
    ).rejects.toThrow("Failed to load TMS jobs");
  });

  it("returns the loaded items", async () => {
    await expect(loadTmsLiveList(async () => [{ id: "1" }], "Failed")).resolves.toEqual([
      { id: "1" },
    ]);
  });
});
