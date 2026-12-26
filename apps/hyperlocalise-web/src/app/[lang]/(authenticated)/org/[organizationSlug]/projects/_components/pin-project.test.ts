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
import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vite-plus/test";

import { tmsLiveProjectsQueryKey } from "../../_hooks/use-tms-live-projects";
import { pinProject } from "./pin-project";
import { nativeProjectsQueryKey } from "./projects-page-queries";

function setUp(setPinned: () => Promise<{ pin: { projectId: string; isPinned: boolean } }>) {
  const queryClient = new QueryClient();
  queryClient.setQueryData(nativeProjectsQueryKey("acme"), [{ id: "docs" }, { id: "web" }]);
  queryClient.setQueryData(tmsLiveProjectsQueryKey("acme"), [{ id: "ext:crowdin:7" }]);
  const client = { project: { setPinned: vi.fn(setPinned) } };
  return { queryClient, client };
}

describe("pinProject", () => {
  it("shows the pin before the server answers", async () => {
    let answer: (body: { pin: { projectId: string; isPinned: boolean } }) => void;
    const { queryClient, client } = setUp(() => new Promise((resolve) => (answer = resolve)));
    const pinned = pinProject({
      queryClient,
      client,
      organizationSlug: "acme",
      project: { id: "docs", source: "native" },
      isPinned: true,
    });
    await vi.waitFor(() => expect(client.project.setPinned).toHaveBeenCalled());
    expect(queryClient.getQueryData(nativeProjectsQueryKey("acme"))).toEqual([
      { id: "docs", isPinned: true },
      { id: "web" },
    ]);
    answer!({ pin: { projectId: "docs", isPinned: true } });
    await pinned;
    expect(client.project.setPinned).toHaveBeenCalledWith("acme", "docs", true);
  });

  it("puts a TMS project back when the server refuses", async () => {
    const { queryClient, client } = setUp(() => Promise.reject(new Error("no")));
    await expect(
      pinProject({
        queryClient,
        client,
        organizationSlug: "acme",
        project: { id: "ext:crowdin:7", source: "external_tms" },
        isPinned: true,
      }),
    ).rejects.toThrow();
    expect(queryClient.getQueryData(tmsLiveProjectsQueryKey("acme"))).toEqual([
      { id: "ext:crowdin:7", isPinned: false },
    ]);
  });
});
