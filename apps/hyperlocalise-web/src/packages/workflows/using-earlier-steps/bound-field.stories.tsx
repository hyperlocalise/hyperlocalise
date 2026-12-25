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
import { expect, screen, userEvent } from "storybook/test";

import { Row } from "@/components/ui/layout/row";
import { createDefaultConfig } from "@/lib/visual-workflows/catalog/node-catalog";
import { listUpstreamFields } from "@/lib/visual-workflows/editor/visual-workflow-upstream-fields";
import type { VisualWorkflowRfNode } from "@/lib/visual-workflows/schema/types";

import { PortMark, WorkflowBoundField, type BoundPort } from "./bound-field";
import { WorkflowMessageField } from "./message-field";

function node(id: string, type: VisualWorkflowRfNode["type"]): VisualWorkflowRfNode {
  return {
    id,
    type,
    position: { x: 0, y: 0 },
    data: { catalogType: type, config: createDefaultConfig(type), runStatus: "idle" },
  };
}

const UPLOAD = node("upload", "trigger.source_upload");
const SLACK = node("slack", "action.notify_slack");
const NODES = [UPLOAD, SLACK];

const PORT: BoundPort = {
  id: "message",
  type: "string",
  required: true,
  fields: listUpstreamFields({
    node: SLACK,
    nodes: NODES,
    edges: [{ id: "e", source: "upload", target: "slack" }],
  }),
  stepTitle: () => "Source upload",
  runsBefore: (nodeId) => nodeId === "upload",
  triggerId: "upload",
};

const meta = {
  title: "Packages/Workflows/Using earlier steps/Fields",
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

function TypedStory() {
  const [value, setValue] = useState("Review ");
  return (
    <WorkflowBoundField id="title" label="Title" value={value} onChange={setValue} port={PORT} />
  );
}

/** Text that is typed, with a button that puts in a value of an earlier step. */
export const Typed: Story = {
  render: () => <TypedStory />,
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: /Insert/ }));
    await expect((await screen.findAllByRole("option")).length).toBeGreaterThan(0);
  },
};

/** A wire gives the value, so its source takes the place of the text. */
export const FedByAWire: Story = {
  render: () => (
    <WorkflowBoundField
      id="title"
      label="Title"
      value=""
      onChange={() => {}}
      port={{
        ...PORT,
        source: {
          nodeId: "upload",
          label: "Source upload",
          detail: "file.name",
          removeLabel: "Disconnect Title",
          onRemove: () => {},
        },
      }}
    />
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("button", { name: "Disconnect Title" })).toBeVisible();
  },
};

function MessageStory() {
  const [value, setValue] = useState("New files: ");
  return (
    <WorkflowMessageField
      id="message"
      label="Message"
      value={value}
      onChange={setValue}
      nodes={NODES}
      port={PORT}
    />
  );
}

/** A message can also print a list, one line for each item. */
export const Message: Story = {
  render: () => <MessageStory />,
};

/** The mark of each type of value, filled once something feeds it. */
export const PortMarks: Story = {
  render: () => (
    <Row spacing="1u">
      <PortMark type="string" filled />
      <PortMark type="number" filled />
      <PortMark type="boolean" filled />
      <PortMark type="object" filled />
      <PortMark type="array" filled />
      <PortMark type="string" filled={false} />
    </Row>
  ),
};
