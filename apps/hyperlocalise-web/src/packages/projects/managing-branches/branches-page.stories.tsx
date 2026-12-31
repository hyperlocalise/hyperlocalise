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
import { useState, type ComponentProps } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";

import { DoneMark } from "@/components/ui/done-mark";
import { FailureNotice } from "@/components/ui/failure-notice";
import { expectToLoadInPlace, LoadsInPlace } from "@/lib/primitives/loads-in-place/loads-in-place";

import {
  projectBranchesChildFixture,
  projectBranchesFeatureFixture,
  projectBranchesFixture,
  projectBranchesMainFixture,
  projectBranchesProtectedFixture,
  projectBranchesTreeFixture,
  projectBranchesWithHistoryFixture,
  projectBranchesWorstCaseFixture,
} from "./branches.fixture";
import { BranchesPage } from "./branches-page";
import { EMPTY_BRANCH_FILTERS } from "./project-branch";

const noop = () => undefined;

const meta = {
  title: "Packages/Projects/Managing branches/Branches Page",
  component: BranchesPage,
  tags: ["autodocs"],
  parameters: {
    layout: "fullscreen",
  },
  args: {
    isProviderProject: false,
    isLoading: false,
    loadingRows: 3,
    branches: projectBranchesFixture,
    filters: EMPTY_BRANCH_FILTERS,
    onFiltersChange: noop,
    filesLink: ({ name }) => <a href={`/files?branch=${name}`} />,
    actions: {
      onNew: fn(),
      onSync: fn(),
      onMerge: fn(),
      onEditTitle: fn(),
      onProtectChange: fn(),
      onDelete: fn(),
    },
    onCopyName: fn(),
  },
  render: (args) => <WithFilters {...args} />,
} satisfies Meta<typeof BranchesPage>;

export default meta;
type Story = StoryObj<typeof meta>;

function WithFilters(props: ComponentProps<typeof BranchesPage>) {
  const [filters, setFilters] = useState(props.filters);
  return <BranchesPage {...props} filters={filters} onFiltersChange={setFilters} />;
}

/** The row of a branch, which its name starts. */
function rowOf(canvas: ReturnType<typeof within>, name: string) {
  return within(canvas.getByText(name).closest("[data-list-row]")!);
}

async function openMenu(canvas: ReturnType<typeof within>, name: string) {
  await userEvent.click(canvas.getByRole("button", { name: `Actions for ${name}` }));
  return within(await within(document.body).findByRole("menu"));
}

export const Default: Story = {
  parameters: { phone: { firstRow: "[data-list-row]" } },
  play: async ({ canvas, args }) => {
    await expect(canvas.getByRole("heading", { name: "Branches" })).toBeInTheDocument();
    await expect(canvas.getByText("Default")).toBeInTheDocument();
    await expect(canvas.getByRole("link", { name: "Checkout" })).toHaveAttribute(
      "href",
      "/files?branch=feature-checkout",
    );
    const row = rowOf(canvas, "Checkout");
    await expect(row.getByText("feature-checkout")).toBeInTheDocument();
    await expect(row.getByText("Lena Fischer")).toBeInTheDocument();
    await expect(row.getByText("Not synced yet")).toBeInTheDocument();
    await userEvent.click(row.getByRole("button", { name: "Merge" }));
    await expect(args.actions!.onMerge).toHaveBeenCalledWith(projectBranchesFeatureFixture);
    await userEvent.click(canvas.getByRole("button", { name: "New branch" }));
    await expect(args.actions!.onNew).toHaveBeenCalledWith();
  },
};

/** Each branch sits under the one it was copied from, and merges back into it. */
export const Tree: Story = {
  parameters: { phone: { firstRow: "[data-list-row]" } },
  args: { branches: projectBranchesTreeFixture },
  play: async ({ canvas }) => {
    const under = (name: string) =>
      within(canvas.getByText(name).closest("li")!.querySelector("ul")!);
    await expect(under("main").getAllByRole("listitem")).toHaveLength(4);
    await expect(under("Checkout").getAllByRole("listitem")).toHaveLength(1);
    await expect(under("Checkout").getByText("Apple Pay")).toBeInTheDocument();
    await expect(rowOf(canvas, "iOS release").getByText(/Merged into main/)).toBeInTheDocument();
  },
};

/** `main` can't be synced, merged or deleted, and a merged branch only has its name left. */
export const MergedHistory: Story = {
  parameters: { phone: { firstRow: "[data-list-row]" } },
  args: { branches: projectBranchesWithHistoryFixture },
  play: async ({ canvas }) => {
    await expect(canvas.getAllByRole("button", { name: "Sync" })).toHaveLength(1);
    await expect(canvas.getAllByRole("button", { name: "Merge" })).toHaveLength(1);
    await expect(canvas.queryByRole("link", { name: "iOS release" })).not.toBeInTheDocument();
    const menu = await openMenu(canvas, "iOS release");
    await expect(menu.getAllByRole("menuitem")).toHaveLength(1);
    await expect(menu.getByRole("menuitem", { name: "Copy name" })).toBeInTheDocument();
  },
};

export const RowMenu: Story = {
  play: async ({ canvas, args }) => {
    const menu = await openMenu(canvas, "Checkout");
    await expect(menu.getByRole("menuitem", { name: "Sync from main" })).toBeInTheDocument();
    await userEvent.click(menu.getByRole("menuitem", { name: "Protect" }));
    await expect(args.actions!.onProtectChange).toHaveBeenCalledWith(
      projectBranchesFeatureFixture,
      true,
    );
  },
};

