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
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { IntlProvider } from "react-intl";
import { toast } from "sonner";
import { beforeEach, expect, it, vi } from "vite-plus/test";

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
  createAndWait: vi.fn(),
  mergeAndWait: vi.fn(),
  syncAndWait: vi.fn(),
  update: vi.fn(),
}));

const member = vi.hoisted(() => ({ list: vi.fn() }));

vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  usePathname: () => "/en/org/acme/projects/project-1/branches",
  useRouter: () => ({ push: vi.fn(), prefetch: vi.fn() }),
}));
vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({ client: { projectBranch, member }, loading: false }),
}));

const other: ProjectBranch = { ...feature, id: "other", name: "feature-search" };

function renderPage() {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <IntlProvider locale="en" onError={() => {}}>
        <TooltipProvider>
          <ProjectBranchesPageContent organizationSlug="acme" projectId="project-1" canManage />
        </TooltipProvider>
      </IntlProvider>
    </QueryClientProvider>,
  );
}

/** Waits like `runOperation`: until it is aborted. */
function waitUntilAborted(signal: AbortSignal) {
  return new Promise((_, reject) => {
    signal.addEventListener("abort", () => reject(signal.reason));
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  projectBranch.list.mockResolvedValue({ branches: [main, feature, other], canManage: true });
  member.list.mockResolvedValue({
    members: [{ userId: "user_lena", displayName: "Lena Fischer", email: "", avatarUrl: null }],
  });
  projectBranch.previewMerge.mockResolvedValue({ changes: [] });
});

it("keeps the merge dialog open until the merge has ended", async () => {
  let finish = () => {};
  projectBranch.mergeAndWait.mockReturnValue(
    new Promise((resolve) => {
      finish = () => resolve({ branch: main });
    }),
  );
  renderPage();
  const pressEscape = () => fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });

  // Before it starts, Escape closes it.
  const [mergeFeature] = await screen.findAllByRole("button", { name: "Merge" });
  fireEvent.click(mergeFeature!);
  expect(screen.getByRole("dialog", { name: "Merge Checkout into main" })).toBeTruthy();
  pressEscape();
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

  fireEvent.click(mergeFeature!);
  const confirm = await screen.findByRole("button", { name: "Merge branch" });
  await waitFor(() => expect(confirm).toHaveProperty("disabled", false));
  fireEvent.click(confirm);
  await waitFor(() => expect(projectBranch.mergeAndWait).toHaveBeenCalledOnce());
  expect(projectBranch.mergeAndWait.mock.calls[0]?.[2]).toBe("feature-checkout");
  expect(screen.getByText("Merging the branch")).toBeTruthy();
  pressEscape();
  await act(() => new Promise((resolve) => setTimeout(resolve, 300)));
  expect(screen.getByRole("dialog", { name: "Merge Checkout into main" })).toBeTruthy();

  await act(async () => finish());
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});

it("stops waiting for a new branch when the page is left, and reports no failure", async () => {
  const toastError = vi.spyOn(toast, "error");
  projectBranch.createAndWait.mockImplementation((_org, _project, _body, { signal }) =>
    waitUntilAborted(signal),
  );
  const { unmount } = renderPage();
  await screen.findAllByRole("button", { name: "Merge" });
  fireEvent.click(screen.getByRole("button", { name: "New branch" }));
  fireEvent.change(await screen.findByLabelText("Name"), { target: { value: "release" } });
  fireEvent.click(screen.getByRole("button", { name: "Create branch" }));
  await screen.findByText("Creating the branch");
  const { signal } = projectBranch.createAndWait.mock.calls[0]![3] as { signal: AbortSignal };
  expect(signal.aborted).toBe(false);

  unmount();
  expect(signal.aborted).toBe(true);
  await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
  expect(toastError).not.toHaveBeenCalled();
});

it("stops waiting for a merge when the page is left, and reports no failure", async () => {
  const toastError = vi.spyOn(toast, "error");
  projectBranch.mergeAndWait.mockImplementation((_org, _project, _name, _body, { signal }) =>
    waitUntilAborted(signal),
  );
  const { unmount } = renderPage();
  fireEvent.click((await screen.findAllByRole("button", { name: "Merge" }))[0]!);
  const confirm = await screen.findByRole("button", { name: "Merge branch" });
  await waitFor(() => expect(confirm).toHaveProperty("disabled", false));
  fireEvent.click(confirm);
  await screen.findByText("Merging the branch");
  const { signal } = projectBranch.mergeAndWait.mock.calls[0]![4] as { signal: AbortSignal };

  unmount();
  expect(signal.aborted).toBe(true);
  await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
  expect(toastError).not.toHaveBeenCalled();
});

it("stops waiting for a sync when the page is left", async () => {
  projectBranch.syncAndWait.mockImplementation((_org, _project, _name, _body, { signal }) =>
    waitUntilAborted(signal),
  );
  const { unmount } = renderPage();
  fireEvent.click((await screen.findAllByRole("button", { name: "Sync" }))[0]!);
  const dialog = await screen.findByRole("alertdialog");
  fireEvent.click(within(dialog).getByRole("button", { name: "Sync" }));
  await screen.findByText("Syncing the branch");
  const { signal } = projectBranch.syncAndWait.mock.calls[0]![4] as { signal: AbortSignal };
  expect(signal.aborted).toBe(false);

  unmount();
  expect(signal.aborted).toBe(true);
});

it("names who made a branch, and links to its files", async () => {
  projectBranch.list.mockResolvedValue({
    branches: [main, { ...feature, createdByUserId: "user_lena", createdBy: undefined }],
    canManage: true,
  });
  renderPage();
  const row = (await screen.findByText("Checkout")).closest<HTMLElement>("[data-list-row]")!;
  await within(row).findByText("Lena Fischer");
  expect(screen.getByRole("link", { name: "Checkout" }).getAttribute("href")).toContain(
    "/org/acme/projects/project-1/files?branch=feature-checkout",
  );
});

it("doesn't merge before the changes were seen", async () => {
  projectBranch.previewMerge.mockRejectedValue(new Error("No answer"));
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <IntlProvider locale="en" onError={() => {}}>
        <TooltipProvider>
          <ProjectBranchesPageContent organizationSlug="acme" projectId="project-1" canManage />
        </TooltipProvider>
      </IntlProvider>
    </QueryClientProvider>,
  );
  fireEvent.click((await screen.findAllByRole("button", { name: "Merge" }))[0]!);
  await screen.findByText("Couldn't load the changes");
  expect(screen.getByRole("button", { name: "Merge branch" })).toHaveProperty("disabled", true);
});

it("shows the padlock at once, and takes it away when the server says no", async () => {
  let refuse = () => {};
  projectBranch.update.mockReturnValue(
    new Promise((_, reject) => {
      refuse = () => reject(new Error("No"));
    }),
  );
  renderPage();
  await screen.findAllByRole("button", { name: "Merge" });
  fireEvent.click(screen.getByRole("button", { name: "Actions for main" }));
  fireEvent.click(await screen.findByRole("menuitem", { name: "Protect" }));
  await screen.findByText("Protected");
  await act(async () => refuse());
  await screen.findByText("Couldn't change the protection");
  await waitFor(() => expect(screen.queryByText("Protected")).toBeNull());
});
