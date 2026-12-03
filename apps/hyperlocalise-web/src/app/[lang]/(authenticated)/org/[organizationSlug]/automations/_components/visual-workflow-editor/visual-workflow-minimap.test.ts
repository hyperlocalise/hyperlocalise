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

import { MINIMAP_MIN_CANVAS_WIDTH, workflowNeedsOverview } from "./visual-workflow-minimap";

const CANVAS = { width: 1200, height: 800 };

describe("workflowNeedsOverview", () => {
  it("leaves a workflow that fits at a readable zoom without a map", () => {
    // Three 280px steps in a row fit a 1200px canvas at about 1x.
    expect(workflowNeedsOverview({ width: 900, height: 160 }, CANVAS)).toBe(false);
  });

  it("shows the map once fitting the workflow would shrink the steps too far", () => {
    expect(workflowNeedsOverview({ width: 3200, height: 600 }, CANVAS)).toBe(true);
    expect(workflowNeedsOverview({ width: 900, height: 1400 }, CANVAS)).toBe(true);
  });

  it("keeps a narrow canvas free of the map", () => {
    expect(
      workflowNeedsOverview(
        { width: 3200, height: 600 },
        { width: MINIMAP_MIN_CANVAS_WIDTH - 1, height: 800 },
      ),
    ).toBe(false);
  });

  it("shows no map for an empty or unmeasured workflow", () => {
    expect(workflowNeedsOverview({ width: 0, height: 0 }, CANVAS)).toBe(false);
    expect(workflowNeedsOverview({ width: 3200, height: 600 }, { width: 0, height: 0 })).toBe(
      false,
    );
  });
});
