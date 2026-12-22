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
  args: {
    open: true,
    title: "Delete this glossary?",
    description: "This deletes “Brand terms” and its 240 concepts. You can’t undo this.",
    confirmLabel: "Delete glossary",
    cancelLabel: "Cancel",
    icon: TrashIcon,
    destructive: true,
    onConfirm: fn(),
    onOpenChange: fn(),
  },
} satisfies Meta<typeof ConfirmDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Destructive: Story = {};

export const Neutral: Story = {
  args: {
    title: "Reopen this task?",
    description: "The people assigned to it can edit it again.",
    confirmLabel: "Reopen task",
    icon: undefined,
    destructive: false,
  },
};

export const Pending: Story = { args: { pending: true } };

export const PendingWithoutIcon: Story = { args: { pending: true, icon: undefined } };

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
