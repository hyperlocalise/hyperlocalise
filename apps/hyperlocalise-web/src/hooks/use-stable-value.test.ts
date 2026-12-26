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
import { describe, expect, it } from "vite-plus/test";

import { useStableValue } from "./use-stable-value";

describe("useStableValue", () => {
  it("keeps the first reference while the content is equal", () => {
    const first = [{ pattern: "{\\w+}" }];
    const { result, rerender } = renderHook(({ value }) => useStableValue(value), {
      initialProps: { value: first },
    });
    rerender({ value: [{ pattern: "{\\w+}" }] });
    expect(result.current).toBe(first);
  });

  it("returns the new value when the content changes", () => {
    const { result, rerender } = renderHook(({ value }) => useStableValue(value), {
      initialProps: { value: ["a"] as string[] | undefined },
    });
    const next = ["b"];
    rerender({ value: next });
    expect(result.current).toBe(next);
    rerender({ value: undefined });
    expect(result.current).toBeUndefined();
  });
});
