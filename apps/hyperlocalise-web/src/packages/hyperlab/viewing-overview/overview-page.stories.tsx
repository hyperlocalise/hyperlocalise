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
import { expect } from "storybook/test";

import {
  hyperlabAudiencesFixture,
  hyperlabExperimentsFixture,
  hyperlabFlagsFixture,
} from "@/packages/hyperlab/showing-pages/hyperlab.fixture";
import {
  failedToLoad,
  loaded,
  sampleLink,
  stillLoading,
} from "@/packages/hyperlab/showing-pages/loaded.fixture";

import { HyperlabOverviewPage } from "./overview-page";

const meta = {
  title: "Packages/Hyperlab/Viewing the overview/HyperlabOverviewPage",
  component: HyperlabOverviewPage,
  tags: ["autodocs"],
  parameters: { layout: "fullscreen" },
  args: {
    experiments: loaded(hyperlabExperimentsFixture),
    audiences: loaded(hyperlabAudiencesFixture),
    flags: loaded(hyperlabFlagsFixture),
    apiBaseUrl: "https://api.example.com",
    links: { experiments: sampleLink, audiences: sampleLink, flags: sampleLink, keys: sampleLink },
  },
} satisfies Meta<typeof HyperlabOverviewPage>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getAllByRole("link").length).toBeGreaterThan(2);
  },
};

export const Loading: Story = {
  args: { experiments: stillLoading(), audiences: stillLoading(), flags: stillLoading() },
};

export const CouldNotLoad: Story = {
  args: { experiments: failedToLoad(), audiences: failedToLoad(), flags: failedToLoad() },
};
