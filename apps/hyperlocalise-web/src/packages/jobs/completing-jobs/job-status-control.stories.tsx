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
import { CheckCircleIcon, CircleDashedIcon, ProhibitIcon } from "@phosphor-icons/react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, screen, userEvent, waitFor, within } from "storybook/test";

import { JobStatusControl } from "./job-status-control";

const markDone = fn();

const meta = {
  title: "Packages/Jobs/Completing jobs/Status menu",
  component: JobStatusControl,
  tags: ["autodocs"],
  args: {
    statusLabel: "To do",
    disabled: false,
    icon: <CircleDashedIcon aria-hidden />,
    actions: [
      { id: "mark-done", icon: CheckCircleIcon, label: "Mark done", onSelect: markDone },
      { id: "cancel", icon: ProhibitIcon, label: "Cancel job", destructive: true, onSelect: fn() },
    ],
  },
} satisfies Meta<typeof JobStatusControl>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The status opens the ways to change it. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole("button"));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Mark done" }));
    await expect(markDone).toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
  },
};

/** While a change is on its way. */
export const Disabled: Story = { args: { disabled: true } };
