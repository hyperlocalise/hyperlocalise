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

import { act, renderHook } from "@testing-library/react";
import { create } from "@bufbuild/protobuf";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { ListStatusSchema } from "./gen/harmonia/v1/entities_pb";
import type { ScopeStatus } from "./harmonia-client";
import { emptyCache } from "./replica";
import {
  LIST_REFRESH_INTERVAL_MS,
  LIST_REFRESH_SPREAD_MS,
  LIST_RETRY_MAX_MS,
  PROGRESS_REFRESH_INTERVAL_MS,
  useListChanges,
} from "./use-list-changes";

const feed = vi.hoisted(() => ({
  isOn: true,
  /** By project, or "" for the workspace's projects, or the name of another list. */
  listeners: new Map<string, (view: unknown) => void>(),
}));
vi.mock("./harmonia-provider", () => {
  const reads = {
    owner: { userId: "alice", organizationId: "org" },
    subscribeToList: (
      { list, projectId }: { list: string; projectId?: string },
      listener: (view: unknown) => void,
    ) => {
      const id = projectId ?? (list === "projects" ? "" : list);
      feed.listeners.set(id, listener);
      return () => feed.listeners.delete(id);
    },
  };
  return { useHarmoniaReads: () => (feed.isOn ? reads : null) };
});

