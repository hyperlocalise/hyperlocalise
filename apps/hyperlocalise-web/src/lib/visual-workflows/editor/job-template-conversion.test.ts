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

import { isErr, isOk } from "@/lib/primitives/result/results";

import { createDefaultConfig } from "../catalog/node-catalog";
import type {
  VisualNodeConfig,
  VisualWorkflowRfEdge,
  VisualWorkflowRfNode,
  VisualWorkScope,
} from "../schema/types";
import {
  expandJobTemplateNode,
  findTaskChainAround,
  readTaskChainAsJobTemplate,
  replaceTaskChainWithApplyNode,
  type ConvertibleJobTemplate,
} from "./job-template-conversion";
import { nextVisualWorkflowNodeId } from "./visual-workflow-node-id";

const SCOPE: VisualWorkScope = {
  files: { mode: "trigger" },
  languages: { mode: "project" },
  strings: { state: "all" },
};
const TEAM_ID = "6f0c1d9e-1c2b-4a43-9d8f-2b1f9c0e7a11";

function node(
  id: string,
  config: VisualNodeConfig,
  position = { x: 0, y: 0 },
): VisualWorkflowRfNode {
  const type = config.kind as VisualWorkflowRfNode["data"]["catalogType"];
  return { id, type, position, data: { catalogType: type, config, runStatus: "idle" } };
}

function edge(source: string, target: string): VisualWorkflowRfEdge {
  return {
    id: `${source}-${target}`,
    source,
    target,
    sourceHandle: "success",
    targetHandle: "input",
    data: { kind: "execution" },
  };
}

function task(overrides: Partial<Extract<VisualNodeConfig, { kind: "action.create_task" }>>) {
  return {
    ...(createDefaultConfig("action.create_task") as Extract<
      VisualNodeConfig,
      { kind: "action.create_task" }
    >),
    projectId: "{{ trigger.projectId }}",
    scope: SCOPE,
    ...overrides,
  };
}

const trigger = node("trigger", createDefaultConfig("trigger.source_upload"));
const notify = node("notify_slack", {
  ...(createDefaultConfig("action.notify_slack") as Extract<
    VisualNodeConfig,
    { kind: "action.notify_slack" }
  >),
  message: "Done: {{ nodes.apply_job_template.lastJobIds }}",
});

const template: ConvertibleJobTemplate = {
  id: "tpl_1",
  revision: 3,
  head: "none",
  steps: [
    {
      id: "pe",
      step: "post_edit",
      assignment: { mode: "claim", audience: [{ kind: "team", teamId: TEAM_ID }] },
      dueInHours: 48,
    },
    {
      id: "pr",
      step: "proofread",
      title: "Final read",
      assignment: { mode: "at_apply" },
      differentReviewer: "all_earlier",
      claimWithinHours: 4,
    },
  ],
};

function applyNode(
  overrides: Partial<Extract<VisualNodeConfig, { kind: "action.apply_job_template" }>> = {},
) {
  return node(
    "apply_job_template",
    {
      ...(createDefaultConfig("action.apply_job_template") as Extract<
        VisualNodeConfig,
        { kind: "action.apply_job_template" }
      >),
      templateId: "tpl_1",
      templateRevision: 3,
      projectId: "{{ trigger.projectId }}",
      scope: SCOPE,
      dueAt: "+5d",
      stepAssignments: {
        pr: { assignmentMode: "direct", assigneeWorkosUserId: "{{ nodes.pick.assigneeId }}" },
      },
      ...overrides,
    },
    { x: 400, y: 100 },
  );
}

