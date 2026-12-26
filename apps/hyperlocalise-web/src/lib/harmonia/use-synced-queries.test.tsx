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

import { create } from "@bufbuild/protobuf";
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";

import { QueryReplySchema, QuerySchema } from "./gen/harmonia/v1/entities_pb";
import type { ScopeStatus } from "./harmonia-client";
import { pendingEdit, type EditIntent, type Pending } from "./replica";
import { useSyncedQuery, useSyncedQueryList } from "./use-synced-queries";

const feed = vi.hoisted(() => ({ isOn: true, listeners: new Set<(view: unknown) => void>() }));
vi.mock("./harmonia-provider", () => {
  const reads = {
    subscribeToQueries: (_projectId: string, listener: (view: unknown) => void) => {
      feed.listeners.add(listener);
      return () => feed.listeners.delete(listener);
    },
  };
  return { useHarmoniaReads: () => (feed.isOn ? reads : null) };
});

const query = (id: string, status = "open") =>
  create(QuerySchema, { id, identifier: `WEB-${id}`, status });
const reply = (id: string, queryId: string) => create(QueryReplySchema, { id, queryId, path: id });
const unsent = (intent: EditIntent) => pendingEdit({} as Pending["scope"], intent);

function publish(
  queries: ReturnType<typeof query>[],
  replies: ReturnType<typeof reply>[] = [],
  { status = "live" as ScopeStatus, pending = [] as Pending[], oldQueryDeletes = 0 } = {},
) {
  const byId = <Row extends { id: string }>(rows: Row[]) =>
    new Map(rows.map((row) => [row.id, row]));
  const view = {
    status,
    pending,
    oldQueryDeletes,
    queries: byId(queries),
    queryReplies: byId(replies),
  };
  act(() => {
    for (const listener of feed.listeners) listener(view);
  });
}

beforeEach(() => {
  vi.useFakeTimers({ now: 10_000 });
  feed.isOn = true;
  feed.listeners.clear();
});
afterEach(() => void vi.useRealTimers());

function followOne(queryId = "a") {
  const onChange = vi.fn();
  const hook = renderHook(() => useSyncedQuery({ projectId: "project", queryId, onChange }));
  return { ...hook, onChange };
}

it("follows nothing without the workspace's flag", () => {
  feed.isOn = false;
  const { result } = followOne();
  expect(feed.listeners.size).toBe(0);
  expect(result.current.isLive).toBe(false);
});

it("leaves the page's own answer alone until the query changes, and reads it again when it goes live", () => {
  const { result, onChange } = followOne();
  publish([query("a")], [], { status: "connecting" });
  expect(onChange).not.toHaveBeenCalled();
  publish([query("a", "resolved")]);
  expect(result.current.isLive).toBe(true);
  expect(onChange.mock.calls).toEqual([["query"], ["replies"]]);

  const [a, first] = [query("a"), reply("1", "a")];
  publish([a], [first]);
  onChange.mockClear();
  // Another query changes.
  publish([a, query("b")], [first, reply("2", "b")]);
  expect(onChange).not.toHaveBeenCalled();
});

it("shows a change at once, and REST again once that has answered", () => {
  const { result, onChange } = followOne();
  const a = query("a");
  publish([a]);
  expect(result.current.repliesAfter(0)).toBeUndefined();
  onChange.mockClear();
  vi.setSystemTime(20_000);
  publish([a], [reply("1", "a")]);
  expect(onChange.mock.calls).toEqual([["replies"]]);
  expect(result.current.repliesAfter(15_000)?.map(({ id }) => id)).toEqual(["1"]);
  expect(result.current.repliesAfter(20_001)).toBeUndefined();
  expect(result.current.queryAfter(15_000)).toBeUndefined();
});

it("does not take the rows of an earlier visit, or lost access, for a change", () => {
  const list = renderHook(() => useSyncedQueryList({ projectId: "project", onChange: vi.fn() }));
  const { result, onChange } = followOne();
  publish([], [], { status: "connecting" });
  publish([query("a")], [reply("old", "a")], { status: "connecting" });
  expect(result.current.queryAfter(0)).toBeUndefined();
  expect(result.current.repliesAfter(0)).toBeUndefined();
  expect(list.result.current("a", 0)).toBeUndefined();
  expect(onChange).not.toHaveBeenCalled();
  publish([query("a")], [reply("1", "a")]);
  publish([], [], { status: "unavailable" });
  expect(result.current.repliesAfter(0)).toBeUndefined();
});

