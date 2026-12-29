/* @vitest-environment happy-dom */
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
import { act, render, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { useTableLayout } from "@/components/ui/use-table-layout";

import { TableSettingsSync } from "./table-settings-sync";

const account = vi.hoisted(() => ({
  isLoading: false,
  isError: false,
  preferences: {} as Record<string, unknown>,
  update: vi.fn(async () => undefined),
}));
vi.mock("./user-preferences-provider", () => ({ useUserPreferences: () => account }));

const list = (id: string) => renderHook(() => useTableLayout(id)).result;

describe("TableSettingsSync", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    Object.assign(account, { isLoading: false, isError: false, preferences: {} });
    account.update.mockClear();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("puts the account's columns and row size in place, and keeps lists it doesn't name", () => {
    const [here, elsewhere, reset] = [list("here"), list("elsewhere"), list("reset")];
    act(() => {
      here.current.onLayoutChange({ hidden: ["due"] });
      reset.current.onLayoutChange({ hidden: ["due"] });
    });
    account.preferences = {
      tableRowSize: "comfortable",
      tableLayouts: {
        elsewhere: { order: ["status"], widths: { name: 300 }, hidden: null },
        reset: { order: [], widths: {}, hidden: [] },
      },
    };
    render(<TableSettingsSync />);

    expect(here.current.layout.hidden).toEqual(["due"]);
    expect(elsewhere.current.layout).toEqual({
      order: ["status"],
      widths: { name: 300 },
      hidden: [],
    });
    expect(reset.current.isChanged).toBe(false);
    expect(here.current.rowSize).toBe("comfortable");
    act(() => void vi.runAllTimers());
    expect(account.update).not.toHaveBeenCalled();
  });

  it("saves changes made close together at once", () => {
    const [jobs, projects] = [list("jobs"), list("projects")];
    render(<TableSettingsSync />);
    act(() => {
      jobs.current.onLayoutChange({ widths: { name: 200 } });
      jobs.current.onLayoutChange({ widths: { name: 216 } });
      projects.current.onLayoutChange({ hidden: ["due"] });
      projects.current.onRowSizeChange("compact");
    });
    expect(account.update).not.toHaveBeenCalled();
    act(() => void vi.runAllTimers());
    expect(account.update).toHaveBeenCalledExactlyOnceWith({
      tableRowSize: "compact",
      tableLayouts: {
        jobs: { order: [], widths: { name: 216 }, hidden: [] },
        projects: { order: [], widths: {}, hidden: ["due"] },
      },
    });
  });

  it("sends an empty layout for a list that was reset, and what is waiting when it goes away", () => {
    const jobs = list("jobs");
    const { unmount } = render(<TableSettingsSync />);
    act(() => jobs.current.onReset());
    unmount();
    expect(account.update).toHaveBeenCalledExactlyOnceWith({
      tableLayouts: { jobs: { order: [], widths: {}, hidden: [] } },
    });
  });

  it("saves nothing while the account has not loaded", () => {
    account.isError = true;
    const jobs = list("jobs");
    render(<TableSettingsSync />);
    act(() => jobs.current.onLayoutChange({ hidden: ["due"] }));
    act(() => void vi.runAllTimers());
    expect(account.update).not.toHaveBeenCalled();
  });
});
