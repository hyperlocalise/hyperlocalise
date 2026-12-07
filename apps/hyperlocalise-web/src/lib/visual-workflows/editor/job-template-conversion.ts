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
import { err, ok, type Result } from "@/lib/primitives/result/results";
import type {
  JobTemplateAssignment,
  JobTemplateAudienceRow,
  JobTemplateHead,
  JobTemplateStep,
} from "@/lib/projects/job-templates/job-template-types";
import { MAX_JOB_TEMPLATE_STEPS } from "@/lib/projects/job-templates/job-template-types";
import { normalizeDifferentReviewer } from "@/lib/projects/jobs/different-reviewer";

import { createDefaultConfig, getVisualNodeDimensions } from "../catalog/node-catalog";
import type {
  VisualCatalogType,
  VisualJobTemplateStepAssignment,
  VisualNodeConfig,
  VisualTaskAudienceRow,
  VisualWorkflowRfEdge,
  VisualWorkflowRfNode,
  WorkflowBinding,
} from "../schema/types";
import { readConnectionHandle } from "./canvas-handle-ids";

/**
 * Turning an **Apply job template** step into the **Assign task** steps it stands for, and a
 * straight run of **Assign task** steps into a job template and one apply step. Both work on the
 * editor's nodes and edges and touch nothing else, so the editor can undo them as one change.
 */

type CreateTaskConfig = Extract<VisualNodeConfig, { kind: "action.create_task" }>;
type ApplyJobTemplateConfig = Extract<VisualNodeConfig, { kind: "action.apply_job_template" }>;

/** What expanding needs to know about a template: its first step and every step after it. */
export type ConvertibleJobTemplate = {
  id: string;
  revision: number;
  head: JobTemplateHead;
  steps: JobTemplateStep[];
};

export type NextNodeId = (
  type: VisualCatalogType,
  taken: readonly Pick<VisualWorkflowRfNode, "id">[],
) => string;

type Graph = { nodes: VisualWorkflowRfNode[]; edges: VisualWorkflowRfEdge[] };

/** How far apart the steps an expansion lays out sit, left to right. */
const EXPANDED_STEP_GAP = 40;

// ---------------------------------------------------------------------------------------------
// References between steps
// ---------------------------------------------------------------------------------------------

/** Where a read of `nodes.<nodeId>.<field>` points after the change, or null to leave it. */
type ReferenceMap = (nodeId: string, field: string) => { nodeId: string; field: string } | null;

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function rewriteTemplate(text: string, sourceIds: readonly string[], map: ReferenceMap): string {
  if (sourceIds.length === 0 || !text.includes("nodes.")) return text;
  const pattern = new RegExp(
    `nodes\\.(${sourceIds.map(escapeRegExp).join("|")})\\.([A-Za-z_][A-Za-z0-9_]*)`,
    "g",
  );
  return text.replace(pattern, (match, nodeId: string, field: string) => {
    const next = map(nodeId, field);
    return next ? `nodes.${next.nodeId}.${next.field}` : match;
  });
}

function rewriteValue(value: unknown, sourceIds: readonly string[], map: ReferenceMap): unknown {
  if (typeof value === "string") return rewriteTemplate(value, sourceIds, map);
  if (Array.isArray(value)) return value.map((entry) => rewriteValue(entry, sourceIds, map));
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([key, entry]) => [key, rewriteValue(entry, sourceIds, map)]),
    );
  }
  return value;
}

function rewriteBinding(
  binding: WorkflowBinding,
  sourceIds: readonly string[],
  map: ReferenceMap,
): WorkflowBinding {
  if (binding.kind === "reference" && sourceIds.includes(binding.nodeId) && binding.path.length) {
    const next = map(binding.nodeId, String(binding.path[0]));
    return next
      ? { ...binding, nodeId: next.nodeId, path: [next.field, ...binding.path.slice(1)] }
      : binding;
  }
  if (binding.kind === "template") {
    return { ...binding, template: rewriteTemplate(binding.template, sourceIds, map) };
  }
  return binding;
}

function rewriteBindings(
  bindings: Record<string, WorkflowBinding> | undefined,
  sourceIds: readonly string[],
  map: ReferenceMap,
): Record<string, WorkflowBinding> | undefined {
  if (!bindings) return bindings;
  return Object.fromEntries(
    Object.entries(bindings).map(([name, binding]) => [
      name,
      rewriteBinding(binding, sourceIds, map),
    ]),
  );
}

