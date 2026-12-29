"use client";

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

import { nextStudioView } from "./use-studio-keys";

describe("nextStudioView", () => {
  it("goes to the wide view and back with F", () => {
    expect(nextStudioView("studio", "f")).toBe("wide");
    expect(nextStudioView("wide", "f")).toBe("studio");
    expect(nextStudioView("picture", "f")).toBe("wide");
  });
  it("shows only the picture with H, and its panels again with H or Esc", () => {
    expect(nextStudioView("studio", "h")).toBe("picture");
    expect(nextStudioView("picture", "h")).toBe("wide");
    expect(nextStudioView("picture", "escape")).toBe("wide");
  });
  it("leaves other keys alone, and Esc for the tools", () => {
    expect(nextStudioView("wide", "escape")).toBeNull();
    expect(nextStudioView("studio", "s")).toBeNull();
  });
});