describe("expandJobTemplateNode", () => {
  it("replaces the apply step with one task per template step, wired in order", () => {
    const result = expandJobTemplateNode({
      nodes: [trigger, applyNode(), notify],
      edges: [edge("trigger", "apply_job_template"), edge("apply_job_template", "notify_slack")],
      nodeId: "apply_job_template",
      template,
      nextId: nextVisualWorkflowNodeId,
    });
    if (!isOk(result)) throw new Error("expected ok");
    const { nodes, edges, createdIds } = result.value;
    expect(createdIds).toEqual(["create_task", "create_task_2"]);
    expect(nodes.map((entry) => entry.id)).toEqual([
      "trigger",
      "create_task",
      "create_task_2",
      "notify_slack",
    ]);
    const [first, second] = createdIds.map(
      (id) => nodes.find((entry) => entry.id === id)!.data.config,
    );
    expect(first).toMatchObject({
      kind: "action.create_task",
      step: "edit",
      scope: SCOPE,
      split: "file_and_language",
      assignmentMode: "claim",
      assignTo: [{ kind: "team", value: TEAM_ID }],
      dueInHours: 48,
      afterJobId: "",
      dueAt: "",
    });
    expect(first).not.toHaveProperty("differentReviewer");
    expect(second).toMatchObject({
      step: "proofread",
      title: "Final read",
      assignmentMode: "direct",
      assigneeWorkosUserId: "{{ nodes.pick.assigneeId }}",
      differentReviewer: "all_earlier",
      claimWithinHours: 4,
      afterJobId: "{{ nodes.create_task.jobIds }}",
      dueAt: "+5d",
    });
    expect(edges.map((entry) => [entry.source, entry.target])).toEqual(
      expect.arrayContaining([
        ["trigger", "create_task"],
        ["create_task", "create_task_2"],
        ["create_task_2", "notify_slack"],
      ]),
    );
    expect(edges).toHaveLength(3);
    const message = nodes.find((entry) => entry.id === "notify_slack")!.data.config;
    expect(message).toMatchObject({ message: "Done: {{ nodes.create_task_2.jobIds }}" });
  });

  it("starts with AI translation when the template does", () => {
    const result = expandJobTemplateNode({
      nodes: [trigger, applyNode({ afterJobId: "" })],
      edges: [edge("trigger", "apply_job_template")],
      nodeId: "apply_job_template",
      template: { ...template, head: "ai_translate" },
      nextId: nextVisualWorkflowNodeId,
    });
    if (!isOk(result)) throw new Error("expected ok");
    const [ai, first] = result.value.createdIds.map(
      (id) => result.value.nodes.find((entry) => entry.id === id)!.data.config,
    );
    expect(ai).toMatchObject({ kind: "action.machine_translate", scope: SCOPE });
    expect(first).toMatchObject({ afterJobId: "{{ nodes.machine_translate.jobIds }}" });
  });

  it("refuses a node that is not an apply step", () => {
    const result = expandJobTemplateNode({
      nodes: [trigger],
      edges: [],
      nodeId: "trigger",
      template,
      nextId: nextVisualWorkflowNodeId,
    });
    expect(isErr(result) && result.error.code).toBe("not_apply_job_template");
  });
});

describe("readTaskChainAsJobTemplate", () => {
  const nodes = [
    trigger,
    node(
      "pe",
      task({
        step: "edit",
        assignmentMode: "claim",
        assignTo: [{ id: "r", kind: "team", value: TEAM_ID, roles: ["translator"] }],
        dueInHours: 24,
        afterJobId: "{{ nodes.mt.jobIds }}",
      }),
    ),
    node(
      "pr",
      task({
        step: "proofread",
        assigneeWorkosUserId: "{{ nodes.pick.assigneeId }}",
        differentReviewer: true,
        afterJobId: "{{ nodes.pe.jobIds }}",
        dueAt: "+3d",
      }),
    ),
    notify,
  ];
  const edges = [edge("trigger", "pe"), edge("pe", "pr"), edge("pr", "notify_slack")];

  it("reads a straight run of tasks as template steps and apply settings", () => {
    const result = readTaskChainAsJobTemplate({ nodes, edges, selectedIds: ["pr", "pe"] });
    if (!isOk(result)) throw new Error(JSON.stringify(result.error));
    expect(result.value.nodeIds).toEqual(["pe", "pr"]);
    expect(result.value.steps).toEqual([
      {
        id: "pe",
        step: "post_edit",
        assignment: {
          mode: "claim",
          audience: [{ kind: "team", teamId: TEAM_ID, roles: ["translator"] }],
        },
        dueInHours: 24,
      },
      {
        id: "pr",
        step: "proofread",
        assignment: { mode: "at_apply" },
        differentReviewer: "previous",
      },
    ]);
    expect(result.value.applyConfig).toMatchObject({
      afterJobId: "{{ nodes.mt.jobIds }}",
      dueAt: "+3d",
      scope: SCOPE,
      stepAssignments: {
        pr: { assignmentMode: "direct", assigneeWorkosUserId: "{{ nodes.pick.assigneeId }}" },
      },
    });
  });

  it("blocks a task that does not come after the one before", () => {
    const loose = nodes.map((entry) =>
      entry.id === "pr" ? node("pr", task({ step: "proofread", afterJobId: "" })) : entry,
    );
    const result = readTaskChainAsJobTemplate({ nodes: loose, edges, selectedIds: ["pe", "pr"] });
    expect(isErr(result) && result.error).toEqual({ code: "not_after_previous", nodeId: "pr" });
  });

  it("blocks a branch between the tasks", () => {
    const branchy = [...edges, edge("pe", "notify_slack")];
    const result = readTaskChainAsJobTemplate({ nodes, edges: branchy, selectedIds: ["pe", "pr"] });
    expect(isErr(result) && result.error).toEqual({ code: "not_a_straight_run", nodeId: "pe" });
  });

  it("blocks steps a template cannot hold", () => {
    const withIf = readTaskChainAsJobTemplate({
      nodes,
      edges,
      selectedIds: ["pe", "notify_slack"],
    });
    expect(isErr(withIf) && withIf.error).toEqual({ code: "not_a_task", nodeId: "notify_slack" });
    const translate = readTaskChainAsJobTemplate({
      nodes: [node("t", task({ step: "translate" }))],
      edges: [],
      selectedIds: ["t"],
    });
    expect(isErr(translate) && translate.error).toEqual({ code: "translate_step", nodeId: "t" });
    const rules = readTaskChainAsJobTemplate({
      nodes: [node("r", task({ assignmentMode: "rules" }))],
      edges: [],
      selectedIds: ["r"],
    });
    expect(isErr(rules) && rules.error).toEqual({ code: "rules_assignment", nodeId: "r" });
  });
});

