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
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vite-plus/test";

import { useVisualWorkflowResourceNames } from "./visual-workflow-resource-options";
import { languageGroupsQueryKey } from "./work-what-sources";
import { type LanguageGroup } from "@/packages/workflows/choosing-work/work-options";

// The access token never arrives, so the hook reads no projects or members from go-svc.
vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({ client: {}, loading: true }),
}));

describe("useVisualWorkflowResourceNames", () => {
  it("names language groups from the cache the What line and the groups dialog write", async () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    queryClient.setQueryData<LanguageGroup[]>(languageGroupsQueryKey("acme"), [
      { id: "group-1", name: "Tier 1", locales: ["fr", "de"] },
    ]);
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );

    const { result } = renderHook(() => useVisualWorkflowResourceNames("acme"), { wrapper });
    expect(result.current.languageGroupNames.get("group-1")).toBe("Tier 1");

    act(() => {
      queryClient.setQueryData<LanguageGroup[]>(languageGroupsQueryKey("acme"), [
        { id: "group-1", name: "Launch markets", locales: ["fr", "de"] },
      ]);
    });
    await waitFor(() =>
      expect(result.current.languageGroupNames.get("group-1")).toBe("Launch markets"),
    );
  });
});
