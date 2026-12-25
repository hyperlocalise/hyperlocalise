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
import { useState, type ComponentProps } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, screen, userEvent, within } from "storybook/test";

import { Row } from "@/components/ui/layout/row";

import { TaskAnswerActions } from "./task-answer-actions";

/** Keeps the dialog and the reason, as the job page does. */
function TaskAnswerActionsDemo(props: ComponentProps<typeof TaskAnswerActions>) {
  const [declining, setDeclining] = useState(props.declining);
  const [reason, setReason] = useState(props.reason);
  return (
    <Row spacing="1u">
      <TaskAnswerActions
        {...props}
        declining={declining}
        onDecliningChange={setDeclining}
        reason={reason}
        onReasonChange={setReason}
      />
    </Row>
  );
}

const meta = {
  title: "Packages/Jobs/Completing jobs/Accept or decline",
  component: TaskAnswerActions,
  tags: ["autodocs"],
  args: {
    state: "offered",
    disabled: false,
    pending: false,
    onAccept: fn(),
    declining: false,
    onDecliningChange: fn(),
    reason: "",
    onReasonChange: fn(),
    declineFailed: false,
    onDecline: fn(),
  },
  render: (args) => <TaskAnswerActionsDemo {...args} />,
} satisfies Meta<typeof TaskAnswerActions>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Offered: Story = {
  play: async ({ canvasElement, args }) => {
    await userEvent.click(within(canvasElement).getByRole("button", { name: "Accept" }));
    await expect(args.onAccept).toHaveBeenCalled();
  },
};

/** A task the reader could claim has nothing to accept yet. */
export const Available: Story = { args: { state: "available" } };

/** Once accepted, the reader can still give it back. */
export const Accepted: Story = { args: { state: "accepted" } };

export const Declining: Story = {
  args: { declining: true },
  play: async ({ args }) => {
    const dialog = within(await screen.findByRole("dialog"));
    await userEvent.type(dialog.getByRole("textbox"), "On holiday until Monday");
    await userEvent.click(dialog.getByRole("button", { name: "Decline" }));
    await expect(args.onDecline).toHaveBeenCalled();
  },
};

export const CouldNotDecline: Story = {
  args: { declining: true, declineFailed: true, reason: "On holiday until Monday" },
  play: async () => {
    const dialog = within(await screen.findByRole("dialog"));
    await expect(dialog.getByRole("alert")).toHaveTextContent("Couldn't decline this task");
  },
};
