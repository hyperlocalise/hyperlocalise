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
import { renderHook } from "@testing-library/react";
import { describe, expect, it } from "vite-plus/test";

import { hasSameMembers, useStableSet } from "./use-stable-set";

describe("hasSameMembers", () => {
  it("compares members, not order or identity", () => {
    expect(hasSameMembers(new Set(["a", "b"]), new Set(["b", "a"]))).toBe(true);
    expect(hasSameMembers(new Set(["a"]), new Set(["a", "b"]))).toBe(false);
    expect(hasSameMembers(new Set(["a", "c"]), new Set(["a", "b"]))).toBe(false);
    expect(hasSameMembers(new Set(), new Set())).toBe(true);
  });
});

describe("useStableSet", () => {
  it("keeps the earlier set while the members are the same", () => {
    const first = new Set(["a", "b"]);
    const { result, rerender } = renderHook(({ set }) => useStableSet(set), {
      initialProps: { set: first as ReadonlySet<string> },
    });

    rerender({ set: new Set(["b", "a"]) });

    expect(result.current).toBe(first);
  });

  it("takes the new set once the members change", () => {
    const { result, rerender } = renderHook(({ set }) => useStableSet(set), {
      initialProps: { set: new Set(["a"]) as ReadonlySet<string> },
    });
    const next = new Set(["a", "b"]);

    rerender({ set: next });

    expect(result.current).toBe(next);
  });
});
