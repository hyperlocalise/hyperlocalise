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
import type { ComponentProps } from "react";
import { expect, fn, userEvent } from "storybook/test";

import { createDefaultConfig } from "@/lib/visual-workflows/catalog/node-catalog";
import type { VisualCatalogType, VisualWorkflowRfNode } from "@/lib/visual-workflows/schema/types";

import { WorkflowIssueList, WorkflowSetupChecklist } from "./issue-list";
import { WorkflowUnfinishedTestNotice } from "./unfinished-test-notice";

function node(id: string, type: VisualCatalogType): VisualWorkflowRfNode {
  return {
    id,
    type,
    position: { x: 0, y: 0 },
    data: { catalogType: type, config: createDefaultConfig(type), runStatus: "idle" },
  };
}

const NODES = [node("request", "action.http"), node("notify", "action.notify_slack")];

const ISSUES: ComponentProps<typeof WorkflowIssueList>["issues"] = [
  { code: "invalid_node_config", nodeId: "notify", field: "channelId", reason: "required" },
  { code: "invalid_node_config", nodeId: "request", reason: "literal_credential" },
  { code: "missing_trigger" },
];

const onSelectNode = fn();

const meta = {
  title: "Packages/Workflows/Checking workflows/Problems",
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

/** What must be fixed before the workflow can be saved, one step after the other. */
export const Problems: Story = {
  render: () => <WorkflowIssueList issues={ISSUES} nodes={NODES} onSelectNode={onSelectNode} />,
};

/** What a new workflow still needs. Choosing a line opens the step. */
export const StillToSetUp: Story = {
  render: () => (
    <WorkflowSetupChecklist issues={ISSUES} nodes={NODES} onSelectNode={onSelectNode} />
  ),
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getAllByRole("button")[0]!);
    await expect(onSelectNode).toHaveBeenCalled();
  },
};

/** A test run that stopped and waits for someone. */
export const TestNeedsAttention: Story = {
  render: () => (
    <WorkflowUnfinishedTestNotice
      status="needs_attention"
      onShowRun={() => {}}
      onDismiss={() => {}}
    />
  ),
};

export const TestCancelled: Story = {
  render: () => <WorkflowUnfinishedTestNotice status="cancelled" onDismiss={() => {}} />,
};
