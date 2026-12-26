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
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

const { pickerOptionsMock } = vi.hoisted(() => ({ pickerOptionsMock: vi.fn() }));

vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({
    client: { projectBranch: { pickerOptions: pickerOptionsMock } },
    loading: false,
  }),
}));

import {
  projectProviderBranchesQueryKey,
  useIsProjectBranchMissing,
} from "./project-files-branch-filter";

function renderMissing(branch: string | null, { enabled = true, cached = [] as string[] } = {}) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const queryKey = projectProviderBranchesQueryKey("acme", "proj_1");
  if (cached.length > 0) {
    queryClient.setQueryData(
      queryKey,
      cached.map((name) => ({ name, title: null })),
    );
  }
  const hook = renderHook(
    () =>
      useIsProjectBranchMissing({
        organizationSlug: "acme",
        projectId: "proj_1",
        branch,
        enabled,
      }),
    {
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
      ),
    },
  );
  return { ...hook, isLoaded: () => queryClient.getQueryState(queryKey)?.dataUpdateCount };
}

describe("useIsProjectBranchMissing", () => {
  beforeEach(() => {
    pickerOptionsMock.mockReset();
    pickerOptionsMock.mockResolvedValue({
      branches: [
        { name: "main", title: null },
        { name: "release", title: null },
      ],
    });
  });

  it("is true once the list has loaded without the branch", async () => {
    const { result } = renderMissing("gone");
    expect(result.current).toBe(false);
    await waitFor(() => expect(result.current).toBe(true));
  });

  it("is false for a branch in the list", async () => {
    const { result, isLoaded } = renderMissing("release");
    await waitFor(() => expect(isLoaded()).toBe(1));
    expect(result.current).toBe(false);
  });

  it("waits for a refresh before calling a branch missing from a cached list", async () => {
    const seen: boolean[] = [];
    const { result, isLoaded } = renderMissing("release", { cached: ["main"] });
    seen.push(result.current);
    await waitFor(() => expect(isLoaded()).toBe(2));
    seen.push(result.current);
    expect(seen).toEqual([false, false]);
  });

  it("stays false when the list cannot be loaded", async () => {
    pickerOptionsMock.mockRejectedValue(new Error("offline"));
    const { result } = renderMissing("gone");
    await waitFor(() => expect(pickerOptionsMock).toHaveBeenCalled());
    expect(result.current).toBe(false);
  });

  it("does not ask for the default branch or for another TMS's project", () => {
    expect(renderMissing("main").result.current).toBe(false);
    expect(renderMissing("gone", { enabled: false }).result.current).toBe(false);
    expect(pickerOptionsMock).not.toHaveBeenCalled();
  });
});
