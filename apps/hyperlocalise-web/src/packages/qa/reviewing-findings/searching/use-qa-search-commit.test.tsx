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
import { runInAction } from "mobx";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { QaSearchStore } from "../qa-search-store";
import { useQaSearchCommit } from "./use-qa-search-commit";

describe("useQaSearchCommit", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("searches once typing pauses", () => {
    const search = new QaSearchStore();
    renderHook(() => useQaSearchCommit(search));

    runInAction(() => search.setDraft("pri"));
    vi.advanceTimersByTime(200);
    runInAction(() => search.setDraft("price"));
    vi.advanceTimersByTime(200);
    expect(search.text).toBe("");

    vi.advanceTimersByTime(50);
    expect(search.text).toBe("price");
  });

  it("finishes a search that was left before typing paused", () => {
    const search = new QaSearchStore();
    const first = renderHook(() => useQaSearchCommit(search));
    runInAction(() => search.setDraft("price"));
    first.unmount();
    vi.advanceTimersByTime(1000);
    expect(search.isWaiting).toBe(true);

    renderHook(() => useQaSearchCommit(search));
    vi.advanceTimersByTime(250);
    expect(search.text).toBe("price");
    expect(search.isWaiting).toBe(false);
  });
});
