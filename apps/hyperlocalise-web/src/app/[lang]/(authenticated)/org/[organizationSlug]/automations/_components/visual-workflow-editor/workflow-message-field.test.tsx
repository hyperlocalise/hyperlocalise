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
// @vitest-environment happy-dom
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { IntlProvider } from "react-intl";
import { describe, expect, it, vi } from "vite-plus/test";

import { createDefaultConfig } from "@/lib/visual-workflows/catalog/node-catalog";
import { listUpstreamFields } from "@/lib/visual-workflows/editor/visual-workflow-upstream-fields";
import type { VisualWorkflowRfNode } from "@/lib/visual-workflows/schema/types";

import type { BoundPort } from "./workflow-bound-field";
import { WorkflowMessageField } from "./workflow-message-field";

function node(id: string, type: VisualWorkflowRfNode["type"]): VisualWorkflowRfNode {
  return {
    id,
    type,
    position: { x: 0, y: 0 },
    data: { catalogType: type, config: createDefaultConfig(type), runStatus: "idle" },
  };
}

const NODES = [node("upload", "trigger.source_upload"), node("slack", "action.notify_slack")];
const EDGES = [{ id: "e", source: "upload", target: "slack" }];

function port(nodes: readonly VisualWorkflowRfNode[], edges = EDGES): BoundPort {
  return {
    id: "message",
    type: "string",
    required: true,
    fields: listUpstreamFields({ node: nodes.at(-1)!, nodes, edges }),
    stepTitle: (nodeId) => (nodeId === "upload" ? "Source upload" : nodeId),
    runsBefore: (nodeId) => nodeId === "upload",
    triggerId: "upload",
  };
}

function renderField(initial: string, nodes = NODES, edges = EDGES) {
  const onChange = vi.fn();
  const bound = port(nodes, edges);
  function Harness() {
    const [value, setValue] = useState(initial);
    return (
      <WorkflowMessageField
        id="vw-slack-message"
        label="Message"
        value={value}
        nodes={nodes}
        port={bound}
        onChange={(next) => {
          setValue(next);
          onChange(next);
        }}
      />
    );
  }
  const view = render(
    <IntlProvider locale="en" messages={{}}>
      <Harness />
    </IntlProvider>,
  );
  return { onChange, user: userEvent.setup(), view };
}

describe("WorkflowMessageField", () => {
  it("puts in a list block for a list picked from an earlier step", async () => {
    const { onChange, user } = renderField("");

    await user.click(screen.getByRole("button", { name: "Insert a list into Message" }));
    expect(await screen.findByText("Source upload › files")).toBeInTheDocument();
    await user.click(screen.getAllByRole("option", { name: "name" })[0]!);

    await waitFor(() =>
      expect(onChange).toHaveBeenLastCalledWith(
        "{{#each trigger.files limit=10}}\n{{ item.name }}\n{{/each}}",
      ),
    );
  });

  it("shows a list block as pills that say what each part does", async () => {
    const { view } = renderField(
      "Files:\n{{#each trigger.files limit=3}}\n{{ item.name }}\n{{/each}}",
    );

    await waitFor(() =>
      expect(view.container.querySelectorAll('[data-slot="field-pill"]')).toHaveLength(3),
    );
    const pills = [...view.container.querySelectorAll('[data-slot="field-pill"]')];
    expect(pills.map((pill) => pill.textContent)).toEqual([
      "For each of Source upload›files (first 3)",
      "Item›name",
      "End of list",
    ]);
    expect(pills.every((pill) => !pill.hasAttribute("data-broken"))).toBe(true);
  });

  it("offers no list when no earlier step gives one", () => {
    const nodes = [node("manual", "trigger.manual"), node("slack", "action.notify_slack")];
    renderField("", nodes, [{ id: "e", source: "manual", target: "slack" }]);

    expect(screen.queryByRole("button", { name: "Insert a list into Message" })).toBeNull();
    expect(screen.getByRole("button", { name: "Insert a field into Message" })).toBeInTheDocument();
  });
});
