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
// @vitest-environment happy-dom

import { act, renderHook } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vite-plus/test";

import type { ScopePeer } from "./harmonia-client";
import { useItemPeople } from "./use-item-people";

const mocks = vi.hoisted(() => ({ openItem: vi.fn(), setEditing: vi.fn(), close: vi.fn() }));
vi.mock("./harmonia-provider", () => {
  const reads = { openItem: mocks.openItem };
  return { useHarmoniaReads: () => reads };
});

const peer = (userId: string, rest: Partial<ScopePeer> = {}) =>
  ({ userId, userName: userId, keyId: "q1", editing: false, ...rest }) as ScopePeer;

beforeEach(() => {
  vi.clearAllMocks();
  mocks.openItem.mockReturnValue({ setEditing: mocks.setEditing, close: mocks.close });
});

it("lists each person once, and forgets them on the next item", () => {
  const { result, rerender, unmount } = renderHook(
    (props: { id: string | undefined; editing: boolean }) =>
      useItemPeople({ kind: "query", projectId: "p", ...props }),
    {
      initialProps: { id: undefined, editing: false } as {
        id: string | undefined;
        editing: boolean;
      },
    },
  );
  expect(mocks.openItem).not.toHaveBeenCalled();

  rerender({ id: "q1", editing: false });
  const onPeers = mocks.openItem.mock.calls[0]![1] as (peers: ScopePeer[]) => void;
  act(() => onPeers([peer("mia"), peer("ana"), peer("mia", { editing: true })]));
  expect(result.current).toEqual([
    { userId: "ana", name: "ana", editing: false },
    { userId: "mia", name: "mia", editing: true },
  ]);

  rerender({ id: "q1", editing: true });
  expect(mocks.setEditing).toHaveBeenLastCalledWith(true);
  expect(mocks.openItem).toHaveBeenCalledTimes(1);

  rerender({ id: "q2", editing: false });
  expect(mocks.close).toHaveBeenCalledTimes(1);
  expect(result.current).toEqual([]);
  unmount();
  expect(mocks.close).toHaveBeenCalledTimes(2);
});
