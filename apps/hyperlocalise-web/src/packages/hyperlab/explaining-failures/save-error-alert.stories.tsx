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

import { HyperlabRequestError } from "./request-error";

import { SaveErrorAlert } from "./save-error-alert";

const meta = {
  title: "Packages/Hyperlab/Explaining failures/SaveErrorAlert",
  component: SaveErrorAlert,
  tags: ["autodocs"],
  args: {
    error: new HyperlabRequestError("The end is before the start.", 400, "invalid_schedule", null),
  },
} satisfies Meta<typeof SaveErrorAlert>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The server says why it refused. */
export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("alert")).toHaveTextContent("The end is before the start.");
  },
};

/** No reason to show, so the person can only try again. */
export const ServerDown: Story = {
  args: { error: new HyperlabRequestError("internal_error", 500, null, null) },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("alert")).not.toHaveTextContent("internal_error");
  },
};
