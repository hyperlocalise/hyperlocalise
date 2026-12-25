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

import { Button } from "@/components/ui/button";

import {
  CancelJobDialog,
  JobStatusChange,
  MarkJobFailedDialog,
  MarkTaskDoneDialog,
  ReopenTaskDialog,
  type UntranslatedLinkRenderer,
} from "./job-status-dialogs";

const toDo = { status: "waiting_for_review", label: "To do" } as const;
const done = { status: "succeeded", label: "Done" } as const;
const cancelled = { status: "cancelled", label: "Cancelled" } as const;

const renderUntranslatedLink: UntranslatedLinkRenderer = ({ kind, children }) => {
  const href = "/org/acme/editor?queueFilter=untranslated";
  return kind === "button" ? (
    <Button autoFocus render={<a href={href} />}>
      {children}
    </Button>
  ) : (
    <a href={href} className="w-fit font-medium underline underline-offset-4">
      {children}
    </a>
  );
};

const markDone = fn();
const cancelJob = fn();
const confirm = fn();

const cancelChange = { from: toDo, to: cancelled };

const dialog = {
  open: true,
  onOpenChange: () => {},
  name: "Proofread the checkout",
  pending: false,
};

/** What a manager or a translator is asked before a job changes its status. */
const meta = {
  title: "Packages/Jobs/Completing jobs/Status dialogs",
  component: JobStatusChange,
  args: { name: dialog.name, from: toDo, to: done },
} satisfies Meta<typeof JobStatusChange>;

export default meta;
type Story = StoryObj<typeof meta>;

const markDoneProps = {
  ...dialog,
  change: { from: toDo, to: done },
  block: null,
  canCompleteUntranslated: false,
  renderUntranslatedLink,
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

/** Without an editor to go to, a translator still can't finish the task. */
export const UntranslatedWithoutEditor: Story = {
  render: () => (
    <MarkTaskDoneDialog
      {...markDoneProps}
      renderUntranslatedLink={null}
      block={{ kind: "untranslated", count: 12 }}
    />
  ),
  play: async () => {
    const panel = within(await screen.findByRole("alertdialog"));
    await expect(panel.getByRole("button", { name: "Keep open" })).toBeInTheDocument();
    await expect(panel.queryByRole("button", { name: "Complete anyway" })).toBeNull();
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
  render: () => (
    <CancelJobDialog {...dialog} change={cancelChange} laterCount={0} onCancelJob={cancelJob} />
  ),
};

const longName =
  "Proofread the Donaudampfschifffahrtsgesellschaft campaign, second round, after legal review of all footnotes and the small print";

export const CancelWithLaterTasks: Story = {
  render: () => (
    <CancelJobDialog
      {...dialog}
      change={cancelChange}
      name={longName}
      laterCount={2}
      onCancelJob={cancelJob}
    />
  ),
  play: async () => {
    const panel = within(await screen.findByRole("alertdialog"));
    await expect(panel.getByText("They keep waiting and don't open.")).toBeInTheDocument();
    await userEvent.click(panel.getByRole("checkbox", { name: /Also cancel the 2 tasks/ }));
    await userEvent.click(panel.getByRole("button", { name: "Cancel all" }));
    await expect(cancelJob).toHaveBeenLastCalledWith({ cascade: true });
  },
};

export const MarkFailed: Story = {
  render: () => (
    <MarkJobFailedDialog
      {...dialog}
      change={{
        from: { status: "running", label: "Running" },
        to: { status: "failed", label: "Failed" },
      }}
      onConfirm={confirm}
    />
  ),
  play: async () => {
    confirm.mockClear();
    await userEvent.click(await screen.findByRole("button", { name: "Mark failed" }));
    await expect(confirm).toHaveBeenCalledOnce();
  },
};

export const Reopen: Story = {
  render: () => (
    <ReopenTaskDialog
      {...dialog}
      name={longName}
      change={{ from: done, to: toDo }}
      error="A step after this task is already finished or cancelled, so the task can't be reopened."
      onConfirm={confirm}
    />
  ),
};
