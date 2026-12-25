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
import { expect, fn, screen, userEvent, within } from "storybook/test";

import { PreviousAddresses } from "./previous-addresses";
import { retiredLocationsFixture } from "./retired-locations.fixture";

const meta = {
  title: "Packages/Releases/Viewing distributions/Previous addresses",
  component: PreviousAddresses,
  args: {
    distribution: { retiredLocations: retiredLocationsFixture, revokedAt: null },
    canManage: true,
    onDeleteFiles: fn(async () => undefined),
    onCleanUp: fn(async () => "incomplete" as const),
  },
} satisfies Meta<typeof PreviousAddresses>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas, args }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Delete files" }));
    const dialog = within(await screen.findByRole("alertdialog"));
    await userEvent.click(dialog.getByRole("button", { name: "Delete files" }));
    await expect(args.onDeleteFiles).toHaveBeenCalledWith("location_1");
  },
};

export const ReadOnly: Story = { args: { canManage: false } };
