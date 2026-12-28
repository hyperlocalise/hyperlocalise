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
import type { ComponentProps } from "react";
import { expect, fn } from "storybook/test";

import { hyperlabFlagsFixture } from "@/packages/hyperlab/showing-pages/hyperlab.fixture";
import {
  failedToLoad,
  loaded,
  renderNamedLink,
  sampleLink,
  stillLoading,
} from "@/packages/hyperlab/showing-pages/loaded.fixture";

import { HyperlabFlagLibrary } from "./flag-library";

const meta = {
  title: "Packages/Hyperlab/Browsing the library/HyperlabFlagLibrary",
  component: HyperlabFlagLibrary,
  tags: ["autodocs"],
  args: {
    flags: loaded(hyperlabFlagsFixture),
    onCreate: fn(async () => {}) as ComponentProps<typeof HyperlabFlagLibrary>["onCreate"],
    keysLink: sampleLink,
    renderFlagLink: ({ id, key }) => renderNamedLink({ id, name: key }),
  },
} satisfies Meta<typeof HyperlabFlagLibrary>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("link", { name: "japan-checkout-cta" })).toBeInTheDocument();
  },
};

export const ReadOnly: Story = {
  args: { onCreate: null },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole("button", { name: "New flag" })).not.toBeInTheDocument();
  },
};

export const NoFlags: Story = {
  args: { flags: loaded([]) },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("No flags yet")).toBeInTheDocument();
  },
};

export const Loading: Story = {
  args: { flags: stillLoading() },
};

export const CouldNotLoad: Story = {
  args: { flags: failedToLoad() },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("alert")).toBeInTheDocument();
  },
};
