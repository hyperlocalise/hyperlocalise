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

import { AI_MARKS_CHUNK_SIZE, useAiMarks, type AiMarkRow } from "./use-ai-marks";

const row = (segmentId: string, facts: Partial<AiMarkRow> = {}): AiMarkRow => ({
  segmentId,
  sourcePath: "a.json",
  origin: "machine",
  version: 1,
  approved: false,
  ...facts,
});

function renderMarks(howTranslatedList: ReturnType<typeof vi.fn>, initialRows: AiMarkRow[]) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return renderHook(
    ({ rows }) =>
      useAiMarks({
        client: { cat: { howTranslatedList } } as unknown as GoSvcClient,
        organizationSlug: "acme",
        projectId: "p",
        targetLocale: "fr",
        rows,
        enabled: true,
      }),
    {
      initialProps: { rows: initialRows },
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
      ),
    },
  );
}

const asked = (call: unknown[]) =>
  (call[2] as { segments: { externalStringId: string }[] }).segments.map(
    ({ externalStringId }) => externalStringId,
  );

describe("useAiMarks", () => {
  it("marks AI's texts, and asks what to check in the unapproved ones only", async () => {
    const list = vi.fn().mockResolvedValue({
      strings: [{ externalStringId: "missed", origin: "machine", checks: ["glossary_term"] }],
    });
    const { result } = renderMarks(list, [
      row("missed"),
      row("fine"),
      row("approved", { approved: true }),
      row("edited", { origin: "machine_post_edited" }),
      row("person", { origin: "human" }),
      row("memory", { origin: "memory" }),
    ]);

    expect(result.current.get("missed")).toBe("plain");
    await waitFor(() => expect(result.current.get("missed")).toBe("check"));
    expect(Object.fromEntries(result.current)).toEqual({
      missed: "check",
      fine: "plain",
      approved: "plain",
      edited: "edited",
    });
    expect(list).toHaveBeenCalledTimes(1);
    expect(asked(list.mock.calls[0]!)).toEqual(["missed", "fine"]);
  });

  it("asks again only for a string whose translation was written again", async () => {
    const list = vi
      .fn()
      .mockResolvedValueOnce({
        strings: [{ externalStringId: "a", origin: "machine", checks: ["text_only"] }],
      })
      .mockResolvedValue({ strings: [] });
    const { result, rerender } = renderMarks(list, [row("a"), row("b")]);
    await waitFor(() => expect(result.current.get("a")).toBe("check"));

    rerender({ rows: [row("a", { version: 2 }), row("b")] });
    await waitFor(() => expect(list).toHaveBeenCalledTimes(2));
    expect(asked(list.mock.calls[1]!)).toEqual(["a"]);
    await waitFor(() => expect(result.current.get("a")).toBe("plain"));
  });

  it("asks for 50 strings at a time, and keeps the mark when that fails", async () => {
    const list = vi.fn().mockRejectedValue(new Error("offline"));
    const { result } = renderMarks(
      list,
      Array.from({ length: AI_MARKS_CHUNK_SIZE + 1 }, (_, index) => row(`s${index}`)),
    );
    await waitFor(() => expect(list).toHaveBeenCalledTimes(2));
    expect(result.current.get("s0")).toBe("plain");
  });
});
