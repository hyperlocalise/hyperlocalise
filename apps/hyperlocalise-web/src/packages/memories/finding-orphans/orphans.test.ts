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

import { countOrphans, shownOrphanReason } from "./orphans";
import { orphanCounts } from "./orphans.fixture";

describe("orphans", () => {
  it("counts one language or all of them", () => {
    expect(countOrphans(orphanCounts, "textRemoved")).toBe(4);
    expect(countOrphans(orphanCounts, "textRemoved", "fr-FR")).toBe(1);
    expect(countOrphans(orphanCounts, "textChanged", "fr-FR")).toBe(0);
  });

  it("goes to the next reason when the chosen one has no entries left", () => {
    expect(shownOrphanReason(orphanCounts, null)).toBe("projectDeleted");
    expect(shownOrphanReason(orphanCounts, "textChanged")).toBe("textChanged");
    const left = orphanCounts.filter(({ reason }) => reason === "textChanged");
    expect(shownOrphanReason(left, "textRemoved")).toBe("textChanged");
    expect(shownOrphanReason([], "textRemoved")).toBeNull();
  });
});
