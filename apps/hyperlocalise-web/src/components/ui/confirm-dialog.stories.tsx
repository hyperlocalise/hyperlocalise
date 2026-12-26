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
import * as React from "react";
import { TrashIcon } from "@phosphor-icons/react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, screen, userEvent, waitFor } from "storybook/test";

import { Button } from "./button";
import { ConfirmDialog } from "./confirm-dialog";

const meta = {
  title: "UI/Confirm Dialog",
  component: ConfirmDialog,
  tags: ["autodocs"],
  args: {
    trigger: <Button variant="outline">Delete</Button>,
    title: "Delete this glossary?",
    description: "This deletes “Brand terms” and its 240 concepts. You can’t undo this.",
    confirmLabel: "Delete glossary",
    cancelLabel: "Cancel",
    icon: TrashIcon,
    destructive: true,
    onConfirm: fn(),
    onOpenChange: fn(),
    pending: false,
    confirmDisabled: false,
  },
  argTypes: {
    title: { control: "text" },
    description: { control: "text" },
    confirmLabel: { control: "text" },
    cancelLabel: { control: "text" },
    error: { control: "text" },
    icon: { control: false },
    open: { control: false },
    trigger: { control: false },
  },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button"));
    const dialog = await screen.findByRole("alertdialog");
    await waitFor(() => expect(dialog).toBeVisible());
  },
} satisfies Meta<typeof ConfirmDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * For something that can't be undone. Name what is lost in `description`, and repeat the verb and
 * the thing in `confirmLabel`.
 */
export const Default: Story = {};

/** Without `destructive`, for a step that is safe but affects other people. */
export const Neutral: Story = {
  args: {
    trigger: <Button variant="outline">Reopen</Button>,
    title: "Reopen this task?",
    description: "The people assigned to it can edit it again.",
    confirmLabel: "Reopen task",
    icon: undefined,
    destructive: false,
  },
};

/** While `pending`, the dialog can't be closed, so on the documentation page it would stay open. */
/** Something is unfinished, and the action is still possible. */
export const Warning: Story = {
  args: { warning: "3 queries are still open. Answer them first, or go on anyway." },
};

export const Pending: Story = {
  tags: ["!autodocs"],
  args: { open: true, pending: true },
  play: () => {},
};

export const PendingWithoutIcon: Story = {
  tags: ["!autodocs"],
  args: { open: true, pending: true, icon: undefined },
  play: () => {},
};

/** Keep the dialog open when the action fails, and say so in `error`. */
export const Failed: Story = {
  args: { error: "The glossary couldn’t be deleted. Try again." },
};

function FailsOnce() {
  const [open, setOpen] = React.useState(false);
  const [state, setState] = React.useState<"idle" | "pending" | "failed">("idle");
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={setOpen}
      trigger={<Button variant="outline">Delete</Button>}
      title="Delete this glossary?"
      description="You can’t undo this."
      confirmLabel="Delete glossary"
      cancelLabel="Cancel"
      icon={TrashIcon}
      destructive
      pending={state === "pending"}
      error={state === "failed" ? "The glossary couldn’t be deleted. Try again." : null}
      onConfirm={() => {
        if (state === "failed") {
          setOpen(false);
          return;
        }
        setState("pending");
        setTimeout(() => setState("failed"), 600);
      }}
    />
  );
}

/** Set `pending` while the action runs. Here it fails once, and the next try closes the dialog. */
export const FailsThenWorks: Story = {
  render: () => <FailsOnce />,
  play: async () => {
    const trigger = screen.getByRole("button", { name: "Delete" });
    await userEvent.click(trigger);
    const confirm = await screen.findByRole("button", { name: "Delete glossary" });
    await userEvent.click(confirm);
    await expect(confirm).toHaveAttribute("aria-busy", "true");
    await screen.findByRole("alert");
    await expect(confirm).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    await waitFor(() => expect(trigger).toHaveFocus());
  },
};
