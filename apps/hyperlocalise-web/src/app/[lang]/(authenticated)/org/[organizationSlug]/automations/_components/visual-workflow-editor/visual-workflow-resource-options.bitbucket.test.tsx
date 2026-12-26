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
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import type { ReactNode } from "react";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { useVisualWorkflowResourceOptions } from "./visual-workflow-resource-options";

const mocks = vi.hoisted(() => ({ loading: false, listBitbucketRepositories: vi.fn() }));

vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({
    client: {
      project: { list: async () => ({ projects: [] }) },
      member: { list: async () => ({ members: [] }) },
      team: { list: async () => ({ teams: [] }) },
      devTools: { listBitbucketRepositories: mocks.listBitbucketRepositories },
    },
    loading: mocks.loading,
  }),
}));

// The other pickers are not under test.
const server = setupServer(
  http.all("*", () => HttpResponse.json({ error: "not_found" }, { status: 404 })),
);

function renderOptions() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return renderHook(() => useVisualWorkflowResourceOptions("acme"), { wrapper });
}

describe("useVisualWorkflowResourceOptions Bitbucket repositories", () => {
  beforeAll(() => server.listen());
  afterAll(() => server.close());
  beforeEach(() => {
    mocks.loading = false;
    mocks.listBitbucketRepositories.mockReset();
  });

  it("lists the shared connection's repositories", async () => {
    const repositories = [{ uuid: "{a}", fullName: "acme/web", mainBranch: "main" }];
    mocks.listBitbucketRepositories.mockResolvedValue({ connected: true, repositories });
    const { result } = renderOptions();

    await waitFor(() => expect(result.current.bitbucketRepositories).toEqual(repositories));
    expect(mocks.listBitbucketRepositories).toHaveBeenCalledWith("acme");
    expect(result.current.bitbucketConnected).toBe(true);
  });

  it("says Bitbucket is not connected only when go-svc answers so", async () => {
    mocks.listBitbucketRepositories.mockResolvedValue({ connected: false, repositories: [] });
    const { result } = renderOptions();
    expect(result.current.bitbucketConnected).toBe(true);
    await waitFor(() => expect(result.current.bitbucketConnected).toBe(false));
  });

  it("does not claim Bitbucket is disconnected when the list fails", async () => {
    mocks.listBitbucketRepositories.mockRejectedValue(new Error("down"));
    const { result } = renderOptions();
    await waitFor(() => expect(mocks.listBitbucketRepositories).toHaveBeenCalled());
    expect(result.current.bitbucketConnected).toBe(true);
    expect(result.current.bitbucketRepositories).toEqual([]);
  });

  it("waits for the access token", () => {
    mocks.loading = true;
    renderOptions();
    expect(mocks.listBitbucketRepositories).not.toHaveBeenCalled();
  });
});