it("finds a query that the page has open by its identifier", () => {
  const { result } = followOne("WEB-a");
  publish([query("a")]);
  vi.setSystemTime(20_000);
  publish([query("a", "resolved")], [reply("1", "a")]);
  expect(result.current.queryAfter(15_000)?.status).toBe("resolved");
  expect(result.current.repliesAfter(15_000)).toHaveLength(1);
});

it("keeps an unsent edit on top of any REST answer, and asks REST once it is sent", () => {
  const { result, onChange } = followOne();
  publish([query("a")]);
  onChange.mockClear();
  const edit = unsent({ case: "setQueryStatus", value: { queryId: "a", status: "resolved" } });
  publish([query("a", "resolved")], [], { status: "unavailable", pending: [edit] });
  vi.setSystemTime(90_000);
  expect(result.current.isLive).toBe(false);
  expect(result.current.queryAfter(80_000)?.status).toBe("resolved");
  expect(onChange).not.toHaveBeenCalled();
  publish([query("a", "resolved")]);
  expect(onChange).toHaveBeenCalledWith("query");
});

it("patches a list's changed rows, and reads the list once for a burst of changes", () => {
  const onChange = vi.fn();
  const { result } = renderHook(() => useSyncedQueryList({ projectId: "project", onChange }));
  const b = query("b");
  publish([query("a"), b]);
  act(() => void vi.advanceTimersByTime(0));
  expect(onChange).toHaveBeenCalledTimes(1);
  expect(result.current("a", 0)).toBeUndefined();

  publish([query("a", "in_progress"), b]);
  publish([query("a", "resolved"), b]);
  expect(result.current("a", 0)?.status).toBe("resolved");
  expect(result.current("a", Date.now() + 1)).toBeUndefined();
  expect(result.current("b", 0)).toBeUndefined();
  act(() => void vi.advanceTimersByTime(5000));
  expect(onChange).toHaveBeenCalledTimes(2);
  // Deleted.
  publish([b]);
  act(() => void vi.advanceTimersByTime(5000));
  expect(onChange).toHaveBeenCalledTimes(3);
});

it("follows a query that was closed long ago, which syncs only once it changes", () => {
  const list = vi.fn();
  renderHook(() => useSyncedQueryList({ projectId: "project", onChange: list }));
  const { result, onChange } = followOne("old");
  publish([]);
  act(() => void vi.advanceTimersByTime(5000));
  onChange.mockClear();
  list.mockClear();
  // An unsent reply is all there is of it, so it must not replace the others.
  const value = { queryId: "old", replyId: "mine", body: "Hi" };
  publish([], [reply("mine", "old")], { pending: [unsent({ case: "addQueryReply", value })] });
  expect(result.current.repliesAfter(0)).toHaveLength(1);
  expect(result.current.hasAllReplies).toBe(false);
  act(() => void vi.advanceTimersByTime(5000));
  onChange.mockClear();
  list.mockClear();
  // A reply that the rows never had is deleted.
  publish([], [], { oldQueryDeletes: 1 });
  expect(onChange.mock.calls).toEqual([["query"], ["replies"]]);
  act(() => void vi.advanceTimersByTime(5000));
  expect(list).toHaveBeenCalledTimes(1);
  // Someone answers, and the whole discussion arrives.
  publish([query("old", "resolved")], [reply("1", "old"), reply("2", "old")], {
    oldQueryDeletes: 1,
  });
  expect(result.current.hasAllReplies).toBe(true);
  expect(result.current.repliesAfter(0)).toHaveLength(2);
});

it("keeps an unsent field or column value on top of REST, like a status", () => {
  const edits: EditIntent[] = [
    { case: "updateQuery", value: { queryId: "a", title: "New" } },
    { case: "setQueryValue", value: { queryId: "a", columnKey: "priority", value: '"P1"' } },
  ];
  for (const edit of edits) {
    const { result, unmount } = followOne();
    const list = renderHook(() => useSyncedQueryList({ projectId: "project", onChange: vi.fn() }));
    publish([query("a")]);
    publish([query("a")], [], { pending: [unsent(edit)] });
    expect(result.current.queryAfter(Date.now() + 1)).toBeDefined();
    expect(result.current.repliesAfter(Date.now() + 1)).toBeUndefined();
    expect(list.result.current("a", Date.now() + 1)).toBeDefined();
    list.unmount();
    unmount();
  }
});
