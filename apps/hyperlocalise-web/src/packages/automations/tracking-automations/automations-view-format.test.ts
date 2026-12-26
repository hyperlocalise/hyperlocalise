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

import { automationsViewFormat } from "./automations-view-format";

const workspace = automationsViewFormat({ offersProject: true, offersType: true });
const project = automationsViewFormat({ offersProject: false, offersType: false });
const unfiltered = { query: "", status: "all", type: "all", projectId: undefined } as const;

describe("automationsViewFormat", () => {
  it("saves nothing for an unfiltered list, and reads back what it saved", () => {
    expect(workspace.write(unfiltered)).toEqual({});
    const state = { query: "sync", status: "paused", type: "agent", projectId: "shop" } as const;
    expect(workspace.read(workspace.write({ ...state, query: " sync " }))).toEqual(state);
  });

  it("tells the workspace's own automations from those of any project", () => {
    const state = { ...unfiltered, projectId: null };
    expect(workspace.read(workspace.write(state))).toEqual(state);
  });

  it("ignores values the list doesn't know", () => {
    expect(workspace.read({ status: "gone", type: 7, query: null, later: true })).toEqual(
      unfiltered,
    );
  });

  it("hides a view with a filter that the list doesn't offer", () => {
    expect(project.read({ status: "paused" })).toEqual({ ...unfiltered, status: "paused" });
    expect(project.read({ status: "paused", projectId: "shop" })).toBeNull();
    expect(project.read({ type: "workflow" })).toBeNull();
  });
});
