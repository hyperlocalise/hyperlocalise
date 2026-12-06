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
import { NODE_CONTRACTS } from "../catalog/node-contracts";
import { readWorkflowPath } from "../runtime/bindings";
import type { VisualWorkflowRfNode } from "../schema/types";
import type { UpstreamField } from "./visual-workflow-upstream-fields";

/** A list an earlier step gives whose items have fields, as a list block in a message reads it. */
export type UpstreamList = {
  nodeId: string;
  /** The step is the trigger, whose lists a template reads as `trigger.<path>`. */
  trigger: boolean;
  path: string;
  /** The fields of one item that print as text, the most useful first. */
  itemFields: string[];
};

/**
 * The fields of an item of the lists the Source upload trigger and the steps that work on a set
 * of files give, by the list's path. A step's own example output or last output adds to these;
 * they are here so a list can be picked before the step has run. Keep in step with the trigger
 * payload (`dispatch/source-upload-payload.ts`) and the outputs of AI translate and Assign task.
 */
const KNOWN_ITEM_FIELDS: Record<string, readonly string[]> = {
  files: ["name", "path"],
  failedFiles: ["path", "reason"],
  tasks: ["language", "assigneeName", "fileCount", "dueAt", "step", "jobId"],
  jobs: ["jobId", "languages", "fileCount"],
  "work.files": ["name", "path"],
};

/** The lists a step gives only once it works on a set of files, which its contract does not list. */
const SCOPED_LISTS: Partial<Record<VisualWorkflowRfNode["data"]["catalogType"], string[]>> = {
  "action.machine_translate": ["jobs", "work.files"],
  "action.create_task": ["tasks", "work.files"],
};

function isPrintable(value: unknown): boolean {
  return (
    typeof value === "string" ||
    typeof value === "number" ||
    typeof value === "boolean" ||
    (Array.isArray(value) && value.every((entry) => typeof entry !== "object" || entry === null))
  );
}

/** The fields of a list's first item that print as text; none when its items are not objects. */
function itemFieldsOf(list: unknown): string[] {
  if (!Array.isArray(list)) return [];
  const first: unknown = list[0];
  if (!first || typeof first !== "object" || Array.isArray(first)) return [];
  return Object.entries(first).flatMap(([key, value]) => (isPrintable(value) ? [key] : []));
}

/**
 * The lists of objects that the steps before this one give, each with the fields of its items.
 * A list of plain values, such as languages, is left out: `{{ }}` already prints it on one line.
 */
export function listUpstreamLists({
  fields,
  nodes,
}: {
  /** The fields of every step before this one, from `listUpstreamFields`. */
  fields: readonly UpstreamField[];
  nodes: readonly VisualWorkflowRfNode[];
}): UpstreamList[] {
  const lists: UpstreamList[] = [];
  for (const nodeId of new Set(fields.map((field) => field.nodeId))) {
    const node = nodes.find((entry) => entry.id === nodeId);
    const own = fields.filter((field) => field.nodeId === nodeId);
    const trigger = own[0]?.trigger ?? false;
    const mock = node ? NODE_CONTRACTS[node.data.catalogType].mock : undefined;
    const config = node?.data.config as { scope?: unknown } | undefined;
    const scoped = node && config?.scope ? (SCOPED_LISTS[node.data.catalogType] ?? []) : [];
    const paths = [
      ...own.flatMap((field) => (field.type === "array" ? [field.path] : [])),
      ...scoped,
    ];
    for (const path of new Set(paths)) {
      const sample = own.find((field) => field.path === path)?.sample;
      const itemFields = [
        ...new Set([
          ...(KNOWN_ITEM_FIELDS[path] ?? []),
          ...itemFieldsOf(sample),
          ...itemFieldsOf(readWorkflowPath(mock, path.split("."))),
        ]),
      ];
      if (itemFields.length > 0) lists.push({ nodeId, trigger, path, itemFields });
    }
  }
  return lists;
}
