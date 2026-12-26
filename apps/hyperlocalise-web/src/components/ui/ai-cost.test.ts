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

import { timesAiCost } from "./ai-cost";
import { sampleAiCost } from "./ai-cost.fixture";

describe("timesAiCost", () => {
  it("compares all of the work with what is left", () => {
    expect(timesAiCost(sampleAiCost(0.25, 1), 12)).toMatchObject({
      costUsd: 3,
      credit: { level: "left", enough: false },
    });
  });

  it("promises nothing about several to people who see no amounts", () => {
    const one = { state: "ready", credit: { level: "left", enough: true } } as const;

    expect(timesAiCost(one, 1)).toMatchObject({ credit: { enough: true } });
    expect(timesAiCost(one, 12)).toMatchObject({ credit: { enough: null } });
  });

  it("keeps a cost that is not known unknown", () => {
    const unknown = { state: "ready", costUsd: null, credit: null } as const;

    expect(timesAiCost(unknown, 12)).toMatchObject({ costUsd: null });
  });
});
