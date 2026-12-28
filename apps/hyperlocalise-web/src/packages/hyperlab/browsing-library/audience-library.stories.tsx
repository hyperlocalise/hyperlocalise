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

import { hyperlabAudiencesFixture } from "@/packages/hyperlab/showing-pages/hyperlab.fixture";
import {
  failedToLoad,
  loaded,
  renderNamedLink,
  sampleLink,
  stillLoading,
} from "@/packages/hyperlab/showing-pages/loaded.fixture";

import { HyperlabAudienceLibrary } from "./audience-library";

const meta = {
  title: "Packages/Hyperlab/Browsing the library/HyperlabAudienceLibrary",
  component: HyperlabAudienceLibrary,
  tags: ["autodocs"],
  args: {
    audiences: loaded(hyperlabAudiencesFixture),
    createLink: sampleLink,
    renderAudienceLink: renderNamedLink,
  },
} satisfies Meta<typeof HyperlabAudienceLibrary>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("link", { name: "Visitors in Japan" })).toBeInTheDocument();
  },
};

/** A project's Releases list the whole workspace's audiences too. */
export const InsideAProject: Story = {
  args: { projectId: "prj_store" },
};

export const NoAudiences: Story = {
  args: { audiences: loaded([]) },
};

export const Loading: Story = {
  args: { audiences: stillLoading() },
};

export const CouldNotLoad: Story = {
  args: { audiences: failedToLoad() },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("alert")).toBeInTheDocument();
  },
};
