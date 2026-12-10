/*
 * Copyright (c) 2026 Hyperlocalise Pty Ltd
 *
 * Use of this software is governed by the Business Source License 1.1
 * included in this application's LICENSE file.
 *
 * Change Date: Four years after publication of the applicable version.
 *
 * On the Change Date, in accordance with the Business Source License 1.1,
 * use of this software will be governed by the GNU General Public License
 * Version 2.0 or later.
 */
// @vitest-environment happy-dom
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vite-plus/test";

import type { GoSvcClient } from "@/lib/go-svc/go-svc-client";
import type { CatGroupVariant } from "@/lib/go-svc/go-svc-cat-groups.types";

import { ContentEditorTestProviders } from "../shared/content-editor-test-utils";
import { ContentEditorGroupingProvider } from "./content-editor-grouping-context";
import {
  useContentEditorGroupCopies,
  useContentEditorGroupVariants,
} from "./use-content-editor-group-variants";

const variants: CatGroupVariant[] = [
  {
    text: "Commencer",
    isApproved: false,
    occurrences: [{ id: "k2", key: "b", sourcePath: "a.json", isLocked: false, context: "Footer" }],
  },
  {
    text: "",
    isApproved: false,
    occurrences: [{ id: "k1", key: "a", sourcePath: "a.json", isLocked: false, context: "Header" }],
  },
];

function wrapperFor(groupVariants: ReturnType<typeof vi.fn>, view: "grouped" | "individual") {
  const client = { cat: { groupVariants } } as unknown as GoSvcClient;
  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <ContentEditorTestProviders>
        <ContentEditorGroupingProvider
          value={{
            view,
            preference: null,
            changeView: vi.fn(),
            client,
            organizationSlug: "acme",
            projectId: "p1",
            sourcePath: "a.json",
            canEdit: true,
            saveVariant: vi.fn(),
          }}
        >
          {children}
        </ContentEditorGroupingProvider>
      </ContentEditorTestProviders>
    );
  };
}

describe("useContentEditorGroupCopies", () => {
  it("reads every copy of a merged row, ordered by file then key", async () => {
    const groupVariants = vi.fn().mockResolvedValue({ variants });
    const { result } = renderHook(
      () => useContentEditorGroupCopies({ segmentId: "k1", occurrenceCount: 2, locale: "fr" }),
      { wrapper: wrapperFor(groupVariants, "grouped") },
    );

    await waitFor(() => expect(result.current.copies).toBeDefined());
    expect(result.current.copies!.map((copy) => [copy.key, copy.context])).toEqual([
      ["a", "Header"],
      ["b", "Footer"],
    ]);
    expect(groupVariants).toHaveBeenCalledWith(
      "acme",
      "p1",
      "k1",
      { targetLocale: "fr", sourcePath: "a.json", groupSourcePath: "a.json" },
      expect.anything(),
    );
  });

  it.each([
    ["a row that is not merged", { segmentId: "k1", occurrenceCount: 1, locale: "fr" }],
    ["a row without a locale", { segmentId: "k1", occurrenceCount: 2 }],
    ["a row without an id", { occurrenceCount: 2, locale: "fr" }],
  ])("does not fetch for %s", (_, input) => {
    const groupVariants = vi.fn().mockResolvedValue({ variants });
    const { result } = renderHook(() => useContentEditorGroupCopies(input), {
      wrapper: wrapperFor(groupVariants, "grouped"),
    });
    expect(result.current.enabled).toBe(false);
    expect(result.current.isLoading).toBe(false);
    expect(groupVariants).not.toHaveBeenCalled();
  });

  it("does not fetch in the individual view", () => {
    const groupVariants = vi.fn().mockResolvedValue({ variants });
    renderHook(
      () => useContentEditorGroupCopies({ segmentId: "k1", occurrenceCount: 2, locale: "fr" }),
      { wrapper: wrapperFor(groupVariants, "individual") },
    );
    expect(groupVariants).not.toHaveBeenCalled();
  });

  it("reports a failed request", async () => {
    const groupVariants = vi.fn().mockRejectedValue(new Error("unavailable"));
    const { result } = renderHook(
      () => useContentEditorGroupCopies({ segmentId: "k1", occurrenceCount: 2, locale: "fr" }),
      { wrapper: wrapperFor(groupVariants, "grouped") },
    );
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.copies).toBeUndefined();
  });

  it("shares one request with the variants of a divergent row", async () => {
    const groupVariants = vi.fn().mockResolvedValue({ variants });
    const { result } = renderHook(
      () => ({
        variants: useContentEditorGroupVariants({
          segment: { id: "k1", occurrenceCount: 2, divergentLocales: ["fr"] },
          locale: "fr",
        }),
        copies: useContentEditorGroupCopies({ segmentId: "k1", occurrenceCount: 2, locale: "fr" }),
      }),
      { wrapper: wrapperFor(groupVariants, "grouped") },
    );
    await waitFor(() => expect(result.current.copies.copies).toHaveLength(2));
    expect(result.current.variants.data).toEqual(variants);
    expect(groupVariants).toHaveBeenCalledTimes(1);
  });
});