/** Every other step's settings, wires and bindings that read the steps in `sourceIds`, remapped. */
function rewriteReferences(graph: Graph, sourceIds: readonly string[], map: ReferenceMap): Graph {
  const nodes = graph.nodes.map((node) => {
    if (sourceIds.includes(node.id)) return node;
    return {
      ...node,
      data: {
        ...node.data,
        config: rewriteValue(node.data.config, sourceIds, map) as VisualNodeConfig,
        inputs: rewriteBindings(node.data.inputs, sourceIds, map),
        collect: rewriteBindings(node.data.collect, sourceIds, map),
      },
    };
  });
  const edges = graph.edges.map((edge) => {
    if (edge.data?.kind !== "data" || !sourceIds.includes(edge.source)) return edge;
    const { portId, isData } = readConnectionHandle(edge.sourceHandle);
    const next = portId ? map(edge.source, portId) : null;
    if (!next) return edge;
    return {
      ...edge,
      id: `${edge.id}~${next.nodeId}`,
      source: next.nodeId,
      sourceHandle: isData ? `data:${next.field}` : next.field,
    };
  });
  return { nodes, edges };
}

function executionEdge(
  source: string,
  target: string,
  sourceHandle = "success",
): VisualWorkflowRfEdge {
  return {
    id: `${source}-${sourceHandle}-${target}`,
    source,
    target,
    sourceHandle,
    targetHandle: "input",
    data: { kind: "execution" },
  };
}

function rfNode(
  id: string,
  config: VisualNodeConfig,
  position: { x: number; y: number },
  inputs?: Record<string, WorkflowBinding>,
): VisualWorkflowRfNode {
  const type = config.kind as VisualCatalogType;
  return {
    id,
    type,
    position,
    ...getVisualNodeDimensions(type, config),
    data: {
      catalogType: type,
      config,
      runStatus: "idle",
      ...(inputs && Object.keys(inputs).length ? { inputs } : {}),
    },
  };
}

function pickBindings(
  bindings: Record<string, WorkflowBinding> | undefined,
  names: readonly string[],
): Record<string, WorkflowBinding> | undefined {
  if (!bindings) return undefined;
  const picked = Object.fromEntries(
    Object.entries(bindings).filter(([name]) => names.includes(name)),
  );
  return Object.keys(picked).length ? picked : undefined;
}

function isTargetPort(edge: VisualWorkflowRfEdge, names: readonly string[]): boolean {
  const { portId } = readConnectionHandle(edge.targetHandle);
  return Boolean(portId && names.includes(portId));
}

// ---------------------------------------------------------------------------------------------
// Expand into steps
// ---------------------------------------------------------------------------------------------

export type ExpandJobTemplateNodeError =
  | { code: "node_not_found" }
  | { code: "not_apply_job_template" }
  | { code: "template_mismatch" };

/** Assign to rows for a template step's audience. */
function audienceRows(audience: readonly JobTemplateAudienceRow[]): VisualTaskAudienceRow[] {
  return audience.map((row, index) => ({
    id: `row_${index + 1}`,
    kind: row.kind,
    value: row.kind === "user" ? row.workosUserId : row.teamId,
    ...(row.roles?.length ? { roles: [...row.roles] } : {}),
  }));
}

/** The Assign to settings of an Assign task step that does what the template step says. */
export function assignmentToCreateTaskFields(
  assignment: JobTemplateAssignment,
  override?: VisualJobTemplateStepAssignment,
): Pick<CreateTaskConfig, "assignmentMode" | "assigneeWorkosUserId" | "assignTo" | "autoStrategy"> {
  if (assignment.mode === "at_apply" || override) {
    if (!override) return { assignmentMode: "direct", assigneeWorkosUserId: "" };
    return {
      assignmentMode: override.assignmentMode,
      assigneeWorkosUserId:
        override.assignmentMode === "direct" ? (override.assigneeWorkosUserId ?? "") : "",
      ...(override.assignmentMode !== "direct" ? { assignTo: override.assignTo ?? [] } : {}),
      ...(override.assignmentMode === "auto" && override.autoStrategy
        ? { autoStrategy: override.autoStrategy }
        : {}),
    };
  }
  switch (assignment.mode) {
    case "direct":
      return { assignmentMode: "direct", assigneeWorkosUserId: assignment.workosUserId };
    case "unassigned":
      return { assignmentMode: "direct", assigneeWorkosUserId: "" };
    case "claim":
      return {
        assignmentMode: "claim",
        assigneeWorkosUserId: "",
        assignTo: audienceRows(assignment.audience),
      };
    case "auto":
      return {
        assignmentMode: "auto",
        assigneeWorkosUserId: "",
        assignTo: audienceRows(assignment.audience),
        autoStrategy: assignment.strategy,
      };
  }
}

