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
import { expect, fn, screen, waitFor, within } from "storybook/test";

import {
  hyperlabAudienceUsage,
  hyperlabNoUsage,
} from "@/packages/hyperlab/showing-pages/hyperlab.fixture";
import { renderNamedLink } from "@/packages/hyperlab/showing-pages/loaded.fixture";

import { DeleteSharedItem } from "./delete-shared-item";

const meta = {
  title: "Packages/Hyperlab/Tracking usage/DeleteSharedItem",
  component: DeleteSharedItem,
  tags: ["autodocs"],
  args: {
    kind: "audience",
    name: "Paid plans",
    usage: hyperlabNoUsage,
    renderExperimentLink: renderNamedLink,
    onDelete: fn(async () => {}),
    onUsage: fn(),
    onDeleted: fn(),
  },
} satisfies Meta<typeof DeleteSharedItem>;

export default meta;
type Story = StoryObj<typeof meta>;

export const NotUsed: Story = {
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Delete audience" }));
    const dialog = within(await screen.findByRole("alertdialog", { name: "Delete Paid plans?" }));
    await userEvent.click(dialog.getByRole("button", { name: "Delete audience" }));
    await waitFor(() => expect(args.onDeleted).toHaveBeenCalled());
  },
};

/** An audience that an experiment uses can't be deleted, so the dialog says where it is used. */
export const InUse: Story = {
  args: { name: "Visitors in Japan", usage: hyperlabAudienceUsage, onReview: fn() },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Delete audience" }));
    await expect(await screen.findByText("Visitors in Japan is still in use")).toBeInTheDocument();
    await expect(screen.getByRole("link", { name: "Japan checkout headline" })).toBeInTheDocument();
  },
};

export const CouldNotDelete: Story = {
  args: {
    onDelete: fn(async () => {
      throw new Error("offline");
    }),
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Delete audience" }));
    const dialog = within(await screen.findByRole("alertdialog"));
    await userEvent.click(dialog.getByRole("button", { name: "Delete audience" }));
    await expect(await dialog.findByText("Couldn't delete Paid plans")).toBeInTheDocument();
  },
};
