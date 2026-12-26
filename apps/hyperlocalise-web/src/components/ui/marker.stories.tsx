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
import { GitCommitIcon, LinkIcon } from "@phosphor-icons/react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect } from "storybook/test";

import { Box } from "./layout/box";
import { Marker, MarkerContent, MarkerIcon } from "./marker";

const meta = {
  title: "UI/Marker",
  component: Marker,
  subcomponents: { MarkerIcon, MarkerContent },
  tags: ["autodocs"],
  args: { variant: "default" },
  argTypes: {
    variant: { control: "inline-radio", options: ["default", "separator", "border"] },
    render: { control: false },
    children: { control: false },
  },
  decorators: [
    (Story) => (
      <Box maxWidth="form">
        <Story />
      </Box>
    ),
  ],
} satisfies Meta<typeof Marker>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Something that happened between two messages. */
export const Default: Story = {
  render: (args) => (
    <Marker {...args}>
      <MarkerIcon>
        <GitCommitIcon />
      </MarkerIcon>
      <MarkerContent>Synced 186 strings from GitHub</MarkerContent>
    </Marker>
  ),
};

/** `separator` divides a conversation, for example by day. */
export const Separator: Story = {
  render: () => (
    <Marker variant="separator">
      <MarkerContent>Yesterday</MarkerContent>
    </Marker>
  ),
};

/** `border` heads the messages below it. */
export const Border: Story = {
  render: () => (
    <Marker variant="border">
      <MarkerContent>Review started</MarkerContent>
    </Marker>
  ),
};

/** Pass a link to `render` when the marker leads somewhere. */
export const AsLink: Story = {
  render: () => (
    <Marker render={<a href="#job" />}>
      <MarkerIcon>
        <LinkIcon />
      </MarkerIcon>
      <MarkerContent>Open the localization job</MarkerContent>
    </Marker>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("link", { name: "Open the localization job" })).toHaveAttribute(
      "href",
      "#job",
    );
  },
};
