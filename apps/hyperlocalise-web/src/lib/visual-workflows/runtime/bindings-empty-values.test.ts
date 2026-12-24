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
import { describe, expect, it } from "vite-plus/test";

import type { CanonicalVisualWorkflowNode } from "../schema/types";
import { resolveWorkflowNodeInputs } from "./bindings";
import { createVisualWorkflowExecutionContext } from "./context";
import { executeLogicVisualWorkflowNode } from "./execute-logic-node";

const context = createVisualWorkflowExecutionContext({
  triggerInput: { empty: "", nothing: null },
});

function runStep(config: Record<string, unknown>) {
  const node = { id: "step", type: config.kind, config } as CanonicalVisualWorkflowNode;
  return executeLogicVisualWorkflowNode({
    node: resolveWorkflowNodeInputs(node, context),
    context,
    inputsResolved: true,
  });
}

const switchOn = (expression: string) => ({
  kind: "logic.switch",
  expression,
  cases: [{ id: "legal", value: "legal" }],
});

describe("steps that decide on an empty value", () => {
  it.each(["{{ trigger.empty }}", "{{ trigger.nothing }}"])("takes a default for %s", (value) => {
    expect(runStep(switchOn(value))).toMatchObject({ ok: true, switchCase: "default" });
    expect(runStep({ kind: "logic.if", condition: value })).toMatchObject({
      ok: true,
      branchResult: false,
    });
    expect(runStep({ kind: "logic.json_parse", text: value })).toMatchObject({
      ok: true,
      output: { error: { code: "invalid_json_syntax" } },
    });
  });

  it("still stops for a value that is not there, and for a setting left empty", () => {
    expect(() => runStep(switchOn("{{ trigger.missing }}"))).toThrow("missing_workflow_input");
    expect(() => runStep(switchOn(""))).toThrow("missing_workflow_input");
  });
});
