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

import { containsGlossaryTerm } from "./term-ranges";

describe("containsGlossaryTerm", () => {
  it("matches whole words case-insensitively", () => {
    expect(containsGlossaryTerm("Open the Dashboard settings", "Dashboard")).toBe(true);
    expect(containsGlossaryTerm("Open the dashboard settings", "Dashboard")).toBe(true);
    expect(containsGlossaryTerm("Open the Dashboards settings", "Dashboard")).toBe(false);
  });

  it("uses unicode word boundaries for multi-word target terms", () => {
    expect(containsGlossaryTerm("Mở Bảng điều khiển", "Bảng điều khiển")).toBe(true);
    expect(containsGlossaryTerm("xềBảng điều khiển", "Bảng điều khiển")).toBe(false);
  });
});
