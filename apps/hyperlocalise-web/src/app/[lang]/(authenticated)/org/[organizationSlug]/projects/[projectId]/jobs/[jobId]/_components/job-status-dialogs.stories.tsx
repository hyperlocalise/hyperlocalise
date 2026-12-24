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

import { CancelJobDialog, JobStatusChange, MarkTaskDoneDialog } from "./job-status-dialogs";

const task = {
  kind: "proofread",
  status: "waiting_for_review",
  assigneeType: "user",
  ownerUserId: "user_ana",
  inputPayload: { metadata: { workflowTaskStep: "proofread" } },
} as const;

const markDone = fn();
const cancelJob = fn();

const dialog = {
  open: true,
  onOpenChange: () => {},
  name: "Proofread the checkout",
  job: task,
  pending: false,
};

/** What a manager or a translator is asked before a job changes its status. */
const meta = {
  title: "App/Project/Jobs/Status dialogs",
  component: JobStatusChange,
  parameters: { nextjs: { appDirectory: true } },
  args: { name: dialog.name, job: task, to: "succeeded" },
} satisfies Meta<typeof JobStatusChange>;

export default meta;
type Story = StoryObj<typeof meta>;

const markDoneProps = {
  ...dialog,
  block: null,
  canCompleteUntranslated: false,
  untranslatedHref: "/org/acme/editor?queueFilter=untranslated",
  onMarkDone: markDone,
};

export const MarkDone: Story = {
  render: () => <MarkTaskDoneDialog {...markDoneProps} />,
  play: async () => {
    await expect(await screen.findByText("Proofread the checkout")).toBeInTheDocument();
  },
};

export const OpenQueries: Story = {
  render: () => <MarkTaskDoneDialog {...markDoneProps} block={{ kind: "openQueries", count: 3 }} />,
  play: async () => {
    await userEvent.click(await screen.findByRole("button", { name: "Mark done anyway" }));
    await expect(markDone).toHaveBeenLastCalledWith({ kind: "openQueries", count: 3 });
  },
};

/** A translator has to translate the strings first, so the way there takes the button's place. */
export const Untranslated: Story = {
  render: () => (
    <MarkTaskDoneDialog {...markDoneProps} block={{ kind: "untranslated", count: 12 }} />
  ),
  play: async () => {
    await expect(
      await screen.findByRole("link", { name: "Show untranslated strings" }),
    ).toHaveAttribute("href", "/org/acme/editor?queueFilter=untranslated");
    await expect(screen.queryByRole("button", { name: "Complete anyway" })).toBeNull();
  },
};

export const UntranslatedForManager: Story = {
  render: () => (
    <MarkTaskDoneDialog
      {...markDoneProps}
      canCompleteUntranslated
      block={{ kind: "untranslated", count: 1284 }}
    />
  ),
};

export const Cancel: Story = {
  render: () => <CancelJobDialog {...dialog} laterCount={0} onCancelJob={cancelJob} />,
};

const longName =
  "Proofread the Donaudampfschifffahrtsgesellschaft campaign, second round, after legal review of all footnotes and the small print";

export const CancelWithLaterTasks: Story = {
  render: () => (
    <CancelJobDialog {...dialog} name={longName} laterCount={2} onCancelJob={cancelJob} />
  ),
  play: async () => {
    const panel = within(await screen.findByRole("alertdialog"));
    await expect(panel.getByText("They keep waiting and don't open.")).toBeInTheDocument();
    await userEvent.click(panel.getByRole("checkbox", { name: /Also cancel the 2 tasks/ }));
    await userEvent.click(panel.getByRole("button", { name: "Cancel all" }));
    await expect(cancelJob).toHaveBeenLastCalledWith({ cascade: true });
  },
};
