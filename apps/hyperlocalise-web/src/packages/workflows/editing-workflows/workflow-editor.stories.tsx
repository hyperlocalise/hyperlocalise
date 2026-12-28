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
import { expect, fn, userEvent, waitFor } from "storybook/test";

import { Box } from "@/components/ui/layout/box";
import { Text } from "@/components/ui/typography";
import { visualWorkflowDemoDraft } from "@/lib/visual-workflows/fixtures/demo-draft";

import { WorkflowEditor } from "./workflow-editor";

const meta = {
  title: "Packages/Workflows/Editing workflows/Workflow editor",
  parameters: { layout: "fullscreen" },
  decorators: [
    (Story) => (
      <main className="flex h-screen flex-col">
        <Story />
      </main>
    ),
  ],
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const onSave = fn();

/** The app connects the settings panel, which this story leaves out. */
function settingsPlaceholder() {
  return (
    <Box padding="2u">
      <Text>The settings of the selected step go here.</Text>
    </Box>
  );
}

/** A workflow that isn't connected to a workspace, so its tests run on the page. */
export const Editor: Story = {
  render: () => (
    <WorkflowEditor
      initialName={visualWorkflowDemoDraft.name}
      initialNodes={visualWorkflowDemoDraft.nodes}
      initialEdges={visualWorkflowDemoDraft.edges}
      onSave={onSave}
      renderStepSettings={settingsPlaceholder}
    />
  ),
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(onSave).toHaveBeenCalledWith(
        expect.objectContaining({ name: visualWorkflowDemoDraft.name }),
        expect.anything(),
      ),
    );
  },
};

/** Nothing on the canvas yet, with the steps to start from beside it. */
export const EmptyEditor: Story = {
  render: () => <WorkflowEditor renderStepSettings={settingsPlaceholder} />,
};
