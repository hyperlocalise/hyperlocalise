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
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { IntlProvider } from "react-intl";
import { expect, it, vi } from "vite-plus/test";

import { TooltipProvider } from "@/components/ui/tooltip";
import type { ProjectBranch } from "@/packages/projects/managing-branches/project-branch";
import {
  projectBranchesFeatureFixture as feature,
  projectBranchesMainFixture as main,
} from "@/packages/projects/managing-branches/branches.fixture";

import { ProjectBranchesPageContent } from "./project-branches-page-content";

const projectBranch = vi.hoisted(() => ({
  list: vi.fn(),
  previewMerge: vi.fn(),
  mergeAndWait: vi.fn(),
}));

vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({ client: { projectBranch }, loading: false }),
}));

const other: ProjectBranch = { ...feature, id: "other", name: "feature-search" };

it("keeps the merge dialog open until the merge has ended", async () => {
  let finish = () => {};
  projectBranch.list.mockResolvedValue({ branches: [main, feature, other], canManage: true });
  projectBranch.previewMerge.mockResolvedValue({ changes: [] });
  projectBranch.mergeAndWait.mockReturnValue(
    new Promise((resolve) => {
      finish = () => resolve({ branch: main });
    }),
  );
  render(
    <QueryClientProvider client={new QueryClient()}>
      <IntlProvider locale="en" onError={() => {}}>
        <TooltipProvider>
          <ProjectBranchesPageContent organizationSlug="acme" projectId="project-1" canManage />
        </TooltipProvider>
      </IntlProvider>
    </QueryClientProvider>,
  );
  const pressEscape = () => fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });

  // Before it starts, Escape closes it.
  const [mergeFeature] = await screen.findAllByRole("button", { name: "Merge" });
  fireEvent.click(mergeFeature!);
  expect(screen.getByRole("dialog", { name: "Merge feature-checkout" })).toBeTruthy();
  pressEscape();
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

  fireEvent.click(mergeFeature!);
  const confirm = await screen.findByRole("button", { name: "Merge branch" });
  await waitFor(() => expect(confirm).toHaveProperty("disabled", false));
  fireEvent.click(confirm);
  await waitFor(() => expect(projectBranch.mergeAndWait).toHaveBeenCalledOnce());
  expect(projectBranch.mergeAndWait.mock.calls[0]?.[2]).toBe("feature-checkout");
  pressEscape();
  await act(() => new Promise((resolve) => setTimeout(resolve, 300)));
  expect(screen.getByRole("dialog", { name: "Merge feature-checkout" })).toBeTruthy();

  await act(async () => finish());
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});
