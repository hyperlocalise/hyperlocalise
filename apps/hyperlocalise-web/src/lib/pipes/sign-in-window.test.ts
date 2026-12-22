// @vitest-environment happy-dom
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

import { closeReturnedSignInWindow } from "./sign-in-window";

describe("closeReturnedSignInWindow", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it.each([
    ["the provider's own sign-in window", "?pipesCallback=linear", {}, true],
    ["another provider's sign-in window", "?pipesCallback=hubspot", {}, false],
    ["the Integrations page itself", "", {}, false],
    ["a tab the person opened", "?pipesCallback=linear", null, false],
  ])("handles %s", (_name, search, opener, closes) => {
    const close = vi.fn();
    vi.stubGlobal("window", { location: { search }, opener, close });
    closeReturnedSignInWindow("linear");
    expect(close).toHaveBeenCalledTimes(closes ? 1 : 0);
  });
});
