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
import { expect, fn, screen, userEvent, waitFor, within } from "storybook/test";

import { UndoJobButton } from "./undo-job-button";

const meta = {
  title: "Packages/Jobs/Following jobs/Undo a job",
  component: UndoJobButton,
  parameters: { layout: "padded" },
  args: {
    job: { translationCount: 340, undoableCount: 340, tooLarge: false },
    onUndo: fn(),
  },
} satisfies Meta<typeof UndoJobButton>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas, args }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Undo 340 translations" }));
    const dialog = within(await screen.findByRole("alertdialog"));
    await expect(args.onUndo).not.toHaveBeenCalled();
    await userEvent.click(dialog.getByRole("button", { name: "Undo translations" }));
    await expect(args.onUndo).toHaveBeenCalledOnce();
  },
};

/** What people changed after the job stays, and the question says how much that is. */
export const SomeChangedSince: Story = {
  args: { job: { translationCount: 340, undoableCount: 337, tooLarge: false } },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Undo 337 translations" }));
    await waitFor(() =>
      expect(
        screen.getByText("3 translations were changed after the job and stay as they are."),
      ).toBeVisible(),
    );
  },
};

export const TooLarge: Story = {
  args: { job: { translationCount: 1000, undoableCount: 1000, tooLarge: true } },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Undo translations" }));
    const dialog = await screen.findByRole("alertdialog");
    await waitFor(() => expect(dialog).toHaveTextContent("more than 1,000 translations"));
    await expect(within(dialog).queryByRole("button", { name: "Undo translations" })).toBeNull();
  },
};

export const Undoing: Story = { args: { pending: true } };

/** Everything was changed since, or undone already. */
export const NothingLeft: Story = {
  args: { job: { translationCount: 340, undoableCount: 0, tooLarge: false } },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole("button")).toBeNull();
  },
};