/** The settings an expansion's steps share: what they work on. */
function workSettings(config: ApplyJobTemplateConfig) {
  return {
    projectId: config.projectId,
    sourceFileId: config.sourceFileId,
    targetLocales: config.targetLocales,
    ...(config.scope ? { scope: config.scope } : {}),
  };
}

const WORK_INPUTS = ["projectId", "sourceFileId", "targetLocales"] as const;

/**
 * Replaces an **Apply job template** step with what applying its template makes: an **AI
 * translate** step when the template starts with one, then one **Assign task** step per template
 * step, each coming after the one before it. Steps that read the apply step's `firstJobIds` or
 * `lastJobIds` read the first or last task's `jobIds` instead.
 */
export function expandJobTemplateNode(input: {
  nodes: readonly VisualWorkflowRfNode[];
  edges: readonly VisualWorkflowRfEdge[];
  nodeId: string;
  template: ConvertibleJobTemplate;
  nextId: NextNodeId;
}): Result<Graph & { createdIds: string[] }, ExpandJobTemplateNodeError> {
  const node = input.nodes.find((entry) => entry.id === input.nodeId);
  if (!node) return err({ code: "node_not_found" });
  const config = node.data.config;
  if (config.kind !== "action.apply_job_template") return err({ code: "not_apply_job_template" });
  if (config.templateId && config.templateId !== input.template.id) {
    return err({ code: "template_mismatch" });
  }

  const taken: Pick<VisualWorkflowRfNode, "id">[] = input.nodes.filter(
    (entry) => entry.id !== node.id,
  );
  const reserve = (type: VisualCatalogType) => {
    const id = input.nextId(type, taken);
    taken.push({ id });
    return id;
  };
  const width = node.width ?? getVisualNodeDimensions("action.create_task").width;
  const at = (index: number) => ({
    x: node.position.x + index * (width + EXPANDED_STEP_GAP),
    y: node.position.y,
  });
  const scoped = Boolean(config.scope);
  const jobIdsField = scoped ? "jobIds" : "jobId";
  const workInputs = pickBindings(node.data.inputs, WORK_INPUTS);

  const created: VisualWorkflowRfNode[] = [];
  let previousId: string | null = null;
  if (input.template.head === "ai_translate") {
    previousId = reserve("action.machine_translate");
    created.push(
      rfNode(
        previousId,
        {
          ...(createDefaultConfig("action.machine_translate") as Extract<
            VisualNodeConfig,
            { kind: "action.machine_translate" }
          >),
          ...workSettings(config),
          useTranslationMemory: true,
        },
        at(0),
        workInputs,
      ),
    );
  }

  const lastIndex = input.template.steps.length - 1;
  const onErrorOf = (index: number) =>
    index === lastIndex || config.onError !== "branch" ? (config.onError ?? "stop") : "stop";
  for (const [index, step] of input.template.steps.entries()) {
    const id = reserve("action.create_task");
    const first = index === 0;
    const afterJobId = previousId
      ? `{{ nodes.${previousId}.${jobIdsField} }}`
      : (config.afterJobId ?? "");
    const differentReviewer =
      first && !previousId && !afterJobId ? "none" : (step.differentReviewer ?? "none");
    const taskConfig: CreateTaskConfig = {
      ...(createDefaultConfig("action.create_task") as CreateTaskConfig),
      ...workSettings(config),
      ...(scoped ? { split: "file_and_language" as const } : {}),
      step: step.step === "post_edit" ? "edit" : "proofread",
      title: step.title ?? "",
      dueAt: index === lastIndex ? (config.dueAt ?? "") : "",
      afterJobId,
      ...(step.dueInHours ? { dueInHours: step.dueInHours } : {}),
      ...assignmentToCreateTaskFields(step.assignment, config.stepAssignments?.[step.id]),
      ...(differentReviewer !== "none" ? { differentReviewer } : {}),
      ...(step.claimWithinHours ? { claimWithinHours: step.claimWithinHours } : {}),
      onError: onErrorOf(index),
    };
    const inputs = {
      ...workInputs,
      ...(first && !previousId ? pickBindings(node.data.inputs, ["afterJobId"]) : {}),
      ...(index === lastIndex ? pickBindings(node.data.inputs, ["dueAt"]) : {}),
    };
    created.push(rfNode(id, taskConfig, at(created.length), inputs));
    previousId = id;
  }

  const firstId = created[0]!.id;
  const lastId = created.at(-1)!.id;
  const firstTaskId = created.find((entry) => entry.data.catalogType === "action.create_task")!.id;
  const ids = created.map((entry) => entry.id);

  const edges: VisualWorkflowRfEdge[] = [];
  for (const edge of input.edges) {
    const execution = edge.data?.kind !== "data";
    if (edge.target === node.id) {
      if (execution) {
        edges.push({ ...edge, id: `${edge.id}~${firstId}`, target: firstId });
        continue;
      }
      // A wire into a setting goes to every step that has that setting.
      const targets = created.filter((entry) => {
        if (isTargetPort(edge, WORK_INPUTS)) return true;
        if (isTargetPort(edge, ["afterJobId"])) {
          return entry.id === firstTaskId && created[0]!.data.catalogType === "action.create_task";
        }
        if (isTargetPort(edge, ["dueAt"])) return entry.id === lastId;
        return false;
      });
      for (const target of targets) {
        edges.push({ ...edge, id: `${edge.id}~${target.id}`, target: target.id });
      }
      continue;
    }
    if (edge.source === node.id) {
      if (execution) {
        edges.push({ ...edge, id: `${edge.id}~${lastId}`, source: lastId });
        continue;
      }
      edges.push(edge);
      continue;
    }
    edges.push(edge);
  }
  for (let index = 1; index < created.length; index += 1) {
    edges.push(executionEdge(created[index - 1]!.id, created[index]!.id));
  }

  const nodes = input.nodes.flatMap((entry) => (entry.id === node.id ? created : [entry]));
  const remapped = rewriteReferences({ nodes, edges }, [node.id], (_nodeId, field) =>
    field === "lastJobIds"
      ? { nodeId: lastId, field: "jobIds" }
      : field === "firstJobIds"
        ? { nodeId: firstTaskId, field: "jobIds" }
        : null,
  );
  // A data wire the apply step gave and no task gives any more is dropped.
  const valid = remapped.edges.filter(
    (edge) => !(edge.data?.kind === "data" && edge.source === node.id),
  );
  return ok({ nodes: remapped.nodes, edges: valid, createdIds: ids });
}

