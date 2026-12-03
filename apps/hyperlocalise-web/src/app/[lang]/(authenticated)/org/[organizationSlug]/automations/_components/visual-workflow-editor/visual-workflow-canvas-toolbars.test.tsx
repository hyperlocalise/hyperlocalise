// @vitest-environment happy-dom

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
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  Position,
  ReactFlow,
  ReactFlowProvider,
  type Edge,
  type Node,
  type NodeProps,
} from "@xyflow/react";
import { IntlProvider } from "react-intl";
import { describe, expect, it, vi } from "vite-plus/test";

import { TooltipProvider } from "@/components/ui/tooltip";

import { VisualWorkflowCanvasActionsProvider } from "./visual-workflow-canvas-actions";
import { VisualWorkflowStepToolbar } from "./visual-workflow-canvas-toolbars";
import { VisualWorkflowInsertEdge } from "./visual-workflow-insert-edge";

function Step({ id }: NodeProps) {
  return (
    <div style={{ width: 100, height: 40 }}>
      <VisualWorkflowStepToolbar nodeId={id} />
    </div>
  );
}

const NODE_TYPES = { step: Step };
const EDGE_TYPES = { insertable: VisualWorkflowInsertEdge };

function node(id: string, selected = false): Node {
  return { id, type: "step", position: { x: 0, y: 0 }, data: {}, selected };
}

function renderCanvas({
  nodes,
  edges = [],
  onDuplicateNode,
  onBeforeDelete = vi.fn(async () => false),
}: {
  nodes: Node[];
  edges?: Edge[];
  onDuplicateNode?: (nodeId: string) => void;
  onBeforeDelete?: (elements: { nodes: Node[]; edges: Edge[] }) => Promise<boolean>;
}) {
  render(
    <IntlProvider locale="en" messages={{}}>
      <TooltipProvider>
        <VisualWorkflowCanvasActionsProvider
          onAddFromNode={() => {}}
          onDuplicateNode={onDuplicateNode}
        >
          <ReactFlowProvider>
            <div style={{ width: 800, height: 600 }}>
              <ReactFlow
                nodes={nodes}
                edges={edges}
                nodeTypes={NODE_TYPES}
                edgeTypes={EDGE_TYPES}
                onBeforeDelete={onBeforeDelete}
              />
            </div>
          </ReactFlowProvider>
        </VisualWorkflowCanvasActionsProvider>
      </TooltipProvider>
    </IntlProvider>,
  );
  return { onBeforeDelete };
}

describe("VisualWorkflowStepToolbar", () => {
  it("duplicates the only selected step", async () => {
    const onDuplicateNode = vi.fn();
    renderCanvas({ nodes: [node("http", true), node("slack")], onDuplicateNode });

    await userEvent.click(await screen.findByRole("button", { name: "Duplicate step" }));

    expect(onDuplicateNode).toHaveBeenCalledWith("http");
  });

  it("deletes the step through the canvas's delete", async () => {
    const { onBeforeDelete } = renderCanvas({
      nodes: [node("http", true)],
      onDuplicateNode: vi.fn(),
    });

    await userEvent.click(await screen.findByRole("button", { name: "Delete step" }));

    await waitFor(() =>
      expect(onBeforeDelete).toHaveBeenCalledWith(
        expect.objectContaining({ nodes: [expect.objectContaining({ id: "http" })] }),
      ),
    );
  });

  it("shows nothing while several steps are selected", () => {
    renderCanvas({ nodes: [node("http", true), node("slack", true)], onDuplicateNode: vi.fn() });

    expect(screen.queryByRole("toolbar", { name: "Step actions" })).toBeNull();
  });

  it("shows nothing on a canvas that cannot duplicate", () => {
    renderCanvas({ nodes: [node("http", true)] });

    expect(screen.queryByRole("toolbar", { name: "Step actions" })).toBeNull();
  });
});

describe("VisualWorkflowWireToolbar", () => {
  const wire = (data: Edge["data"]): Edge => ({
    id: "wire",
    source: "a",
    target: "b",
    type: "insertable",
    selected: true,
    data,
  });
  // The test DOM measures nothing, so the steps carry their size and handles for the wire to draw.
  const measured = (id: string, x: number): Node => ({
    ...node(id),
    position: { x, y: 0 },
    width: 100,
    height: 40,
    handles: [
      { type: "source", position: Position.Right, x: 100, y: 20, width: 1, height: 1 },
      { type: "target", position: Position.Left, x: 0, y: 20, width: 1, height: 1 },
    ],
  });
  const endpoints = [measured("a", 0), measured("b", 300)];

  it("removes the selected wire through the canvas's delete", async () => {
    const { onBeforeDelete } = renderCanvas({
      nodes: endpoints,
      edges: [wire({ kind: "execution" })],
    });

    await userEvent.click(await screen.findByRole("button", { name: "Remove wire" }));

    await waitFor(() =>
      expect(onBeforeDelete).toHaveBeenCalledWith(
        expect.objectContaining({ edges: [expect.objectContaining({ id: "wire" })] }),
      ),
    );
  });

  it("shows nothing on a reference line", async () => {
    renderCanvas({
      nodes: endpoints,
      edges: [wire({ kind: "reference" })],
    });

    // The line itself is drawn, so the missing toolbar is not just an undrawn wire.
    await waitFor(() => expect(document.querySelector(".react-flow__edge")).not.toBeNull());
    expect(screen.queryByRole("button", { name: "Remove wire" })).toBeNull();
  });

  it("shows nothing while several wires are selected", async () => {
    renderCanvas({
      nodes: [...endpoints, measured("c", 600)],
      edges: [
        wire({ kind: "execution" }),
        { ...wire({ kind: "execution" }), id: "wire-2", source: "b", target: "c" },
      ],
    });

    await waitFor(() => expect(document.querySelectorAll(".react-flow__edge")).toHaveLength(2));
    expect(screen.queryByRole("button", { name: "Remove wire" })).toBeNull();
  });

  it("leaves a selected step and wire to the step's toolbar", async () => {
    renderCanvas({
      nodes: [{ ...endpoints[0]!, selected: true }, endpoints[1]!],
      edges: [wire({ kind: "execution" })],
      onDuplicateNode: vi.fn(),
    });

    expect(await screen.findByRole("toolbar", { name: "Step actions" })).not.toBeNull();
    expect(screen.queryByRole("button", { name: "Remove wire" })).toBeNull();
  });
});
