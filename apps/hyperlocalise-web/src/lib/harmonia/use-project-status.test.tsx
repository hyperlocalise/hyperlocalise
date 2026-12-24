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

import { JobStatusSchema } from "./gen/harmonia/v1/entities_pb";
import type { ScopeStatus, ScopeView } from "./harmonia-client";
import { emptyCache } from "./replica";
import { livePollInterval, useProjectStatusChanges } from "./use-project-status";

const feed = vi.hoisted(() => ({
  isOn: true,
  listeners: new Set<(view: unknown) => void>(),
  subscribed: [] as string[],
}));
vi.mock("./harmonia-provider", () => {
  const reads = {
    subscribeToStatus: (projectId: string, listener: (view: unknown) => void) => {
      feed.subscribed.push(projectId);
      feed.listeners.add(listener);
      return () => feed.listeners.delete(listener);
    },
  };
  return { useHarmoniaReads: () => (feed.isOn ? reads : null) };
});

const job = (id: string, status = "running") => create(JobStatusSchema, { id, status });

function publish(rows: Partial<ScopeView>, status: ScopeStatus = "live") {
  const view = { ...emptyCache(), pending: [], status, ...rows };
  act(() => {
    for (const listener of feed.listeners) listener(view);
  });
}
const jobs = (...rows: ReturnType<typeof job>[]) => ({
  jobs: new Map(rows.map((row) => [row.id, row])),
});
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

function follow(ids?: string[], enabled = true) {
  const onChange = vi.fn();
  const onLive = vi.fn();
  const hook = renderHook(
    (props: { enabled: boolean }) =>
      useProjectStatusChanges({
        projectId: "project",
        kind: "jobs",
        ids,
        enabled: props.enabled,
        onChange,
        onLive,
      }),
    { initialProps: { enabled } },
  );
  return { ...hook, onChange, onLive };
}

beforeEach(() => {
  vi.useFakeTimers();
  feed.isOn = true;
  feed.listeners.clear();
  feed.subscribed = [];
});
afterEach(() => void vi.useRealTimers());

describe("useProjectStatusChanges", () => {
  it("connects nothing without the workspace's flag, or with nothing to wait for", () => {
    feed.isOn = false;
    const off = follow(["a"]);
    expect(off.onLive).not.toHaveBeenCalled();
    feed.isOn = true;
    follow(["a"], false);
    expect(feed.subscribed).toEqual([]);
  });

  it("reads once when it goes live, then only what changed among the rows it follows", async () => {
    const { onChange, onLive } = follow(["a", "gone"]);
    publish({}, "connecting");
    expect(onLive).not.toHaveBeenCalled();
    const [a, other] = [job("a"), job("other")];
    publish(jobs(a, other));
    await wait(0);
    expect(onLive.mock.calls).toEqual([[true]]);
    // "gone" ended before this page followed it, so the feed does not name it.
    expect(onChange.mock.calls).toEqual([[["a", "gone"]]]);

    publish(jobs(a, job("other", "succeeded")));
    await wait(5000);
    expect(onChange).toHaveBeenCalledTimes(1);
    publish(jobs(job("a", "succeeded")));
    await wait(0);
    expect(onChange).toHaveBeenLastCalledWith(["a"]);
  });

  it("answers a burst of changes with one read", async () => {
    const { onChange } = follow();
    publish(jobs(job("a"), job("b")));
    await wait(0);
    publish(jobs(job("a"), job("b")));
    publish(jobs(job("a"), job("b")));
    await wait(999);
    expect(onChange).toHaveBeenCalledTimes(1);
    await wait(1);
    expect(onChange).toHaveBeenCalledTimes(2);
    await wait(5000);
    expect(onChange).toHaveBeenCalledTimes(2);
  });

  it("says when the feed is lost, and reads again when it is back", async () => {
    const { onChange, onLive, rerender } = follow(["a"]);
    const rows = jobs(job("a"));
    publish(rows);
    await wait(0);
    publish(rows, "connecting");
    expect(onLive).toHaveBeenLastCalledWith(false);
    publish(rows);
    await wait(1000);
    expect(onChange).toHaveBeenCalledTimes(2);
    rerender({ enabled: false });
    expect(onLive).toHaveBeenLastCalledWith(false);
    expect(feed.listeners.size).toBe(0);
  });
});

it("polls without the feed, and after a read that failed", () => {
  const read = (status: string) => ({ state: { status } });
  expect(livePollInterval(false, read("success"), 3000)).toBe(3000);
  expect(livePollInterval(true, read("success"), 3000)).toBe(false);
  expect(livePollInterval(true, read("error"), 3000)).toBe(3000);
});
