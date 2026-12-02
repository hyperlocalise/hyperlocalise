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
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { reflectCorsAllowOrigin, splitConfiguredCorsOrigins } from "./integration-cors";

describe("integration-cors", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("treats * as allow-any only in development", () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("HYPERLOCALISE_PUBLIC_APP_URL", "http://localhost:3000");
    expect(splitConfiguredCorsOrigins("*")).toEqual({
      origins: [],
      allowAnyInDevelopment: true,
    });

    vi.stubEnv("NODE_ENV", "production");
    expect(splitConfiguredCorsOrigins("*")).toEqual({
      origins: [],
      allowAnyInDevelopment: false,
    });
  });

  it("allows any origin in development when public app URL uses ngrok", () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv(
      "HYPERLOCALISE_PUBLIC_APP_URL",
      "https://e5b7-2402-800-6394-5226-4599-7033-8d15-52be.ngrok-free.app",
    );
    expect(splitConfiguredCorsOrigins(undefined).allowAnyInDevelopment).toBe(true);
  });

  it("reflects unknown origins when allow-any is enabled", () => {
    expect(reflectCorsAllowOrigin("https://preview.example", true, () => false)).toBe(
      "https://preview.example",
    );
    expect(reflectCorsAllowOrigin(undefined, true, () => false)).toBe("*");
  });
});
