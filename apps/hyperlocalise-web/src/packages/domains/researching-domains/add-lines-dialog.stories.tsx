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
import { expect, fn, screen, waitFor } from "storybook/test";

import { FailureNotice } from "@/components/ui/failure-notice";

import { AddLinesDialog } from "./add-lines-dialog";

const meta = {
  title: "Packages/Domains/Researching domains/Add lines dialog",
  component: AddLinesDialog,
  args: {
    open: true,
    title: "Add keywords",
    description: "Track where this domain ranks for them.",
    label: "Keywords",
    placeholder: "One on each line",
    submitLabel: "Add keywords",
    required: "Enter at least one keyword.",
    countLabel: (count) => `${count} keywords`,
    onOpenChange: fn(),
    onSubmit: fn(),
  },
} satisfies Meta<typeof AddLinesDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Closes once the lines are added. */
export const Default: Story = {
  play: async ({ args, userEvent }) => {
    await userEvent.type(await screen.findByRole("textbox", { name: "Keywords" }), "traduction");
    await userEvent.click(screen.getByRole("button", { name: "Add keywords" }));
    await expect(args.onSubmit).toHaveBeenCalledWith("traduction");
    await waitFor(() => expect(args.onOpenChange).toHaveBeenCalledWith(false));
  },
};

/** Stays open, so what was typed is kept. */
export const Failed: Story = {
  args: { failure: <FailureNotice title="Couldn't add the keywords" /> },
};
