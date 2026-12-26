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
import { describe, expect, it, vi } from "vite-plus/test";

import { createIntercomClient } from "./client";
import { INTERCOM_API_VERSION } from "./constants";

const { IntercomClient } = vi.hoisted(() => ({ IntercomClient: vi.fn(function () {}) }));

vi.mock("intercom-client", () => ({ IntercomClient }));

describe("createIntercomClient", () => {
  it("calls the connection's region with a trimmed token and a fixed API version", () => {
    createIntercomClient({ accessToken: "  token  ", restEndpoint: "eu" });

    expect(IntercomClient).toHaveBeenCalledWith({
      token: "token",
      environment: "https://api.eu.intercom.io",
      headers: { "Intercom-Version": INTERCOM_API_VERSION },
    });
  });
});
