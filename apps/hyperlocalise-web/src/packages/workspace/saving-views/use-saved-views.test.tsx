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
import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { onTableSettingsChange, useTableLayout } from "@/components/ui/use-table-layout";

import type { SavedViewFormat } from "./saved-view";
import { savedViewFixture } from "./saved-views.fixture";
import { useSavedViews } from "./use-saved-views";

type State = { status?: string };
const format: SavedViewFormat<State> = {
  write: ({ status }) => ({ status }),
  read: ({ status }) => ({ status: status as string | undefined }),
};
const views = [
  savedViewFixture({
    id: "1",
    state: { status: "done", columns: { order: ["due"], widths: {}, hidden: [] } },
  }),
];
const source = {
  views,
  create: () => Promise.resolve(true),
  update: () => Promise.resolve(true),
  remove: () => {},
};

function setup() {
  return renderHook(
    ({ state }: { state: State }) => ({
      savedViews: useSavedViews({ source, format, state, onOpen: () => {}, tableId: "jobs" }),
      table: useTableLayout("jobs"),
      other: useTableLayout("projects"),
    }),
    { initialProps: { state: {} as State } },
  );
}

describe("useSavedViews with a table", () => {
  afterEach(() => localStorage.clear());

  it("shows the view's columns while it is open, and never changes the usual ones", () => {
    const told = vi.fn();
    const stop = onTableSettingsChange(told);
    const { result, rerender, unmount } = setup();
    act(() => result.current.table.onLayoutChange({ hidden: ["due"] }));
    expect(told).toHaveBeenCalledOnce();

    rerender({ state: { status: "done" } });
    expect(result.current.table.layout.order).toEqual(["due"]);
    expect(result.current.table.layout.hidden).toEqual([]);
    expect(result.current.other.isChanged).toBe(false);

    act(() => {
      result.current.table.onLayoutChange({ widths: { due: 200 } });
      result.current.table.onLayoutChange({ hidden: ["status"] });
    });
    expect(result.current.table.layout).toEqual({
      order: ["due"],
      widths: { due: 200 },
      hidden: ["status"],
    });
    // Neither this browser nor the account hears of it.
    expect(told).toHaveBeenCalledOnce();

    rerender({ state: {} });
    expect(result.current.table.layout).toEqual({ order: [], widths: {}, hidden: ["due"] });

    rerender({ state: { status: "done" } });
    unmount();
    const { result: next } = renderHook(() => useTableLayout("jobs"));
    expect(next.current.layout.hidden).toEqual(["due"]);
    stop();
  });
});
