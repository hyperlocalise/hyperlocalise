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
// @vitest-environment happy-dom

import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { openCenteredOAuthWindow } from "./open-centered-oauth-window";

describe("openCenteredOAuthWindow", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("centers the popup on the current window", () => {
    Object.defineProperty(window, "screenX", { configurable: true, value: 100 });
    Object.defineProperty(window, "screenY", { configurable: true, value: 80 });
    Object.defineProperty(window, "outerWidth", { configurable: true, value: 1200 });
    Object.defineProperty(window, "outerHeight", { configurable: true, value: 900 });

    const openMock = vi.fn(() => ({ moveTo: vi.fn() }));
    vi.stubGlobal("open", openMock);

    openCenteredOAuthWindow("https://app.example.test/consent?popup=1", "test-popup", 520, 720);

    expect(openMock).toHaveBeenCalledWith(
      "https://app.example.test/consent?popup=1",
      "test-popup",
      expect.stringMatching(/left=440.*top=170/),
    );
  });
});
