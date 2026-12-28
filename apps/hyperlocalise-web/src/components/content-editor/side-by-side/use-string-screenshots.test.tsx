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

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vite-plus/test";

import type { CatStringScreenshotsResponse } from "@/lib/go-svc/go-svc-cat-api";

import { refreshStringScreenshots, useStringScreenshots } from "./use-string-screenshots";

const segment = (id: string) => ({ id, sourceText: `Text ${id}`, contentKind: undefined });

/** Every string is on one picture, whose link differs in every answer, as a signed link does. */
function sharedPicture() {
  let answers = 0;
  return vi.fn(async (ids: string[]): Promise<CatStringScreenshotsResponse> => {
    answers += 1;
    return {
      screenshots: [{ id: "shot", name: "Cart", imageUrl: `https://files.test/?sig=${answers}` }],
      strings: ids.map((externalStringId) => ({
        externalStringId,
        screenshotId: "shot",
        marker: null,
        count: 1,
      })),
    };
  });
}

function setup(load: ReturnType<typeof sharedPicture>, count: number, enabled = true) {
  const queryClient = new QueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  const source = { scope: ["org", "project", null, "en.json"], load };
  const view = renderHook(
    ({ size, branch }: { size: number; branch: string | null }) =>
      useStringScreenshots({
        source: { ...source, scope: ["org", "project", branch, "en.json"] },
        segments: Array.from({ length: size }, (_, index) => segment(`s${index}`)),
        enabled,
      }),
    { wrapper, initialProps: { size: count, branch: null as string | null } },
  );
  return { ...view, queryClient };
}

describe("useStringScreenshots", () => {
  it("asks for 50 strings at a time and keeps one link for a picture they share", async () => {
    const load = sharedPicture();
    const { result } = setup(load, 60);

    await waitFor(() => expect(result.current.size).toBe(60));
    expect(load.mock.calls.map(([ids]) => ids.length)).toEqual([50, 10]);
    expect(new Set([...result.current.values()].map(({ imageUrl }) => imageUrl)).size).toBe(1);
  });

  it("asks for nothing while the column is off", () => {
    const load = sharedPicture();
    const { result } = setup(load, 3, false);

    expect(result.current.size).toBe(0);
    expect(load).not.toHaveBeenCalled();
  });

  it("keeps the pictures on screen while more strings load, and drops them with the branch", async () => {
    const load = sharedPicture();
    const { result, rerender } = setup(load, 3);
    await waitFor(() => expect(result.current.size).toBe(3));

    rerender({ size: 5, branch: null });
    expect(result.current.size).toBe(3);
    await waitFor(() => expect(result.current.size).toBe(5));

    rerender({ size: 5, branch: "release" });
    expect(result.current.size).toBe(0);
    await waitFor(() => expect(result.current.size).toBe(5));
  });

  it("shows a screenshot added since, and forgets one that was removed", async () => {
    const load = sharedPicture();
    const answer = { id: "new", name: null, imageUrl: "https://files.test/new" };
    const { result, queryClient } = setup(load, 2);
    await waitFor(() => expect(result.current.size).toBe(2));

    load.mockResolvedValueOnce({
      screenshots: [answer],
      strings: [{ externalStringId: "s1", screenshotId: "new", marker: null, count: 1 }],
    });
    await act(() => refreshStringScreenshots(queryClient));

    await waitFor(() => expect([...result.current.keys()]).toEqual(["s1"]));
    expect(result.current.get("s1")).toMatchObject({ id: "new", imageUrl: answer.imageUrl });
  });

  it("leaves the column blank when the request fails", async () => {
    const load = sharedPicture();
    load.mockRejectedValue(new Error("No access"));
    const { result } = setup(load, 2);

    await waitFor(() => expect(load).toHaveBeenCalled());
    expect(result.current.size).toBe(0);
    expect(load).toHaveBeenCalledOnce();
  });
});
