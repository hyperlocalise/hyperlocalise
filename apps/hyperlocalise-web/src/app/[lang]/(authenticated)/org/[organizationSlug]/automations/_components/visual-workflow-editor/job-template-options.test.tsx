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

import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { useJobTemplateOptions } from "./job-template-options";

const mocks = vi.hoisted(() => ({ list: vi.fn(), loading: true }));

vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({ client: { jobTemplate: { list: mocks.list } }, loading: mocks.loading }),
}));

function wrapper({ children }: { children: ReactNode }) {
  const queryClient = new QueryClient();
  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
}

afterEach(() => {
  vi.clearAllMocks();
});

describe("useJobTemplateOptions", () => {
  it("waits for the access token before listing the templates", async () => {
    mocks.loading = true;
    mocks.list.mockResolvedValue({ jobTemplates: [{ id: "jt-1", name: "MTPE" }] });
    const { result, rerender } = renderHook(() => useJobTemplateOptions("acme"), { wrapper });
    expect(mocks.list).not.toHaveBeenCalled();
    expect(result.current.data).toBeUndefined();

    mocks.loading = false;
    rerender();
    await waitFor(() => expect(result.current.data).toEqual([{ id: "jt-1", name: "MTPE" }]));
    expect(mocks.list).toHaveBeenCalledWith(
      "acme",
      expect.objectContaining({ includeArchived: true }),
    );
  });
});
