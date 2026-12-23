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

import { preferredScrollBehavior } from "./scroll-behavior";

afterEach(() => vi.unstubAllGlobals());

describe("preferredScrollBehavior", () => {
  it("scrolls smoothly by default", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    expect(preferredScrollBehavior()).toBe("smooth");
  });

  it("jumps straight there under reduced motion", () => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query === "(prefers-reduced-motion: reduce)",
    }));
    expect(preferredScrollBehavior()).toBe("auto");
  });
});
