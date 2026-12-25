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

import { Button } from "@/components/ui/button";
import { TypographyP } from "@/components/ui/typography";
import { sampleLink } from "./loaded.fixture";

import { HyperlabPageShell } from "./page-shell";

const meta = {
  title: "Packages/Hyperlab/Showing pages/HyperlabPageShell",
  component: HyperlabPageShell,
  tags: ["autodocs"],
  parameters: { layout: "fullscreen" },
  args: {
    testId: "page-hyperlab-sample",
    title: "Experiments",
    actions: <Button>New experiment</Button>,
    children: <TypographyP>The list comes here.</TypographyP>,
  },
} satisfies Meta<typeof HyperlabPageShell>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("heading", { name: "Experiments" })).toBeInTheDocument();
  },
};

/** A page that belongs to a list links back to it. */
export const DetailPage: Story = {
  args: { title: "Japan checkout headline", backLink: sampleLink },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("link")).toBeInTheDocument();
  },
};