export const Protected: Story = {
  args: { branches: [projectBranchesMainFixture, projectBranchesProtectedFixture] },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Protected")).toBeInTheDocument();
    const menu = await openMenu(canvas, "Checkout");
    await expect(menu.getByRole("menuitem", { name: "Stop protecting" })).toBeInTheDocument();
    await expect(menu.getByRole("menuitem", { name: /Delete/ })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
  },
};

/** The server merges a branch only once the ones made from it are merged or deleted. */
export const HasOpenBranches: Story = {
  args: { branches: [...projectBranchesFixture, projectBranchesChildFixture] },
  play: async ({ canvas }) => {
    const merge = canvas.getAllByRole("button", { name: "Merge" })[0]!;
    await expect(merge).toHaveAccessibleDescription("Merge or delete Apple Pay first");
    const menu = await openMenu(canvas, "Checkout");
    for (const name of [/Merge into main/, /Delete/]) {
      await expect(menu.getByRole("menuitem", { name })).toHaveAttribute("aria-disabled", "true");
    }
  },
};

export const SearchAndViews: Story = {
  args: { branches: projectBranchesWithHistoryFixture },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("radio", { name: "Merged" }));
    await waitFor(() => expect(canvas.queryByText("Checkout")).not.toBeInTheDocument());
    await expect(canvas.getByText("iOS release")).toBeInTheDocument();
    await userEvent.type(canvas.getByRole("searchbox", { name: "Search branches" }), "lena check");
    await expect(await canvas.findByText("No branches match “lena check”")).toBeInTheDocument();
    await userEvent.click(canvas.getByRole("radio", { name: "All" }));
    await waitFor(() => expect(canvas.queryByText("iOS release")).not.toBeInTheDocument());
    await expect(canvas.getByRole("link", { name: "Checkout" })).toBeInTheDocument();
    // The branch it came from stays, so that its place can be seen.
    await expect(canvas.getByText("main")).toBeInTheDocument();
  },
};

export const ReadOnly: Story = {
  args: { actions: null },
  play: async ({ canvas }) => {
    for (const name of ["New branch", "Sync", "Merge"]) {
      await expect(canvas.queryByRole("button", { name })).not.toBeInTheDocument();
    }
    await expect(canvas.getByText(/Ask an admin/)).toBeInTheDocument();
    const menu = await openMenu(canvas, "Checkout");
    await expect(menu.getByRole("menuitem", { name: "Open files" })).toBeInTheDocument();
    await expect(menu.queryByRole("menuitem", { name: "Delete" })).not.toBeInTheDocument();
  },
};

export const ConnectedTmsUnavailable: Story = {
  args: { isProviderProject: true, branches: [] },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Branches live in your TMS")).toBeInTheDocument();
    await expect(canvas.queryByRole("button", { name: "New branch" })).not.toBeInTheDocument();
  },
};

export const Loading: Story = { args: { isLoading: true, branches: [] } };

/** What shows while the page loads stays where it is once the data is there. */
export const LoadsWithoutJumps: Story = {
  render: (args) => (
    <LoadsInPlace>
      {(isLoading) => <BranchesPage {...args} {...(isLoading ? Loading.args : null)} />}
    </LoadsInPlace>
  ),
  play: async ({ canvasElement }) => {
    await expectToLoadInPlace(canvasElement, {
      selectors: ["h1", "input[type=search]", "main ul > li ul > li"],
      loadedText: "Checkout",
    });
  },
};

export const Empty: Story = {
  args: { branches: [] },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("No branches yet")).toBeInTheDocument();
  },
};

export const LoadError: Story = {
  args: {
    loadError: { description: "The branches API returned a 500.", onRetry: fn() },
    branches: [],
  },
  play: async ({ canvas, args }) => {
    await expect(canvas.getByText("The branches API returned a 500.")).toBeInTheDocument();
    await userEvent.click(canvas.getByRole("button", { name: "Try again" }));
    await expect(args.loadError!.onRetry).toHaveBeenCalledOnce();
  },
};

/** The failure is under the row of the branch whose protection didn't change. */
export const NotSaved: Story = {
  args: {
    rowFailure: ({ id }) =>
      id === projectBranchesFeatureFixture.id ? (
        <FailureNotice
          title="Couldn't change the protection"
          reason="Only project managers can protect a branch."
          onDismiss={noop}
        />
      ) : null,
  },
  play: async ({ canvas }) => {
    await expect(canvas.getAllByRole("alert")).toHaveLength(1);
  },
};

/** What just worked shows in the row of its branch. A deleted branch stays for two seconds. */
export const JustChanged: Story = {
  args: {
    branches: [
      ...projectBranchesFixture,
      { ...projectBranchesFeatureFixture, id: "branch_old", name: "old-pricing", title: null },
    ],
    isRemoved: (id) => id === "branch_old",
    markAt: (id) =>
      id === projectBranchesFeatureFixture.id ? (
        <DoneMark>Synced</DoneMark>
      ) : id === "branch_old" ? (
        <DoneMark>Deleted</DoneMark>
      ) : null,
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Synced")).toBeInTheDocument();
    await expect(rowOf(canvas, "old-pricing").queryByRole("button")).not.toBeInTheDocument();
  },
};

/** The longest and oddest values that the server takes. */
export const WorstCase: Story = {
  parameters: { phone: { firstRow: "[data-list-row]" } },
  args: {
    branches: projectBranchesWorstCaseFixture,
    markAt: (id) => (id === "worst_long" ? <DoneMark>Synced</DoneMark> : null),
  },
  play: async ({ canvas }) => {
    await expect(canvas.getAllByRole("button", { name: "Merge" })[0]!).toHaveAccessibleDescription(
      "Merge or delete the 11 branches made from it first",
    );
  },
};
