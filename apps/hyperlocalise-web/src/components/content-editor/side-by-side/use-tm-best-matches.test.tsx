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

import type { GoSvcClient } from "@/lib/go-svc/go-svc-client";

import {
  TM_BEST_MATCHES_CHUNK_SIZE,
  tmBestMatchChunks,
  useTmBestMatches,
} from "./use-tm-best-matches";

function makeSegment(
  id: string,
  sourceText = `Text ${id}`,
  contentKind?: "image_file" | "video_url",
) {
  return { id, sourceText, contentKind };
}

function createWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return function Wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
  };
}

describe("tmBestMatchChunks", () => {
  it("splits text segments into chunks of 50", () => {
    const segments = Array.from({ length: TM_BEST_MATCHES_CHUNK_SIZE + 5 }, (_, i) =>
      makeSegment(`seg-${i}`),
    );
    const chunks = tmBestMatchChunks(segments);

    expect(chunks).toHaveLength(2);
    expect(chunks[0]).toHaveLength(TM_BEST_MATCHES_CHUNK_SIZE);
    expect(chunks[1]).toHaveLength(5);
  });

  it("skips media segments, blank sources, and already-scored segments", () => {
    const segments = [
      makeSegment("seg-1", "Hello"),
      makeSegment("seg-img", "https://example.com/a.png", "image_file"),
      makeSegment("seg-vid", "https://example.com/a.mp4", "video_url"),
      makeSegment("seg-blank", "   "),
      makeSegment("seg-scored", "Already done"),
      makeSegment("seg-2", "World"),
    ];
    const chunks = tmBestMatchChunks(segments, (id) => id === "seg-scored");

    expect(chunks).toHaveLength(1);
    expect(chunks[0]?.map((s) => s.id)).toEqual(["seg-1", "seg-2"]);
  });
});

describe("useTmBestMatches", () => {
  it("fetches best TM match scores once per segment and caches across page additions", async () => {
    const tmBestMatches = vi
      .fn()
      .mockResolvedValueOnce({
        matches: [{ externalStringId: "seg-1", matchPercent: 100 }],
      })
      .mockResolvedValueOnce({
        matches: [{ externalStringId: "seg-3", matchPercent: 88 }],
      });
    const client = { cat: { tmBestMatches } } as unknown as GoSvcClient;
    const wrapper = createWrapper();

    const page1 = [makeSegment("seg-1", "Save"), makeSegment("seg-2", "Cancel")];
    const { result, rerender } = renderHook(
      ({ segments }) =>
        useTmBestMatches({
          client,
          organizationSlug: "acme",
          projectId: "proj-1",
          sourceLocale: "en",
          targetLocale: "fr",
          segments,
          enabled: true,
        }),
      { initialProps: { segments: page1 }, wrapper },
    );

    await waitFor(() => expect(result.current.get("seg-1")).toBe(100));
    expect(result.current.has("seg-2")).toBe(false);
    expect(tmBestMatches).toHaveBeenCalledTimes(1);

    // Loading a second page only requests the new unscored segment.
    rerender({ segments: [...page1, makeSegment("seg-3", "Delete")] });

    await waitFor(() => expect(result.current.get("seg-3")).toBe(88));
    expect(result.current.get("seg-1")).toBe(100);
    expect(tmBestMatches).toHaveBeenCalledTimes(2);
    expect(tmBestMatches).toHaveBeenLastCalledWith(
      "acme",
      "proj-1",
      {
        sourceLocale: "en",
        targetLocale: "fr",
        segments: [{ externalStringId: "seg-3", sourceText: "Delete" }],
      },
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
  });

  it("does not fire requests when disabled or client is null", () => {
    const tmBestMatches = vi.fn();
    const client = { cat: { tmBestMatches } } as unknown as GoSvcClient;
    const wrapper = createWrapper();

    const { result } = renderHook(
      () =>
        useTmBestMatches({
          client,
          organizationSlug: "acme",
          projectId: "proj-1",
          sourceLocale: "en",
          targetLocale: "fr",
          segments: [makeSegment("seg-1", "Save")],
          enabled: false,
        }),
      { wrapper },
    );

    expect(result.current.size).toBe(0);
    expect(tmBestMatches).not.toHaveBeenCalled();
  });
});