function publish(projectId: string, mark: string, status: ScopeStatus = "live") {
  const id = projectId ? "files" : "projects";
  const lists = new Map([[id, create(ListStatusSchema, { id, mark })]]);
  act(() => feed.listeners.get(projectId)?.({ ...emptyCache(), pending: [], status, lists }));
}
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(Math, "random").mockReturnValue(0);
  feed.isOn = true;
  feed.listeners.clear();
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("useListChanges", () => {
  it("follows nothing without the workspace's flag, or without a project", () => {
    feed.isOn = false;
    renderHook(() => useListChanges({ list: "projects", onChange: vi.fn() }));
    feed.isOn = true;
    renderHook(() => useListChanges({ list: "files", onChange: vi.fn() }));
    renderHook(() => useListChanges({ list: "progress", onChange: vi.fn() }));
    renderHook(() =>
      useListChanges({ list: "files", projectId: "a", enabled: false, onChange: vi.fn() }),
    );
    expect(feed.listeners.size).toBe(0);
  });

  it("follows the lists that belong to no project", () => {
    for (const list of ["tasks", "person-tasks", "guidelines"] as const)
      renderHook(() => useListChanges({ list, onChange: vi.fn() }));
    expect([...feed.listeners.keys()]).toEqual(["tasks", "person-tasks", "guidelines"]);
  });

  it("reads once when it goes live, then after changes, which it takes together", async () => {
    const onChange = vi.fn();
    renderHook(() => useListChanges({ list: "projects", onChange }));
    publish("", "1", "connecting");
    await wait(LIST_REFRESH_INTERVAL_MS);
    expect(onChange).not.toHaveBeenCalled();
    publish("", "1");
    await wait(0);
    expect(onChange).toHaveBeenCalledTimes(1);
    publish("", "1", "unavailable");
    publish("", "1");
    await wait(LIST_REFRESH_INTERVAL_MS);
    expect(onChange).toHaveBeenCalledTimes(1);

    publish("", "2");
    await wait(0);
    publish("", "3");
    publish("", "4");
    await wait(LIST_REFRESH_INTERVAL_MS - 1);
    expect(onChange).toHaveBeenCalledTimes(2);
    await wait(1);
    expect(onChange).toHaveBeenCalledTimes(3);
  });

  it("reads a project's files again on return only when they changed meanwhile", async () => {
    const onChange = vi.fn();
    const { rerender } = renderHook(
      ({ projectId }) => useListChanges({ list: "files", projectId, onChange }),
      { initialProps: { projectId: "a" } },
    );
    publish("a", "1");
    await wait(0);
    rerender({ projectId: "b" });
    expect([...feed.listeners.keys()]).toEqual(["b"]);
    publish("b", "1");
    await wait(0);
    expect(onChange).toHaveBeenCalledTimes(2);
    rerender({ projectId: "a" });
    publish("a", "1");
    await wait(LIST_REFRESH_INTERVAL_MS);
    expect(onChange).toHaveBeenCalledTimes(2);
    rerender({ projectId: "b" });
    publish("b", "2");
    await wait(0);
    expect(onChange).toHaveBeenCalledTimes(3);
  });

  it("counts progress again less often than it reads a list", async () => {
    const onChange = vi.fn();
    renderHook(() => useListChanges({ list: "progress", projectId: "a", onChange }));
    const publishProgress = (mark: string) => {
      const lists = new Map([["progress", create(ListStatusSchema, { id: "progress", mark })]]);
      act(() => feed.listeners.get("a")?.({ ...emptyCache(), pending: [], status: "live", lists }));
    };
    publishProgress("1");
    await wait(0);
    publishProgress("2");
    await wait(PROGRESS_REFRESH_INTERVAL_MS - 1);
    expect(onChange).toHaveBeenCalledTimes(1);
    await wait(1);
    expect(onChange).toHaveBeenCalledTimes(2);
  });

  it("reads one time after another, and again when the list changed during a read", async () => {
    let finish = () => {};
    const onChange = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
    renderHook(() => useListChanges({ list: "projects", onChange }));
    publish("", "1");
    await wait(0);
    publish("", "2");
    await wait(3 * LIST_REFRESH_INTERVAL_MS);
    expect(onChange).toHaveBeenCalledTimes(1);
    finish();
    await wait(0);
    expect(onChange).toHaveBeenCalledTimes(2);
    finish();
    await wait(3 * LIST_REFRESH_INTERVAL_MS);
    expect(onChange).toHaveBeenCalledTimes(2);
  });

  it("reads again after a failure, less and less often, until it succeeds", async () => {
    const onChange = vi.fn().mockRejectedValue(new Error("away"));
    renderHook(() => useListChanges({ list: "projects", onChange }));
    publish("", "1");
    await wait(0);
    expect(onChange).toHaveBeenCalledTimes(1);
    let pause = LIST_REFRESH_INTERVAL_MS;
    for (let reads = 1; reads < 9; reads++) {
      pause = Math.min(2 * pause, LIST_RETRY_MAX_MS);
      await wait(pause - 1);
      expect(onChange).toHaveBeenCalledTimes(reads);
      await wait(1);
      expect(onChange).toHaveBeenCalledTimes(reads + 1);
    }
    expect(pause).toBe(LIST_RETRY_MAX_MS);

    onChange.mockResolvedValue(undefined);
    await wait(LIST_RETRY_MAX_MS);
    expect(onChange).toHaveBeenCalledTimes(10);
    await wait(2 * LIST_RETRY_MAX_MS);
    expect(onChange).toHaveBeenCalledTimes(10);
    // It is as quick as before.
    publish("", "2");
    await wait(0);
    expect(onChange).toHaveBeenCalledTimes(11);
  });

  it("says since when the list is unchanged, and only while it is", async () => {
    const onChange = vi.fn();
    renderHook(() => useListChanges({ list: "projects", onChange }));
    const liveSince = Date.now();
    publish("", "1");
    await wait(0);
    expect(onChange).toHaveBeenLastCalledWith(liveSince);
    publish("", "2");
    await wait(LIST_REFRESH_INTERVAL_MS);
    expect(onChange).toHaveBeenLastCalledWith(undefined);

    // Away and back, it may have changed while nobody told this page.
    publish("", "2", "unavailable");
    await wait(60_000);
    const liveAgain = Date.now();
    publish("", "3");
    await wait(0);
    expect(onChange).toHaveBeenLastCalledWith(liveAgain);
  });

  it("waits a random time, so that not every page reads at once", async () => {
    vi.mocked(Math.random).mockReturnValue(0.5);
    const onChange = vi.fn();
    renderHook(() => useListChanges({ list: "projects", onChange }));
    publish("", "1");
    await wait(LIST_REFRESH_SPREAD_MS / 2 - 1);
    expect(onChange).not.toHaveBeenCalled();
    await wait(1);
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("reads once when a hidden page is shown again", async () => {
    const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    const onChange = vi.fn();
    renderHook(() => useListChanges({ list: "projects", onChange }));
    publish("", "1");
    publish("", "2");
    await wait(LIST_REFRESH_INTERVAL_MS);
    expect(onChange).not.toHaveBeenCalled();
    visibility.mockReturnValue("visible");
    act(() => void document.dispatchEvent(new Event("visibilitychange")));
    await wait(LIST_REFRESH_INTERVAL_MS);
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("does not forget a change that it had no time to read", async () => {
    const onChange = vi.fn();
    const { rerender } = renderHook(
      ({ projectId }) => useListChanges({ list: "files", projectId, onChange }),
      { initialProps: { projectId: "a" } },
    );
    publish("a", "1");
    rerender({ projectId: "b" });
    await wait(LIST_REFRESH_INTERVAL_MS);
    expect(onChange).not.toHaveBeenCalled();
    rerender({ projectId: "a" });
    publish("a", "1");
    await wait(0);
    expect(onChange).toHaveBeenCalledTimes(1);
  });
});
