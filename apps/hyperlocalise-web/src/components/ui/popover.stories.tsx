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
import { expect, screen, waitFor } from "storybook/test";

import { Button } from "./button";
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from "./popover";

const meta = {
  title: "UI/Popover",
  component: Popover,
} satisfies Meta<typeof Popover>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Overview: Story = {
  render: () => (
    <Popover defaultOpen>
      <PopoverTrigger render={<Button variant="outline" />}>Show sync details</PopoverTrigger>
      <PopoverContent>
        <PopoverHeader>
          <PopoverTitle>Provider sync</PopoverTitle>
          <PopoverDescription>
            Last completed 2 minutes ago with 186 updated strings.
          </PopoverDescription>
        </PopoverHeader>
      </PopoverContent>
    </Popover>
  ),
  play: async () => {
    const text = await screen.findByText("Provider sync");
    await waitFor(() => expect(text).toBeVisible());
  },
};

export const WidthAndSpacing: Story = {
  render: () => (
    <Popover defaultOpen>
      <PopoverTrigger render={<Button variant="outline" />}>Choose a branch</PopoverTrigger>
      <PopoverContent width="lg" padding="1u" spacing="0.5u" aria-label="Branches">
        <Button variant="ghost" align="start">
          main
        </Button>
        <Button variant="ghost" align="start">
          release/2026-12
        </Button>
      </PopoverContent>
    </Popover>
  ),
  play: async () => {
    const popup = await screen.findByRole("dialog", { name: "Branches" });
    await expect(popup).toHaveStyle({ width: "320px", padding: "8px", rowGap: "4px" });
  },
};
