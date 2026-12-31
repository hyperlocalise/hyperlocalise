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
import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, screen, waitFor, within } from "storybook/test";

import { useSelectionResult } from "@/components/ui/selection-result";

import { JobSelectionBar, type JobSelectionConfirm } from "./job-selection-bar";
import { trackedJobs } from "./tracked-jobs.fixture";

type BarProps = Parameters<typeof JobSelectionBar>[0];

const meta = {
  title: "Packages/Jobs/Tracking jobs/Job Selection Bar",
  component: JobSelectionBar,
  tags: ["autodocs"],
  args: {
    count: 3,
    total: 8,
    jobs: trackedJobs.slice(0, 3).map((job) => ({
      id: job.id,
      name: job.name,
      locales: job.locales,
      deletable: job.status !== "running",
    })),
    people: {
      list: [
        { id: "user_mina", name: "Mina Chen", email: "mina@example.com" },
        { id: "user_otto", name: "Otto Berg", email: "otto@example.com" },
      ],
      isLoading: false,
    },
    confirm: null,
    run: null,
    failure: null,
    result: { shown: null, show: fn(), clear: fn() },
    onAction: fn(),
    onConfirmChange: fn(),
    onSelectAll: fn(),
    onClear: fn(),
  },
  render: function JobSelectionBarStory(args) {
    return <StatefulBar {...args} />;
  },
} satisfies Meta<typeof JobSelectionBar>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The app keeps which question is open, so the story does too. */
function StatefulBar(props: BarProps) {
  const [confirm, setConfirm] = useState<JobSelectionConfirm | null>(props.confirm);
  const result = useSelectionResult();
  return (
    <JobSelectionBar {...props} confirm={confirm} onConfirmChange={setConfirm} result={result} />
  );
}

/** Three jobs are selected. */
export const Default: Story = {};

/** The people to choose from load when the list opens. */
export const Assigning: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Assign" }));
    await userEvent.click(await screen.findByRole("option", { name: /Otto Berg/ }));
    await expect(args.onAction).toHaveBeenCalledWith({
      action: "update",
      changes: { assigneeId: "user_otto" },
    });
  },
};

/** A running job can't be deleted, so the question names only the others. */
export const Deleting: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Delete" }));
    const dialog = within(await screen.findByRole("alertdialog"));
    await userEvent.click(dialog.getByRole("button", { name: "Delete 2 jobs" }));
    await expect(args.onAction).toHaveBeenCalledWith({
      action: "delete",
      jobIds: ["job-101", "job-103"],
    });
  },
};

/** Many jobs go in small groups, so the count moves and people can stop. */
export const Updating: Story = {
  args: {
    count: 48,
    total: 60,
    run: { count: 48, progress: { completed: 20, total: 48, onStop: fn() } },
  },
};

/** A day before today warns, and can still be set. */
export const PastDueDate: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Due date" }));
    const field = await screen.findByRole("textbox");
    await userEvent.type(field, "3/15/2020{Enter}");
    const warning = await screen.findByText("The due date, Mar 15, 2020, has already passed.");
    await waitFor(() => expect(warning).toBeVisible());
    await userEvent.click(screen.getByRole("button", { name: "Set due date" }));
    await expect(args.onAction).toHaveBeenCalled();
  },
};
