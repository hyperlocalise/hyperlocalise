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
import { expect, it } from "vite-plus/test";

import { useFileProgress } from "./use-file-progress";

it("follows a file from its first byte to the end", async () => {
  const { result } = renderHook(() => useFileProgress<string>());
  const steps: unknown[] = [];
  const step = () => steps.push(result.current.progress.get("a.json"));

  await act(async () => {
    await result.current.track("a.json", async (onSent) => {
      onSent(5, 10);
      await Promise.resolve();
      onSent(10, 10);
    });
  });
  step();
  await act(async () => {
    await result.current
      .track("a.json", () => Promise.reject(new Error("offline")))
      .catch((error: Error) => steps.push(error.message));
  });
  step();
  act(() => result.current.clear());
  step();

  expect(steps).toEqual([{ state: "done" }, "offline", { state: "failed" }, undefined]);
});
