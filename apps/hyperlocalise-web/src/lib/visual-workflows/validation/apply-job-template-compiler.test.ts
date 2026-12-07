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

import { createDefaultConfig } from "../catalog/node-catalog";
import type { VisualNodeConfig, VisualWorkflowV3Definition } from "../schema/types";
import { validateVisualWorkflowV3Definition } from "./validate-workflow-v3";

type ApplyConfig = Extract<VisualNodeConfig, { kind: "action.apply_job_template" }>;

function definition(overrides: Partial<ApplyConfig>): VisualWorkflowV3Definition {
  return {
    schemaVersion: 3,
    name: "Apply job template",
    nodes: [
      { id: "trigger", type: "trigger.manual", config: { kind: "trigger.manual" } },
      {
        id: "apply",
        type: "action.apply_job_template",
        config: {
          ...(createDefaultConfig("action.apply_job_template") as ApplyConfig),
          projectId: "proj_1",
          sourceFileId: "file_1",
          ...overrides,
        },
      },
    ],
    edges: [
      {
        id: "execute",
        kind: "execution",
        source: "trigger",
        target: "apply",
        sourcePortId: "success",
        targetPortId: "input",
      },
    ],
    editor: { positions: { trigger: { x: 0, y: 0 }, apply: { x: 240, y: 0 } } },
  };
}

describe("Apply job template compiler", () => {
  it("asks for a template", () => {
    const issues = validateVisualWorkflowV3Definition(definition({}));
    expect(issues).toContainEqual(
      expect.objectContaining({ nodeId: "apply", field: "templateId", reason: "required" }),
    );
  });

  it("asks for the people of a step the workflow assigns", () => {
    const issues = validateVisualWorkflowV3Definition(
      definition({
        templateId: "tpl_1",
        templateRevision: 1,
        stepAssignments: { pr: { assignmentMode: "claim", assignTo: [] } },
      }),
    );
    expect(issues).toContainEqual(
      expect.objectContaining({ nodeId: "apply", field: "stepAssignments", reason: "required" }),
    );
    expect(issues).not.toContainEqual(expect.objectContaining({ field: "templateId" }));
  });

  it("accepts a complete step", () => {
    const issues = validateVisualWorkflowV3Definition(
      definition({
        templateId: "tpl_1",
        templateRevision: 1,
        stepAssignments: { pr: { assignmentMode: "direct", assigneeWorkosUserId: "user_1" } },
      }),
    );
    expect(issues.filter((issue) => issue.nodeId === "apply")).toEqual([]);
  });
});
