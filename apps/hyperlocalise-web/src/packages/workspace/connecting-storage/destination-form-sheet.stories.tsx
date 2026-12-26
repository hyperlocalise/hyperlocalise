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
import { expect, fn, screen } from "storybook/test";

import { DestinationFormSheet } from "./destination-form-sheet";
import { DestinationError } from "./destinations";
import { cdnDestinationsFixture } from "./destinations.fixture";

const meta = {
  title: "Packages/Workspace/Connecting storage/Destination form",
  component: DestinationFormSheet,
  args: { onClose: fn(), onSubmit: fn(async () => {}) },
} satisfies Meta<typeof DestinationFormSheet>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Add: Story = {
  play: async () => {
    await expect(await screen.findByRole("button", { name: "Verify and connect" })).toBeDisabled();
  },
};

/** Opened while someone makes a distribution. */
export const ForDistribution: Story = { args: { forDistribution: "Mobile JSON" } };

/** The bucket could not be reached, so nothing was saved and what was typed stays. */
export const NotVerified: Story = {
  args: {
    destination: cdnDestinationsFixture[0]!,
    onSubmit: fn(async () => {
      throw new DestinationError("", {
        code: "destination_probe_failed",
        probeReason: "bucket_not_found",
      });
    }),
  },
  play: async ({ userEvent }) => {
    const bucket = await screen.findByRole("textbox", { name: "Bucket" });
    await userEvent.clear(bucket);
    await userEvent.type(bucket, "acme-ota-staging");
    await userEvent.click(screen.getByRole("button", { name: "Verify and save" }));
    await expect(await screen.findByText(/There is no bucket with this name/)).toBeInTheDocument();
  },
};
