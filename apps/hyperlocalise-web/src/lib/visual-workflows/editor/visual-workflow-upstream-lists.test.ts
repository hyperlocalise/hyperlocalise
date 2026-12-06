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
import { resolveVisualWorkflowTemplate } from "../runtime/expressions";
import type { VisualWorkflowRfEdge, VisualWorkflowRfNode } from "../schema/types";
import { listBlockTemplate, listUpstreamFields } from "./visual-workflow-upstream-fields";
import { listUpstreamLists } from "./visual-workflow-upstream-lists";

function node(
  id: string,
  type: VisualWorkflowRfNode["type"],
  data: Partial<VisualWorkflowRfNode["data"]> = {},
): VisualWorkflowRfNode {
  return {
    id,
    type,
    position: { x: 0, y: 0 },
    data: { catalogType: type, config: createDefaultConfig(type), runStatus: "idle", ...data },
  };
}

function edge(source: string, target: string): VisualWorkflowRfEdge {
  return { id: `${source}-${target}`, source, target };
}

const SCOPE = {
  files: { mode: "trigger" },
  languages: { mode: "project" },
  strings: { state: "all" },
} as const;

describe("listUpstreamLists", () => {
  it("offers the trigger's files with the fields of a file, and no list of plain values", () => {
    const nodes = [node("upload", "trigger.source_upload"), node("slack", "action.notify_slack")];
    const fields = listUpstreamFields({
      node: nodes[1]!,
      nodes,
      edges: [edge("upload", "slack")],
    });

    const lists = listUpstreamLists({ fields, nodes });

    const files = lists.find((list) => list.path === "files");
    expect(files).toMatchObject({ nodeId: "upload", trigger: true });
    expect(files?.itemFields.slice(0, 2)).toEqual(["name", "path"]);
    expect(files?.itemFields).toContain("isNew");
    expect(lists.find((list) => list.path === "failedFiles")?.itemFields).toEqual([
      "path",
      "reason",
    ]);
    // Languages are plain values, which `{{ }}` already prints on one line.
    expect(lists.some((list) => list.path === "targetLocales")).toBe(false);
  });

  it("offers a step's tasks and files once the step works on a set of files", () => {
    const task = node("task", "action.create_task");
    const scoped = node("task", "action.create_task", {
      config: { ...task.data.config, scope: SCOPE } as VisualWorkflowRfNode["data"]["config"],
    });
    const slack = node("slack", "action.notify_slack");
    const listsFor = (step: VisualWorkflowRfNode) => {
      const nodes = [step, slack];
      return listUpstreamLists({
        fields: listUpstreamFields({ node: slack, nodes, edges: [edge("task", "slack")] }),
        nodes,
      });
    };

    expect(listsFor(task).map((list) => list.path)).toEqual([]);
    expect(listsFor(scoped)).toEqual([
      {
        nodeId: "task",
        trigger: false,
        path: "tasks",
        itemFields: [
          "language",
          "assigneeName",
          "fileCount",
          "dueAt",
          "step",
          "jobId",
          "languages",
          "fileNames",
        ],
      },
      { nodeId: "task", trigger: false, path: "work.files", itemFields: ["name", "path"] },
    ]);
  });

  it("reads an unlisted list's fields from the step's last output", () => {
    const http = node("http", "action.http", {
      lastOutput: { json: { rows: [{ title: "Home", meta: { id: 1 }, tags: ["a"] }] } },
    });
    const slack = node("slack", "action.notify_slack");
    const nodes = [http, slack];

    const lists = listUpstreamLists({
      fields: listUpstreamFields({ node: slack, nodes, edges: [edge("http", "slack")] }),
      nodes,
    });

    expect(lists).toEqual([
      { nodeId: "http", trigger: false, path: "json.rows", itemFields: ["title", "tags"] },
    ]);
  });

  it("gives a block the run prints one line per item from", () => {
    const template = listBlockTemplate({ nodeId: "upload", trigger: true, path: "files" }, "name");

    expect(
      resolveVisualWorkflowTemplate(`Files:\n${template}`, {
        trigger: { files: [{ name: "a.json" }, { name: "b.json" }] },
        nodes: {},
      } as unknown as Parameters<typeof resolveVisualWorkflowTemplate>[1]),
    ).toBe("Files:\na.json\nb.json");
  });
});