// ---------------------------------------------------------------------------------------------
// Save as job template
// ---------------------------------------------------------------------------------------------

export type TaskChainError =
  | { code: "empty_selection" }
  | { code: "too_many_steps"; limit: number }
  | { code: "not_a_task"; nodeId: string }
  | { code: "translate_step"; nodeId: string }
  | { code: "rules_assignment"; nodeId: string }
  | { code: "excluded_people"; nodeId: string }
  | { code: "due_date_on_earlier_step"; nodeId: string }
  | { code: "different_work"; nodeId: string }
  | { code: "not_a_straight_run"; nodeId: string }
  | { code: "not_after_previous"; nodeId: string };

export type TaskChainTemplate = {
  /** The tasks in order, first to last. */
  nodeIds: string[];
  /** The template to save, without its name and description. */
  steps: JobTemplateStep[];
  /** The settings of the apply step that replaces the tasks, without the template. */
  applyConfig: Omit<ApplyJobTemplateConfig, "templateId" | "templateRevision">;
};

function stepIdsFor(steps: readonly ("post_edit" | "proofread")[]): string[] {
  const used = new Map<string, number>();
  return steps.map((step) => {
    const base = step === "post_edit" ? "pe" : "pr";
    const count = (used.get(base) ?? 0) + 1;
    used.set(base, count);
    return count === 1 ? base : `${base}_${count}`;
  });
}

function executionEdgesOf(edges: readonly VisualWorkflowRfEdge[]) {
  return edges.filter((edge) => edge.data?.kind !== "data");
}

