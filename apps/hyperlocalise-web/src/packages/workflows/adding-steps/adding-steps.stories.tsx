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
import { expect, fn, screen, userEvent } from "storybook/test";

import { StepContextPicker } from "./step-context-picker";
import { StepPicker } from "./step-picker";

const meta = {
  title: "Packages/Workflows/Adding steps",
  decorators: [
    (Story) => (
      <main className="max-w-md p-6">
        <Story />
      </main>
    ),
  ],
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const onPick = fn();

/** Every step there is, in groups. A row can also be dragged onto the canvas. */
export const Picker: Story = {
  render: () => <StepPicker disableTriggers={false} onPick={onPick} />,
  play: async ({ canvas }) => {
    await userEvent.type(canvas.getByRole("searchbox"), "slack");
    await userEvent.click(canvas.getByRole("button", { name: /Slack/ }));
    await expect(onPick).toHaveBeenCalledWith("action.notify_slack");
  },
};

/** Without a connected TMS, its steps are there with a note, and people can add them already. */
export const TmsNotConnected: Story = {
  render: () => <StepPicker disableTriggers={false} missesTms onPick={onPick} />,
  play: async ({ canvas }) => {
    await expect(canvas.getAllByText("Needs a Crowdin connection")).toHaveLength(3);
    await expect(canvas.getAllByText("Needs a TMS connection")).toHaveLength(3);
    await userEvent.type(canvas.getByRole("searchbox"), "tms job");
    await userEvent.click(canvas.getByRole("button", { name: /^TMS job/ }));
    await expect(onPick).toHaveBeenCalledWith("action.tms_create_job");
  },
};

/** A workflow has one trigger, so with one already there the others can't be picked. */
export const TriggerAlreadyThere: Story = {
  render: () => <StepPicker disableTriggers onPick={onPick} />,
};

/** Opens where the canvas was right-clicked or a wire was dropped. */
export const AtThePointer: Story = {
  render: () => (
    <StepContextPicker
      state={{ client: { x: 120, y: 80 }, intent: { position: { x: 0, y: 0 } } }}
      hasTrigger
      onPick={onPick}
      onClose={() => {}}
    />
  ),
  play: async () => {
    await expect(await screen.findByRole("dialog")).toBeVisible();
  },
};
