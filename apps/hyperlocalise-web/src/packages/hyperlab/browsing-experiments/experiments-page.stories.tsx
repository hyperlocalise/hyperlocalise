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
import { expect, fn } from "storybook/test";

import {
  hyperlabDistributionsFixture,
  hyperlabExperimentsFixture,
} from "@/packages/hyperlab/showing-pages/hyperlab.fixture";
import {
  failedToLoad,
  loaded,
  renderNamedLink,
  sampleLink,
  stillLoading,
} from "@/packages/hyperlab/showing-pages/loaded.fixture";

import { HyperlabExperimentsPage } from "./experiments-page";

const meta = {
  title: "Packages/Hyperlab/Browsing experiments/HyperlabExperimentsPage",
  component: HyperlabExperimentsPage,
  tags: ["autodocs"],
  parameters: { layout: "fullscreen" },
  args: {
    experiments: loaded(hyperlabExperimentsFixture),
    distributions: hyperlabDistributionsFixture,
    filters: { state: "all", projectId: null },
    onFiltersChange: fn(),
    createLink: sampleLink,
    renderExperimentLink: renderNamedLink,
  },
} satisfies Meta<typeof HyperlabExperimentsPage>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("link", { name: "Japan checkout headline" })).toBeInTheDocument();
  },
};

export const NothingMatches: Story = {
  args: { filters: { state: "archived", projectId: null } },
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Clear filters" }));
    await expect(args.onFiltersChange).toHaveBeenCalledWith({ state: "all", projectId: null });
  },
};

export const NoExperiments: Story = {
  args: { experiments: loaded([]) },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("No experiments yet")).toBeInTheDocument();
  },
};

export const Loading: Story = {
  args: { experiments: stillLoading() },
};

export const CouldNotLoad: Story = {
  args: { experiments: failedToLoad() },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("alert")).toBeInTheDocument();
  },
};
