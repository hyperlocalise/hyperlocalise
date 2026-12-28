"use client";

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

import { JobAssigneesField } from "./job-assignees-field";

const meta = {
  title: "Packages/Jobs/Editing jobs/Job Assignees Field",
  component: JobAssigneesField,
  tags: ["autodocs"],
  args: {
    members: [
      { externalUserId: "1", username: "mai", displayName: "Mai Tran", role: "translator" },
      { externalUserId: "2", username: "luis", displayName: "Luis Ortega", role: "proofreader" },
      { externalUserId: "3", username: "sam", displayName: null, role: null },
    ],
    selectedIds: ["1"],
    selectedNames: ["mai"],
    onSave: fn(async () => {}),
  },
} satisfies Meta<typeof JobAssigneesField>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Picking someone saves at once. */
export const Default: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Assignees: Mai Tran" }));
    await userEvent.click(await screen.findByRole("option", { name: /Luis Ortega/ }));
    await waitFor(() => expect(args.onSave).toHaveBeenCalledWith(["1", "2"]));
  },
};

export const Nobody: Story = { args: { selectedIds: [], selectedNames: [] } };

/** Someone who has left the project keeps the name the TMS has for them. */
export const Unmatched: Story = {
  args: { selectedIds: ["1", "9"], selectedNames: ["mai", "former-member"] },
};

export const Loading: Story = { args: { members: undefined, isLoading: true } };

export const NotSaved: Story = {
  args: {
    onSave: fn(async () => {
      throw new Error("Crowdin did not answer.");
    }),
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Assignees: Mai Tran" }));
    await userEvent.click(await screen.findByRole("option", { name: /Luis Ortega/ }));
    await expect(await screen.findByText("Couldn't update assignees")).toBeInTheDocument();
  },
};
