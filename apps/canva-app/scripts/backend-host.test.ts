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

import {
  LOCAL_HYPERLOCALISE_APP_URL,
  PRODUCTION_HYPERLOCALISE_APP_URL,
  backendHostForBuild,
} from "./backend-host";

describe("backendHostForBuild", () => {
  it("embeds the hosted app in production bundles and ignores the dev host", () => {
    expect(
      backendHostForBuild({ mode: "production", devBackendHost: "http://localhost:3000" }),
    ).toBe(PRODUCTION_HYPERLOCALISE_APP_URL);
  });

  it("lets an explicit bundle host override production", () => {
    expect(
      backendHostForBuild({
        mode: "production",
        bundleBackendHost: " https://staging.hyperlocalise.com/ ",
      }),
    ).toBe("https://staging.hyperlocalise.com");
  });

  it("uses the dev host in development, falling back to localhost", () => {
    expect(
      backendHostForBuild({ mode: "development", devBackendHost: "https://abc.ngrok.app" }),
    ).toBe("https://abc.ngrok.app");
    expect(backendHostForBuild({ mode: "development", devBackendHost: "  " })).toBe(
      LOCAL_HYPERLOCALISE_APP_URL,
    );
  });
});