describe("replaceTaskChainWithApplyNode", () => {
  it("puts one apply step in the chain's place and points readers at its outputs", () => {
    const reader = node("notify_slack", {
      ...(notify.data.config as Extract<VisualNodeConfig, { kind: "action.notify_slack" }>),
      message: "{{ nodes.pr.jobIds }} after {{ nodes.pe.jobIds }}",
    });
    const nodes = [
      trigger,
      node("pe", task({ step: "edit" }), { x: 300, y: 0 }),
      node("pr", task({ step: "proofread", afterJobId: "{{ nodes.pe.jobIds }}" })),
      reader,
    ];
    const edges = [edge("trigger", "pe"), edge("pe", "pr"), edge("pr", "notify_slack")];
    const chain = readTaskChainAsJobTemplate({ nodes, edges, selectedIds: ["pe", "pr"] });
    if (!isOk(chain)) throw new Error("expected ok");
    const result = replaceTaskChainWithApplyNode({
      nodes,
      edges,
      chain: chain.value,
      template: { id: "tpl_9", revision: 1 },
      nextId: nextVisualWorkflowNodeId,
    });
    expect(result.nodeId).toBe("apply_job_template");
    expect(result.nodes.map((entry) => entry.id)).toEqual([
      "trigger",
      "apply_job_template",
      "notify_slack",
    ]);
    const apply = result.nodes[1]!;
    expect(apply.position).toEqual({ x: 300, y: 0 });
    expect(apply.data.config).toMatchObject({
      kind: "action.apply_job_template",
      templateId: "tpl_9",
      templateRevision: 1,
      scope: SCOPE,
    });
    expect(result.edges.map((entry) => [entry.source, entry.target])).toEqual([
      ["trigger", "apply_job_template"],
      ["apply_job_template", "notify_slack"],
    ]);
    expect(result.nodes[2]!.data.config).toMatchObject({
      message:
        "{{ nodes.apply_job_template.lastJobIds }} after {{ nodes.apply_job_template.firstJobIds }}",
    });
  });

  it("round-trips through expand", () => {
    const nodes = [
      trigger,
      node("pe", task({ step: "edit", assigneeWorkosUserId: "user_a" })),
      node(
        "pr",
        task({
          step: "proofread",
          assigneeWorkosUserId: "user_b",
          differentReviewer: "all_earlier",
          afterJobId: "{{ nodes.pe.jobIds }}",
        }),
      ),
    ];
    const edges = [edge("trigger", "pe"), edge("pe", "pr")];
    const chain = readTaskChainAsJobTemplate({ nodes, edges, selectedIds: ["pe", "pr"] });
    if (!isOk(chain)) throw new Error("expected ok");
    const replaced = replaceTaskChainWithApplyNode({
      nodes,
      edges,
      chain: chain.value,
      template: { id: "tpl_9", revision: 1 },
      nextId: nextVisualWorkflowNodeId,
    });
    const expanded = expandJobTemplateNode({
      ...replaced,
      template: { id: "tpl_9", revision: 1, head: "none", steps: chain.value.steps },
      nextId: nextVisualWorkflowNodeId,
    });
    if (!isOk(expanded)) throw new Error("expected ok");
    const configs = expanded.value.createdIds.map(
      (id) => expanded.value.nodes.find((entry) => entry.id === id)!.data.config,
    );
    expect(configs).toMatchObject([
      { step: "edit", assigneeWorkosUserId: "user_a" },
      { step: "proofread", assigneeWorkosUserId: "user_b", differentReviewer: "all_earlier" },
    ]);
  });
});

describe("findTaskChainAround", () => {
  it("finds the straight run of tasks through a step", () => {
    const nodes = [
      trigger,
      node("pe", task({ step: "edit" })),
      node("pr", task({ step: "proofread", afterJobId: "{{ nodes.pe.jobIds }}" })),
      node("pr2", task({ step: "proofread", afterJobId: "" })),
    ];
    const edges = [edge("trigger", "pe"), edge("pe", "pr"), edge("pr", "pr2")];
    expect(findTaskChainAround({ nodes, edges, nodeId: "pr" })).toEqual(["pe", "pr"]);
    expect(findTaskChainAround({ nodes, edges, nodeId: "pr2" })).toEqual(["pr2"]);
    expect(findTaskChainAround({ nodes, edges, nodeId: "trigger" })).toEqual([]);
  });
});