/** Whether a task's Comes after reads the job ids of `previousId`, typed or wired. */
function comesAfter(node: VisualWorkflowRfNode, previousId: string): boolean {
  const binding = node.data.inputs?.afterJobId;
  if (binding?.kind === "reference") {
    return binding.nodeId === previousId && ["jobId", "jobIds"].includes(String(binding.path[0]));
  }
  const text =
    binding?.kind === "template"
      ? binding.template
      : (node.data.config as CreateTaskConfig).afterJobId;
  return new RegExp(`^\\{\\{\\s*nodes\\.${escapeRegExp(previousId)}\\.jobIds?\\s*\\}\\}$`).test(
    (text ?? "").trim(),
  );
}

function sameWork(a: CreateTaskConfig, b: CreateTaskConfig): boolean {
  return (
    a.projectId === b.projectId &&
    a.sourceFileId === b.sourceFileId &&
    a.targetLocales === b.targetLocales &&
    JSON.stringify(a.scope ?? null) === JSON.stringify(b.scope ?? null)
  );
}

function hasTemplateValue(value: string | undefined): boolean {
  return Boolean(value?.includes("{{"));
}

/** A template step's assignment, and what the apply step fills in when it is `at_apply`. */
function taskAssignment(config: CreateTaskConfig): {
  assignment: JobTemplateAssignment;
  override?: VisualJobTemplateStepAssignment;
} {
  const mode = config.assignmentMode ?? "direct";
  if (mode === "direct" || mode === "rules") {
    const assignee = config.assigneeWorkosUserId.trim();
    if (!assignee) return { assignment: { mode: "unassigned" } };
    if (hasTemplateValue(assignee)) {
      return {
        assignment: { mode: "at_apply" },
        override: { assignmentMode: "direct", assigneeWorkosUserId: assignee },
      };
    }
    return { assignment: { mode: "direct", workosUserId: assignee } };
  }
  const rows = (config.assignTo ?? []).filter((row) => row.value.trim());
  if (rows.some((row) => hasTemplateValue(row.value))) {
    return {
      assignment: { mode: "at_apply" },
      override: {
        assignmentMode: mode,
        assignTo: rows,
        ...(mode === "auto" && config.autoStrategy ? { autoStrategy: config.autoStrategy } : {}),
      },
    };
  }
  const audience: JobTemplateAudienceRow[] = rows.flatMap((row) =>
    row.value
      .split(/[\s,;]+/)
      .filter(Boolean)
      .map((value) => {
        const roles = row.roles?.length
          ? { roles: row.roles as NonNullable<JobTemplateAudienceRow["roles"]> }
          : {};
        return row.kind === "user"
          ? { kind: "user" as const, workosUserId: value, ...roles }
          : { kind: "team" as const, teamId: value, ...roles };
      }),
  );
  if (audience.length === 0) return { assignment: { mode: "unassigned" } };
  return {
    assignment:
      mode === "auto"
        ? { mode: "auto", audience, strategy: config.autoStrategy ?? "least_busy" }
        : { mode: "claim", audience },
  };
}

/**
 * Reads the selected **Assign task** steps as a job template. They must be post-edit or proofread
 * tasks on the same files and languages, in one straight line: each comes right after the one
 * before on the canvas, with nothing between them and nothing branching off, and each task's
 * Comes after is the one before it's job ids. Whatever cannot go in a template blocks it, naming
 * the step.
 */
