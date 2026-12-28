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
import { useState } from "react";
import { expect, fn, userEvent } from "storybook/test";

import { Text } from "@/components/ui/typography";

import { WorkflowEditorPanel } from "./editor-panel";
import { WorkflowUndoRedoButtons, type WorkflowUndoStep } from "./undo-buttons";
import { WorkflowHeader } from "./workflow-header";

const GRAPH = { name: "Weekly digest", nodes: [], edges: [] };

function step(kind: WorkflowUndoStep["description"]["kind"]): WorkflowUndoStep {
  return {
    id: 1,
    origin: "user",
    before: GRAPH,
    after: GRAPH,
    description: { kind, nodeIds: ["notify"] },
    createdAt: 0,
    updatedAt: 0,
    sealed: true,
  };
}

const meta = {
  title: "Packages/Workflows/Editing workflows",
  parameters: { layout: "fullscreen" },
  decorators: [
    (Story) => (
      <main className="flex min-h-80 flex-col">
        <Story />
      </main>
    ),
  ],
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const onSave = fn();

function HeaderStory() {
  const [name, setName] = useState("Weekly digest");
  const [active, setActive] = useState(false);
  return (
    <WorkflowHeader
      name={name}
      onNameChange={setName}
      copied={false}
      onExport={() => {}}
      onCopy={() => {}}
      onSave={onSave}
      onDelete={() => {}}
      workflowStatus={active ? "active" : "draft"}
      onStatusChange={setActive}
      undoRedo={
        <WorkflowUndoRedoButtons
          canUndo
          canRedo={false}
          undoStep={step("add")}
          redoStep={null}
          onUndo={() => {}}
          onRedo={() => {}}
        />
      }
    />
  );
}

export const Header: Story = {
  render: () => <HeaderStory />,
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("switch"));
    await expect(canvas.getByRole("switch")).toBeChecked();
    await userEvent.click(canvas.getByRole("button", { name: "Save" }));
    await expect(onSave).toHaveBeenCalled();
  },
};

/** An example that can be looked at but not saved. */
export const PreviewHeader: Story = {
  render: () => (
    <WorkflowHeader
      name="Weekly digest"
      onNameChange={() => {}}
      copied={false}
      onExport={() => {}}
      onCopy={() => {}}
      previewMode
    />
  ),
};

/** The panel beside the canvas. On a phone it opens over the canvas. */
export const SidePanel: Story = {
  render: () => (
    <WorkflowEditorPanel open={false} onClose={() => {}} onOpenPicker={() => {}}>
      <Text>The settings of the selected step go here.</Text>
    </WorkflowEditorPanel>
  ),
};
