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

import { Marker, MarkerContent, MarkerIcon } from "./marker";

const meta = {
  title: "UI/Marker",
  component: Marker,
} satisfies Meta<typeof Marker>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Overview: Story = {
  render: () => (
    <div className="flex max-w-md flex-col gap-6 p-6">
      <Marker>
        <MarkerIcon>
          <GitCommitIcon />
        </MarkerIcon>
        <MarkerContent>Synced 186 strings from GitHub</MarkerContent>
      </Marker>
      <Marker variant="separator">
        <MarkerContent>Yesterday</MarkerContent>
      </Marker>
      <Marker variant="border">
        <MarkerContent>Review started</MarkerContent>
      </Marker>
      <Marker render={<a href="#job" />}>
        <MarkerIcon>
          <LinkIcon />
        </MarkerIcon>
        <MarkerContent>Open the localization job</MarkerContent>
      </Marker>
    </div>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("link", { name: "Open the localization job" })).toHaveAttribute(
      "href",
      "#job",
    );
  },
};
