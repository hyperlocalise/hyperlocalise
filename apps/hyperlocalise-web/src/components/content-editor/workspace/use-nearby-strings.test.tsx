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
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vite-plus/test";

import type { CatNearbyStringsResponse } from "@/lib/go-svc/go-svc-cat-api";

import { nearbyStringUrl, useNearbyStrings } from "./use-nearby-strings";

const segment = (id: string) => ({ id, sourceText: "Text", contentKind: "text" as const });

/** Every string has one string after it. */
function oneAfter() {
  return vi.fn(async (ids: string[]): Promise<CatNearbyStringsResponse> => ({
    nearby: ids.map((id) => ({
      externalStringId: `${id}-next`,
      key: `${id}.next`,
      sourceText: "Next",
      targetText: "Suivant",
      targetStatus: "approved",
    })),
    strings: ids.map((id) => ({ externalStringId: id, before: [], after: [`${id}-next`] })),
  }));
}

type ListProps = { size: number; locale: string; on: boolean; from?: number };

function setup(load: ReturnType<typeof oneAfter>, count: number, enabled = true) {
  const queryClient = new QueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  const initialProps: ListProps = { size: count, locale: "fr", on: enabled };
  return renderHook(
    ({ size, locale, on, from = 0 }: ListProps) =>
      useNearbyStrings({
        source: { scope: ["org", "project", null, "en.json", locale], load },
        filters: "untranslated",
        segments: Array.from({ length: size }, (_, index) => segment(`s${from + index}`)),
        enabled: on,
      }),
    { wrapper, initialProps },
  );
}

describe("useNearbyStrings", () => {
  it("asks for 50 strings at a time", async () => {
    const load = oneAfter();
    const { result } = setup(load, 60);

    await waitFor(() => expect(result.current?.around.size).toBe(60));
    expect(load.mock.calls.map(([ids]) => ids.length)).toEqual([50, 10]);
    expect(result.current?.strings.get("s0-next")).toEqual({
      id: "s0-next",
      key: "s0.next",
      sourceText: "Next",
      targetText: "Suivant",
      status: "reviewed",
      isHidden: false,
    });
  });

  it("asks for nothing while the option or every filter is off", async () => {
    const load = oneAfter();
    const { result, rerender } = setup(load, 3, false);
    expect(result.current).toBeUndefined();
    expect(load).not.toHaveBeenCalled();

    rerender({ size: 3, locale: "fr", on: true });
    await waitFor(() => expect(result.current?.around.size).toBe(3));
    rerender({ size: 3, locale: "fr", on: false });
    expect(result.current).toBeUndefined();
  });

  it("keeps the strings on screen while more rows load, and drops them with the language", async () => {
    const load = oneAfter();
    const { result, rerender } = setup(load, 3);
    await waitFor(() => expect(result.current?.around.size).toBe(3));

    rerender({ size: 5, locale: "fr", on: true });
    expect(result.current?.around.size).toBe(3);
    await waitFor(() => expect(result.current?.around.size).toBe(5));

    rerender({ size: 5, locale: "de", on: true });
    expect(result.current).toBeUndefined();
  });

  it("asks only for new rows when a saved row leaves the list", async () => {
    const load = oneAfter();
    const { result, rerender } = setup(load, 60);
    await waitFor(() => expect(result.current?.around.size).toBe(60));

    rerender({ size: 60, from: 1, locale: "fr", on: true });
    await waitFor(() => expect(result.current?.around.size).toBe(61));
    expect(load.mock.calls.map(([ids]) => ids.length)).toEqual([50, 10, 1]);
  });

  it("shows the list without them when the request fails", async () => {
    const load = oneAfter();
    load.mockRejectedValue(new Error("No access"));
    const { result } = setup(load, 2);

    await waitFor(() => expect(load).toHaveBeenCalledOnce());
    expect(result.current).toBeUndefined();
  });
});

it("links to a string without the filters that leave it out", () => {
  const url = new URL(
    nearbyStringUrl(
      "https://app.test/files?sourcePath=en.json&locale=fr&branch=next&queueFilter=untranslated&queueSort=source_asc&search=cart&queueAdvanced=%7B%7D&segment=old",
      { id: "id", key: "cart.title" },
    ),
  );
  expect(Object.fromEntries(url.searchParams)).toEqual({
    sourcePath: "en.json",
    locale: "fr",
    branch: "next",
    segment: "cart.title",
  });
});
