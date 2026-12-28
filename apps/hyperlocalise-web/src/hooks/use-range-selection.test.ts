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
import { renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vite-plus/test";

import { useRangeSelection } from "./use-range-selection";

function setup() {
  const onSelect = vi.fn();
  const view = renderHook(
    ({ ids, selectedCount }) => useRangeSelection({ ids, selectedCount, onSelect }),
    { initialProps: { ids: ["a", "b", "c", "d"], selectedCount: 0 } },
  );
  return { onSelect, ...view };
}

describe("useRangeSelection", () => {
  it("gives every row between two clicks the state of the last one, in either direction", () => {
    const { onSelect, result, rerender } = setup();
    result.current("d", true, false);
    rerender({ ids: ["a", "b", "c", "d"], selectedCount: 1 });
    result.current("b", true, true);
    expect(onSelect).toHaveBeenLastCalledWith(["b", "c", "d"], true);
    result.current("c", false, true);
    expect(onSelect).toHaveBeenLastCalledWith(["b", "c"], false);
  });

  it("changes one row when the last one clicked is off the list or the selection was cleared", () => {
    const { onSelect, result, rerender } = setup();
    result.current("a", true, false);
    rerender({ ids: ["b", "c", "d"], selectedCount: 1 });
    result.current("c", true, true);
    expect(onSelect).toHaveBeenLastCalledWith(["c"], true);
    rerender({ ids: ["b", "c", "d"], selectedCount: 0 });
    result.current("d", true, true);
    expect(onSelect).toHaveBeenLastCalledWith(["d"], true);
  });
});
