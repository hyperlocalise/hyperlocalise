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
import { useEdgesState, useNodesState } from "@xyflow/react";
import { expect, fn, userEvent } from "storybook/test";

import { visualWorkflowDemoDraft } from "@/lib/visual-workflows/fixtures/demo-draft";
import type {
  VisualWorkflowRfEdge,
  VisualWorkflowRfNode,
} from "@/lib/visual-workflows/schema/types";

import { WorkflowCanvas } from "./canvas";
import { WorkflowCanvasActionsProvider } from "./canvas-actions";

const onAddFirstStep = fn();

function CanvasStory({
  nodes: firstNodes,
  edges: firstEdges,
  issueNodeIds,
}: {
  nodes: VisualWorkflowRfNode[];
  edges: VisualWorkflowRfEdge[];
  issueNodeIds?: ReadonlySet<string>;
}) {
  const [nodes, , onNodesChange] = useNodesState(firstNodes);
  const [edges, , onEdgesChange] = useEdgesState(firstEdges);
  return (
    <WorkflowCanvasActionsProvider onAddFromNode={() => {}} issueNodeIds={issueNodeIds}>
      <WorkflowCanvas
        nodes={nodes}
        edges={edges}
        isRunning={false}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={() => {}}
        onReconnect={() => {}}
        onSelectionChange={() => {}}
        onAddFirstStep={onAddFirstStep}
        onLoadSample={() => {}}
        onTestWorkflow={() => {}}
      />
    </WorkflowCanvasActionsProvider>
  );
}

const meta = {
  title: "Packages/Workflows/Arranging steps",
  parameters: { layout: "fullscreen" },
  decorators: [
    (Story) => (
      <main className="flex h-[640px] flex-col">
        <Story />
      </main>
    ),
  ],
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const Canvas: Story = {
  render: () => (
    <CanvasStory nodes={visualWorkflowDemoDraft.nodes} edges={visualWorkflowDemoDraft.edges} />
  ),
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("AI Agent")).toBeVisible();
  },
};

/** The step a problem is about is marked in red. */
export const StepWithAProblem: Story = {
  render: () => (
    <CanvasStory
      nodes={visualWorkflowDemoDraft.nodes}
      edges={visualWorkflowDemoDraft.edges}
      issueNodeIds={new Set(["http"])}
    />
  ),
};

/** Without steps the canvas offers the first one. */
export const Empty: Story = {
  render: () => <CanvasStory nodes={[]} edges={[]} />,
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole("button", { name: /first step/i }));
    await expect(onAddFirstStep).toHaveBeenCalled();
  },
};
