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
import { expect } from "storybook/test";

import { Row } from "@/components/ui/layout/row";

import { AutomationUndoRedoButtons } from "./automation-undo-controls";

const meta = {
  title: "Packages/Automations/Editing automations/Undo buttons",
  component: AutomationUndoRedoButtons,
  tags: ["autodocs"],
  args: {
    canUndo: true,
    canRedo: true,
    undoStep: { description: { kind: "edit", group: "schedule" } },
    redoStep: { description: { kind: "assistant" } },
    onUndo: () => {},
    onRedo: () => {},
  },
  render: (args) => (
    <Row spacing="1u" width="auto">
      <AutomationUndoRedoButtons {...args} />
    </Row>
  ),
} satisfies Meta<typeof AutomationUndoRedoButtons>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Each button's tooltip names the change it takes back or brings back. */
export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("button", { name: "Undo" })).toBeEnabled();
  },
};

export const NothingToUndo: Story = {
  args: { canUndo: false, canRedo: false, undoStep: null, redoStep: null },
};