export function readTaskChainAsJobTemplate(input: {
  nodes: readonly VisualWorkflowRfNode[];
  edges: readonly VisualWorkflowRfEdge[];
  selectedIds: Iterable<string>;
}): Result<TaskChainTemplate, TaskChainError> {
  const selected = new Set(input.selectedIds);
  const chainNodes = input.nodes.filter((node) => selected.has(node.id));
  if (chainNodes.length === 0) return err({ code: "empty_selection" });
  if (chainNodes.length > MAX_JOB_TEMPLATE_STEPS) {
    return err({ code: "too_many_steps", limit: MAX_JOB_TEMPLATE_STEPS });
  }
  for (const node of chainNodes) {
    const config = node.data.config;
    if (config.kind !== "action.create_task") return err({ code: "not_a_task", nodeId: node.id });
    if (config.step === "translate") return err({ code: "translate_step", nodeId: node.id });
    if (config.assignmentMode === "rules") {
      return err({ code: "rules_assignment", nodeId: node.id });
    }
    if (config.excludeAssigneeIds?.trim()) {
      return err({ code: "excluded_people", nodeId: node.id });
    }
  }

  // The first task is the one no other selected task leads into; each leads into exactly one.
  const execution = executionEdgesOf(input.edges);
  const incomingFromChain = (nodeId: string) =>
    execution.filter((edge) => edge.target === nodeId && selected.has(edge.source));
  const heads = chainNodes.filter((node) => incomingFromChain(node.id).length === 0);
  if (heads.length !== 1) {
    return err({ code: "not_a_straight_run", nodeId: (heads[1] ?? chainNodes[0]!).id });
  }
  const ordered: VisualWorkflowRfNode[] = [heads[0]!];
  while (ordered.length < chainNodes.length) {
    const current = ordered.at(-1)!;
    const outgoing = execution.filter((edge) => edge.source === current.id);
    const next =
      outgoing.length === 1
        ? chainNodes.find((node) => node.id === outgoing[0]!.target)
        : undefined;
    if (!next || ordered.includes(next)) {
      return err({ code: "not_a_straight_run", nodeId: current.id });
    }
    // Nothing else may start the next task: it must run only after this one.
    if (execution.filter((edge) => edge.target === next.id).length !== 1) {
      return err({ code: "not_a_straight_run", nodeId: next.id });
    }
    if (!comesAfter(next, current.id)) {
      return err({ code: "not_after_previous", nodeId: next.id });
    }
    ordered.push(next);
  }

  const configs = ordered.map((node) => node.data.config as CreateTaskConfig);
  const first = configs[0]!;
  const lastIndex = configs.length - 1;
  for (const [index, config] of configs.entries()) {
    if (!sameWork(first, config))
      return err({ code: "different_work", nodeId: ordered[index]!.id });
    if (index < lastIndex && config.dueAt?.trim()) {
      return err({ code: "due_date_on_earlier_step", nodeId: ordered[index]!.id });
    }
  }

  const ids = stepIdsFor(
    configs.map((config) => (config.step === "edit" ? "post_edit" : "proofread")),
  );
  const stepAssignments: Record<string, VisualJobTemplateStepAssignment> = {};
  const steps: JobTemplateStep[] = configs.map((config, index) => {
    const { assignment, override } = taskAssignment(config);
    if (override) stepAssignments[ids[index]!] = override;
    const differentReviewer = normalizeDifferentReviewer(config.differentReviewer);
    const title = config.title.trim().slice(0, 120);
    return {
      id: ids[index]!,
      step: config.step === "edit" ? "post_edit" : "proofread",
      ...(title ? { title } : {}),
      assignment,
      ...(config.dueInHours ? { dueInHours: config.dueInHours } : {}),
      ...(differentReviewer !== "none" ? { differentReviewer } : {}),
      ...(config.claimWithinHours ? { claimWithinHours: config.claimWithinHours } : {}),
    };
  });

  const last = configs[lastIndex]!;
  return ok({
    nodeIds: ordered.map((node) => node.id),
    steps,
    applyConfig: {
      kind: "action.apply_job_template",
      projectId: first.projectId,
      sourceFileId: first.sourceFileId,
      targetLocales: first.targetLocales,
      ...(first.scope ? { scope: first.scope } : {}),
      afterJobId: first.afterJobId ?? "",
      dueAt: last.dueAt ?? "",
      ...(Object.keys(stepAssignments).length ? { stepAssignments } : {}),
      onError: last.onError ?? "stop",
    },
  });
}

/**
 * Replaces a chain of tasks read by `readTaskChainAsJobTemplate` with one **Apply job template**
 * step for the saved template. Steps that read the last task's job ids read the apply step's
 * `lastJobIds`, and those that read the first task's read `firstJobIds`.
 */
