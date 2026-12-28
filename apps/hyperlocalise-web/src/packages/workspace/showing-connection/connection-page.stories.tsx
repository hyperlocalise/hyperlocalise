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
import { expect, fn } from "storybook/test";

import { ConnectionPage } from "./connection-page";

const meta = {
  title: "App shell/Connection page",
  component: ConnectionPage,
  args: {
    reason: "offline",
    pageName: "Jobs",
    kept: 3,
    inTab: 0,
    statusPageUrl: "https://status.hyperlocalise.com/",
    onTryAgain: fn(),
    onGoBack: fn(),
  },
} satisfies Meta<typeof ConnectionPage>;
export default meta;
type Story = StoryObj<typeof meta>;

/** A page that can't open without internet. It opens by itself later. */
export const Offline: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await expect(canvas.getByRole("heading", { name: "Jobs needs the internet" })).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Back to where I was" }));
    await expect(args.onGoBack).toHaveBeenCalledOnce();
  },
};

/** Our servers don't answer. Nobody has to restart their router. */
export const Outage: Story = {
  args: { reason: "outage", onGoBack: undefined },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("link", { name: "Status page" })).toBeVisible();
  },
};

/** Edits that would be lost with the tab. */
export const OnlyInThisTab: Story = {
  args: { pageName: undefined, kept: 0, inTab: 1 },
};
