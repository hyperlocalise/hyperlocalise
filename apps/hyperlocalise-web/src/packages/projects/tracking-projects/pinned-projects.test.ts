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

import { splitPinned } from "./pinned-projects";

describe("splitPinned", () => {
  it("sorts pinned projects by name and keeps the order of the others", () => {
    const projects = [
      { name: "Web" },
      { name: "iOS", isPinned: true },
      { name: "Android", isPinned: true },
      { name: "Docs", isPinned: false },
    ];
    const { pinned, others } = splitPinned(projects);
    expect(pinned.map(({ name }) => name)).toEqual(["Android", "iOS"]);
    expect(others.map(({ name }) => name)).toEqual(["Web", "Docs"]);
  });
});