export function replaceTaskChainWithApplyNode(input: {
  nodes: readonly VisualWorkflowRfNode[];
  edges: readonly VisualWorkflowRfEdge[];
  chain: TaskChainTemplate;
  template: { id: string; revision: number };
  nextId: NextNodeId;
}): Graph & { nodeId: string } {
  const chainIds = input.chain.nodeIds;
  const firstNode = input.nodes.find((node) => node.id === chainIds[0])!;
  const lastId = chainIds.at(-1)!;
  const firstId = chainIds[0]!;
  const lastNode = input.nodes.find((node) => node.id === lastId)!;
  const nodeId = input.nextId(
    "action.apply_job_template",
    input.nodes.filter((node) => !chainIds.includes(node.id)),
  );
  const config: ApplyJobTemplateConfig = {
    ...input.chain.applyConfig,
    templateId: input.template.id,
    templateRevision: input.template.revision,
  };
  const inputs = {
    ...pickBindings(firstNode.data.inputs, [...WORK_INPUTS, "afterJobId"]),
    ...pickBindings(lastNode.data.inputs, ["dueAt"]),
  };
  const applyNode = rfNode(nodeId, config, firstNode.position, inputs);

  const inChain = (id: string) => chainIds.includes(id);
  const edges: VisualWorkflowRfEdge[] = [];
  const seen = new Set<string>();
  const push = (edge: VisualWorkflowRfEdge) => {
    const key = `${edge.source}|${edge.sourceHandle ?? ""}|${edge.target}|${edge.targetHandle ?? ""}`;
    if (seen.has(key)) return;
    seen.add(key);
    edges.push(edge);
  };
  for (const edge of input.edges) {
    const fromChain = inChain(edge.source);
    const toChain = inChain(edge.target);
    if (fromChain && toChain) continue;
    const execution = edge.data?.kind !== "data";
    if (toChain) {
      if (execution) {
        if (edge.target === firstId) push({ ...edge, id: `${edge.id}~${nodeId}`, target: nodeId });
        continue;
      }
      const keep =
        (edge.target === firstId && isTargetPort(edge, [...WORK_INPUTS, "afterJobId"])) ||
        (edge.target === lastId && isTargetPort(edge, ["dueAt"]));
      if (keep) push({ ...edge, id: `${edge.id}~${nodeId}`, target: nodeId });
      continue;
    }
    if (fromChain) {
      if (execution) {
        if (edge.source === lastId) push({ ...edge, id: `${edge.id}~${nodeId}`, source: nodeId });
        continue;
      }
      push(edge);
      continue;
    }
    push(edge);
  }

  const nodes = input.nodes.flatMap((node) =>
    node.id === firstId ? [applyNode] : inChain(node.id) ? [] : [node],
  );
  const remapped = rewriteReferences({ nodes, edges }, chainIds, (sourceId, field) => {
    if (field !== "jobId" && field !== "jobIds") return null;
    if (sourceId === lastId) return { nodeId, field: "lastJobIds" };
    if (sourceId === firstId) return { nodeId, field: "firstJobIds" };
    return null;
  });
  return {
    nodes: remapped.nodes,
    edges: remapped.edges.filter((edge) => !(inChain(edge.source) && edge.data?.kind === "data")),
    nodeId,
  };
}

function isTemplateTask(node: VisualWorkflowRfNode | undefined): node is VisualWorkflowRfNode {
  return node?.data.config.kind === "action.create_task" && node.data.config.step !== "translate";
}

/**
 * The longest straight run of post-edit and proofread tasks through `nodeId`: each task the only
 * step after the one before it on the canvas, and coming after its job ids. The task alone when
 * nothing links it to another.
 */
export function findTaskChainAround(input: {
  nodes: readonly VisualWorkflowRfNode[];
  edges: readonly VisualWorkflowRfEdge[];
  nodeId: string;
}): string[] {
  const byId = new Map(input.nodes.map((node) => [node.id, node]));
  const start = byId.get(input.nodeId);
  if (!isTemplateTask(start)) return [];
  const execution = executionEdgesOf(input.edges);
  const linked = (from: VisualWorkflowRfNode, to: VisualWorkflowRfNode) =>
    execution.filter((edge) => edge.source === from.id).length === 1 &&
    execution.filter((edge) => edge.target === to.id).length === 1 &&
    execution.some((edge) => edge.source === from.id && edge.target === to.id) &&
    comesAfter(to, from.id);
  const chain = [start];
  for (;;) {
    const head = chain[0]!;
    const incoming = execution.filter((edge) => edge.target === head.id);
    const previous = incoming.length === 1 ? byId.get(incoming[0]!.source) : undefined;
    if (!isTemplateTask(previous) || chain.includes(previous) || !linked(previous, head)) break;
    chain.unshift(previous);
  }
  for (;;) {
    const tail = chain.at(-1)!;
    const outgoing = execution.filter((edge) => edge.source === tail.id);
    const next = outgoing.length === 1 ? byId.get(outgoing[0]!.target) : undefined;
    if (!isTemplateTask(next) || chain.includes(next) || !linked(tail, next)) break;
    chain.push(next);
  }
  return chain.slice(0, MAX_JOB_TEMPLATE_STEPS).map((node) => node.id);
}
