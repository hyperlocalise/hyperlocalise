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
  isPipesProviderConnectable,
  supportsPipesApiKey,
  supportsPipesOAuth,
  type PipesProviderAvailability,
} from "./availability";

const connectable: PipesProviderAvailability = {
  workosConfigured: true,
  providerConfigured: true,
  providerEnabled: true,
  supportedAuthMethods: ["oauth", "api_key"],
};

describe("pipes availability helpers", () => {
  it("reads sign-in and API key support from the auth methods", () => {
    expect(supportsPipesOAuth(connectable)).toBe(true);
    expect(supportsPipesApiKey(connectable)).toBe(true);
    expect(supportsPipesOAuth({ ...connectable, supportedAuthMethods: ["api_key"] })).toBe(false);
    expect(supportsPipesApiKey({ ...connectable, supportedAuthMethods: ["oauth"] })).toBe(false);
  });

  it("treats an empty auth method list as API key capable", () => {
    expect(supportsPipesApiKey({ ...connectable, supportedAuthMethods: [] })).toBe(true);
  });

  it("is connectable only when configured and enabled", () => {
    expect(isPipesProviderConnectable(connectable)).toBe(true);
    expect(isPipesProviderConnectable({ ...connectable, providerEnabled: false })).toBe(false);
    expect(isPipesProviderConnectable({ ...connectable, workosConfigured: false })).toBe(false);
  });
});
