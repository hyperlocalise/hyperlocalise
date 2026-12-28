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
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useState } from "react";
import { expect } from "storybook/test";

import { BranchFilter } from "./branch-filter";

const BRANCHES = [
  { name: "main", title: "Main" },
  { name: "feature-checkout", title: "Feature checkout" },
];

const meta = {
  title: "Packages/Projects/Managing branches/Branch Filter",
  component: BranchFilter,
  parameters: {
    layout: "padded",
  },
  args: {
    branches: BRANCHES,
    selectedBranch: null,
    onSelectedBranchChange: () => undefined,
    isLoading: false,
  },
} satisfies Meta<typeof BranchFilter>;

export default meta;
type Story = StoryObj<typeof meta>;

export const AllBranches: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("combobox", { name: "Branch" })).toHaveTextContent(
      "All branches",
    );
  },
};

export const BranchSelected: Story = {
  render: (args) => {
    const [selectedBranch, setSelectedBranch] = useState<string | null>("feature-checkout");

    return (
      <BranchFilter
        {...args}
        selectedBranch={selectedBranch}
        onSelectedBranchChange={setSelectedBranch}
      />
    );
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("combobox")).toHaveTextContent(
      "Feature checkout (feature-checkout)",
    );
  },
};

const LONG_BRANCH = "feature/HL-2131-checkout-confirmation-emails-for-returning-customers";

/** The name is cut off with an ellipsis, and shows in full on hover. */
export const LongName: Story = {
  args: { branches: [{ name: LONG_BRANCH }], selectedBranch: LONG_BRANCH },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("combobox")).toHaveAttribute("title", LONG_BRANCH);
  },
};

/** It keeps its size and place, and names the branch it knows. */
export const Loading: Story = {
  args: {
    selectedBranch: "main",
    branches: [],
    isLoading: true,
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("combobox", { name: "Branch" })).toBeDisabled();
  },
};

export const HiddenWhenEmpty: Story = {
  args: {
    branches: [],
    isLoading: false,
  },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole("combobox")).not.toBeInTheDocument();
  },
};

export const NativeWithoutAllBranches: Story = {
  args: {
    allowAllBranches: false,
    selectedBranch: "main",
    branches: [
      { name: "main", title: null },
      { name: "feature-checkout", title: "Feature checkout" },
    ],
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("combobox")).toHaveTextContent("main");
    await expect(canvas.queryByText("All branches")).not.toBeInTheDocument();
  },
};
