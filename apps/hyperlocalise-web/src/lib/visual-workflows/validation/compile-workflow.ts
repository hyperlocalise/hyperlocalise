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
import { hasLiteralHttpCredentials } from "./credential-policy";
import type {
  VisualWorkflowDefinition,
  VisualWorkflowValidationIssue,
  WorkflowBinding,
  CanonicalVisualWorkflowNode,
} from "../schema/types";
import { isTriggerType } from "../catalog/node-catalog";
import { sourcePathPatternError } from "../dispatch/source-path-filter";
import { getAllowedExecutionSourceHandles } from "./execution-handles";
import { retryBodyRequiresDuplicateAcknowledgement } from "./retry-idempotency";
import { RETRY_MAX_ATTEMPTS_CAP } from "../schema/retry-policy";
import {
  getWorkflowInputFields,
  matchesWorkflowType,
  getWorkflowOutputFields,
  nodeHasWorkScope,
} from "../catalog/node-contracts";
export function workflowAncestors(
  definition: Pick<VisualWorkflowDefinition, "edges">,
  id: string,
): Set<string> {
  const result = new Set<string>();
  const queue = [id];
  while (queue.length) {
    const current = queue.shift();
    for (const edge of definition.edges.filter((edge) => edge.target === current))
      if (!result.has(edge.source)) {
        result.add(edge.source);
        queue.push(edge.source);
      }
  }
  return result;
}

function isValidSelectPath(value: unknown): boolean {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    value.length <= 32 &&
    value.every(
      (segment) =>
        (typeof segment === "string" &&
          segment.length > 0 &&
          segment.length <= 256 &&
          !["__proto__", "constructor", "prototype"].includes(segment)) ||
        (typeof segment === "number" &&
          Number.isInteger(segment) &&
          segment >= 0 &&
          segment <= 1_000_000),
    )
  );
}

function isValidPullRequestRef(value: string): boolean {
  if (!value || value.includes("{{")) return Boolean(value);
  for (let index = 0; index < value.length; index += 1) {
    const character = value[index]!;
    if (character.charCodeAt(0) <= 32 || "~^:?*[\\".includes(character)) return false;
  }
  return !(
    value.startsWith("/") ||
    value.endsWith("/") ||
    value.endsWith(".") ||
    value.includes("..") ||
    value.includes("@{") ||
    value.includes("//")
  );
}

export function compileWorkflowIssues(
  definition: VisualWorkflowDefinition,
): VisualWorkflowValidationIssue[] {
  const issues: VisualWorkflowValidationIssue[] = [];
  const nodes = new Map(definition.nodes.map((node) => [node.id, node]));
  const add = (
    code: VisualWorkflowValidationIssue["code"],
    nodeId?: string,
    edgeId?: string,
    detail?: Pick<VisualWorkflowValidationIssue, "field" | "reason">,
  ) => issues.push({ code, nodeId, edgeId, ...detail });
  if (
    nodes.size !== definition.nodes.length ||
    new Set(definition.edges.map((edge) => edge.id)).size !== definition.edges.length
  )
    add("duplicate_id");
  const incoming = new Map(definition.nodes.map((node) => [node.id, 0]));
  for (const edge of definition.edges) {
    const source = nodes.get(edge.source),
      target = nodes.get(edge.target);
    if (!source || !target) continue;
    incoming.set(target.id, incoming.get(target.id)! + 1);
    const allowed = getAllowedExecutionSourceHandles(source);
    const targetHandleAllowed =
      target.config.kind === "logic.merge"
        ? target.config.inputs.some((input) => input.id === edge.targetHandle)
        : [null, "input"].includes(edge.targetHandle);
    if (!allowed.includes(edge.sourceHandle) || !targetHandleAllowed || isTriggerType(target.type))
      add("invalid_handle", undefined, edge.id);
  }
  const queue = [...incoming].filter(([, count]) => count === 0).map(([id]) => id);
  const ordered: string[] = [];
  while (queue.length) {
    const id = queue.shift()!;
    ordered.push(id);
    for (const edge of definition.edges.filter((edge) => edge.source === id)) {
      if (!incoming.has(edge.target)) continue;
      const count = incoming.get(edge.target)! - 1;
      incoming.set(edge.target, count);
      if (count === 0) queue.push(edge.target);
    }
  }
  if (ordered.length !== nodes.size) add("cycle");
  const dominators = new Map<string, Set<string>>();
  for (const id of ordered) {
    const predecessors = definition.edges
      .filter((edge) => edge.target === id)
      .map((edge) => edge.source);
    const common = new Set(predecessors.length ? (dominators.get(predecessors[0]!) ?? []) : []);
    for (const predecessor of predecessors.slice(1))
      for (const ancestor of common)
        if (!dominators.get(predecessor)?.has(ancestor)) common.delete(ancestor);
    common.add(id);
    dominators.set(id, common);
  }
  const owners = new Map<string, string>();
  for (const node of definition.nodes.filter((node) =>
    ["logic.for_each", "logic.array_transform"].includes(node.type),
  )) {
    const body = new Set(node.bodyNodeIds ?? []);
    if (!body.size || body.has(node.id) || body.size !== (node.bodyNodeIds ?? []).length)
      add("invalid_loop", node.id);
    for (const id of body) {
      if (!nodes.has(id) || owners.has(id) || !workflowAncestors(definition, id).has(node.id))
        add("invalid_loop", id);
      owners.set(id, node.id);
      if (["logic.for_each", "logic.array_transform"].includes(nodes.get(id)?.type ?? ""))
        add("nested_for_each", id);
      if (nodes.get(id)?.type === "logic.retry") add("retry_foreach_nesting", id);
    }
    for (const edge of definition.edges) {
      if (edge.source === node.id && (edge.sourceHandle === "each") !== body.has(edge.target))
        add("invalid_loop", undefined, edge.id);
      if (body.has(edge.target) && !body.has(edge.source) && edge.source !== node.id)
        add("invalid_loop", undefined, edge.id);
      if (body.has(edge.source) && !body.has(edge.target)) add("invalid_loop", undefined, edge.id);
    }
    if (!definition.edges.some((edge) => edge.source === node.id && edge.sourceHandle === "each"))
      add("invalid_loop", node.id);
  }
  for (const node of definition.nodes.filter((node) => node.type === "logic.retry")) {
    if (node.config.kind !== "logic.retry") {
      add("invalid_retry", node.id);
      continue;
    }
    const config = node.config;
    if (
      (config.maxAttempts !== undefined &&
        (config.maxAttempts < 1 || config.maxAttempts > RETRY_MAX_ATTEMPTS_CAP)) ||
      (config.initialDelayMs !== undefined && config.initialDelayMs < 0) ||
      (config.backoffMultiplier !== undefined && config.backoffMultiplier < 1)
    ) {
      add("invalid_retry_policy", node.id);
    }
    const body = new Set(node.bodyNodeIds ?? []);
    if (!body.size || body.has(node.id) || body.size !== (node.bodyNodeIds ?? []).length) {
      add("invalid_retry", node.id);
    }
    for (const id of body) {
      if (!nodes.has(id) || owners.has(id) || !workflowAncestors(definition, id).has(node.id)) {
        add("invalid_retry", id);
      }
      owners.set(id, node.id);
      if (nodes.get(id)?.type === "logic.retry") add("nested_retry", id);
      if (["logic.for_each", "logic.array_transform"].includes(nodes.get(id)?.type ?? ""))
        add("retry_foreach_nesting", id);
    }
    for (const edge of definition.edges) {
      if (edge.source === node.id && (edge.sourceHandle === "attempt") !== body.has(edge.target)) {
        add("invalid_retry", undefined, edge.id);
      }
      if (body.has(edge.target) && !body.has(edge.source) && edge.source !== node.id) {
        add("invalid_retry", undefined, edge.id);
      }
      if (body.has(edge.source) && !body.has(edge.target)) {
        add("invalid_retry", undefined, edge.id);
      }
    }
    if (
      !definition.edges.some((edge) => edge.source === node.id && edge.sourceHandle === "attempt")
    ) {
      add("invalid_retry", node.id);
    }
    if (
      retryBodyRequiresDuplicateAcknowledgement(definition.nodes, [...body]) &&
      !config.acknowledgeDuplicateRisk
    ) {
      add("non_idempotent_retry", node.id);
    }
  }
  // A send step would send finished tasks of every project unless the trigger names one.
  const jobTrigger = definition.nodes.find((node) => node.config.kind === "trigger.job_changed");
  if (
    jobTrigger?.config.kind === "trigger.job_changed" &&
    !jobTrigger.config.projectId &&
    definition.nodes.some(
      (node) => node.config.kind === "action.translation_as_source" && !node.config.allowAnyProject,
    )
  ) {
    add("trigger_project_required", jobTrigger.id, undefined, { field: "projectId" });
  }
  const tryCatchRegions = definition.nodes
    .filter((node) => node.type === "logic.try_catch")
    .map((node) => ({ node, body: new Set(node.bodyNodeIds ?? []) }));
  for (const { node, body } of tryCatchRegions) {
    if (!body.size || body.has(node.id) || body.size !== (node.bodyNodeIds ?? []).length) {
      add("invalid_try_catch_region", node.id);
    }
    for (const id of body) {
      if (!nodes.has(id) || !workflowAncestors(definition, id).has(node.id)) {
        add("invalid_try_catch_region", id);
      }
    }
    for (const edge of definition.edges) {
      if (edge.source === node.id && (edge.sourceHandle === "try") !== body.has(edge.target)) {
        add("invalid_try_catch_region", undefined, edge.id);
      }
      if (body.has(edge.target) && !body.has(edge.source) && edge.source !== node.id) {
        add("invalid_try_catch_region", undefined, edge.id);
      }
      if (body.has(edge.source) && !body.has(edge.target)) {
        add("invalid_try_catch_region", undefined, edge.id);
      }
    }
  }
  for (const [index, left] of tryCatchRegions.entries()) {
    for (const right of tryCatchRegions.slice(index + 1)) {
      const intersects = [...left.body].some((id) => right.body.has(id));
      if (!intersects) continue;
      const leftContainsRight =
        left.body.size > right.body.size && [...right.body].every((id) => left.body.has(id));
      const rightContainsLeft =
        right.body.size > left.body.size && [...left.body].every((id) => right.body.has(id));
      if (!leftContainsRight && !rightContainsLeft) {
        add("overlapping_try_catch_region", right.node.id);
      }
    }
  }
  const checkReference = (
    node: CanonicalVisualWorkflowNode,
    binding: Extract<WorkflowBinding, { kind: "reference" }>,
    collect = false,
  ): boolean => {
    if (
      binding.path.some((segment) =>
        ["__proto__", "constructor", "prototype"].includes(String(segment)),
      )
    )
      return false;
    if (binding.nodeId === "$trigger") return true;
    const source = nodes.get(binding.nodeId);
    if (!source) return false;
    const allowed = collect
      ? new Set(node.bodyNodeIds ?? [])
      : workflowAncestors(definition, node.id);
    if (!allowed.has(source.id)) return false;
    const owner = owners.get(source.id);
    if (owner && !(collect && owner === node.id) && owner !== owners.get(node.id)) return false;
    const scopedCollectionOutput =
      (source.type === "logic.for_each" && ["item", "index"].includes(String(binding.path[0]))) ||
      (source.type === "logic.array_transform" &&
        (["item", "index"].includes(String(binding.path[0])) ||
          (String(binding.path[0]) === "accumulator" &&
            source.config.kind === "logic.array_transform" &&
            source.config.operation === "reduce")));
    if (scopedCollectionOutput && owners.get(node.id) !== source.id) return false;
    if (
      source.type === "logic.retry" &&
      String(binding.path[0]) === "attemptNumber" &&
      owners.get(node.id) !== source.id
    )
      return false;
    const fields = getWorkflowOutputFields(source);
    const path = binding.path.join(".");
    const field = fields.find((field) => field.path === path);
    const dynamic =
      source.type.startsWith("trigger.") ||
      source.type === "logic.set" ||
      fields.some(
        (field) =>
          ["unknown", "object", "array"].includes(field.type) && path.startsWith(field.path + "."),
      );
    if (!field && !dynamic && binding.path.length) return false;
    // An output declared optional may be missing when the source has run, as a field read in a
    // setting's text may be; the step reading it then stops with `missing_workflow_input`. Only a
    // source that may not have run at all needs the binding to be optional or have a fallback.
    const conditional = !collect && !dominators.get(node.id)?.has(source.id);
    return !conditional || Boolean(binding.optional) || Object.hasOwn(binding, "fallback");
  };
  for (const node of definition.nodes) {
    const config = node.config as unknown as Record<string, unknown>;
    const checkTemplates = (value: unknown): void => {
      if (typeof value === "string") {
        for (const match of value.matchAll(/\{\{\s*nodes\.([^}.]+)\.([^}]+?)\s*\}\}/g))
          if (
            !checkReference(node, {
              kind: "reference",
              nodeId: match[1]!,
              path: match[2]!.trim().split("."),
              optional: true,
            })
          )
            add("invalid_binding", node.id);
      } else if (Array.isArray(value)) value.forEach(checkTemplates);
      else if (value && typeof value === "object") Object.values(value).forEach(checkTemplates);
    };
    for (const [name, value] of Object.entries(config))
      if (!node.inputs?.[name]) checkTemplates(value);
    const inputFields = getWorkflowInputFields(node);
    if (node.type === "logic.array_transform" && !node.collect?.result) {
      add("invalid_binding", node.id, undefined, {
        field: "result",
        reason: "required",
      });
    }
    if (node.config.kind === "logic.create_object") {
      for (const field of node.config.fields) {
        if (["__proto__", "prototype", "constructor"].includes(field.name)) {
          add("invalid_node_config", node.id, undefined, {
            field: `value.${field.id}`,
            reason: "invalid",
          });
        }
      }
    }
    for (const field of inputFields)
      if (
        field.required &&
        !node.inputs?.[field.name] &&
        (config[field.name] === undefined ||
          config[field.name] === null ||
          config[field.name] === "")
      )
        add("invalid_node_config", node.id, undefined, { field: field.name, reason: "required" });
    if (node.config.kind === "action.create_translation_job") {
      const sourceField = node.config.sourceKind === "file" ? "sourceFileId" : "sourceText";
      if (!node.inputs?.[sourceField] && !node.config[sourceField].trim()) {
        add("invalid_node_config", node.id, undefined, {
          field: sourceField,
          reason: "required",
        });
      }
      const context = node.config.contextOverrides.trim();
      if (context && !context.includes("{{")) {
        try {
          const parsed: unknown = JSON.parse(context);
          if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
            add("invalid_node_config", node.id, undefined, {
              field: "contextOverrides",
              reason: "invalid",
            });
          }
        } catch {
          add("invalid_node_config", node.id, undefined, {
            field: "contextOverrides",
            reason: "invalid",
          });
        }
      }
    }
    if (node.config.kind === "action.create_pull_request") {
      for (const field of ["headRef", "baseRef"] as const) {
        const value = node.config[field].trim();
        if (!node.inputs?.[field] && value && !isValidPullRequestRef(value)) {
          add("invalid_node_config", node.id, undefined, { field, reason: "invalid" });
        }
      }
      if (
        !node.inputs?.headRef &&
        !node.inputs?.baseRef &&
        node.config.headRef.trim() &&
        node.config.headRef.trim() === node.config.baseRef.trim()
      ) {
        add("invalid_node_config", node.id, undefined, {
          field: "headRef",
          reason: "invalid",
        });
      }
    }
    if (node.config.kind === "action.run_qa") {
      const source = node.config.source ?? "";
      const translation = node.config.translation ?? "";
      const sourceLocale = node.config.sourceLocale ?? "";
      const targetLocale = node.config.targetLocale ?? "";
      const selectedChecks = node.config.selectedChecks ?? [];
      if (node.config.mode === "inline") {
        const requiredInlineFields = { source, translation, sourceLocale, targetLocale };
        for (const field of Object.keys(requiredInlineFields) as Array<
          keyof typeof requiredInlineFields
        >) {
          if (!node.inputs?.[field] && !requiredInlineFields[field].trim()) {
            add("invalid_node_config", node.id, undefined, {
              field,
              reason: "required",
            });
          }
        }
        if (
          !node.inputs?.sourceLocale &&
          !node.inputs?.targetLocale &&
          sourceLocale.trim() &&
          sourceLocale.trim().toLowerCase() === targetLocale.trim().toLowerCase()
        ) {
          add("invalid_node_config", node.id, undefined, {
            field: "targetLocale",
            reason: "invalid",
          });
        }
      }
      if (new Set(selectedChecks).size !== selectedChecks.length) {
        add("invalid_node_config", node.id, undefined, {
          field: "selectedChecks",
          reason: "invalid",
        });
      }
    }
    if (
      node.config.kind === "logic.select_path" &&
      node.config.path.length === 0 &&
      !node.inputs?.path
    )
      add("invalid_node_config", node.id, undefined, { field: "path", reason: "required" });
    // The project to send to is a setting a person picks, not an input a step can supply.
    if (node.config.kind === "action.translation_as_source" && !node.config.destinationProjectId)
      add("invalid_node_config", node.id, undefined, {
        field: "destinationProjectId",
        reason: "required",
      });
    // The TMS is a setting a person picks, not an input a step can supply.
    if (
      (node.config.kind === "action.tms_create_job" ||
        node.config.kind === "action.tms_check_progress" ||
        node.config.kind === "action.tms_get_translations") &&
      !node.config.provider
    )
      add("invalid_node_config", node.id, undefined, { field: "provider", reason: "required" });
    // Which tracker gets the issue is a setting a person picks too.
    if (node.config.kind === "action.create_issue" && !node.config.tracker)
      add("invalid_node_config", node.id, undefined, { field: "tracker", reason: "required" });
    // With nobody to pick from, every run would stop at this step.
    if (
      node.config.kind === "action.pick_assignee" &&
      node.config.fallbackAssigneeIds.length === 0 &&
      !node.config.rules.some((rule) => rule.assigneeIds.length > 0)
    )
      add("invalid_node_config", node.id, undefined, { field: "rules", reason: "required" });
    // A task for a group with nobody in the group would stop every run at this step.
    if (
      node.config.kind === "action.create_task" &&
      (node.config.assignmentMode === "claim" || node.config.assignmentMode === "auto") &&
      !(node.config.assignTo ?? []).some((row) => row.value.trim())
    )
      add("invalid_node_config", node.id, undefined, { field: "assignTo", reason: "required" });
    // A template step this workflow assigns to nobody would stop every run at this step.
    if (node.config.kind === "action.apply_job_template") {
      if (!node.config.templateId)
        add("invalid_node_config", node.id, undefined, { field: "templateId", reason: "required" });
      const unassigned = Object.values(node.config.stepAssignments ?? {}).some((row) =>
        row.assignmentMode === "direct"
          ? !row.assigneeWorkosUserId?.trim()
          : !(row.assignTo ?? []).some((entry) => entry.value.trim()),
      );
      if (unassigned)
        add("invalid_node_config", node.id, undefined, {
          field: "stepAssignments",
          reason: "required",
        });
    }
    // A step that takes its files from an earlier step needs one that reports its work: an
    // earlier localisation step with a scope of its own.
    if (
      (node.config.kind === "action.machine_translate" ||
        node.config.kind === "action.create_task" ||
        node.config.kind === "action.apply_job_template" ||
        node.config.kind === "action.check_progress" ||
        node.config.kind === "action.run_qa") &&
      node.config.scope
    ) {
      const scope = node.config.scope;
      if (scope.files.mode === "step") {
        const source = nodes.get(scope.files.nodeId);
        if (
          !source ||
          !workflowAncestors(definition, node.id).has(source.id) ||
          !nodeHasWorkScope(source)
        )
          add("invalid_node_config", node.id, undefined, { field: "scope", reason: "invalid" });
      }
      if (
        scope.files.mode === "patterns" &&
        scope.files.patterns.some((pattern) =>
          sourcePathPatternError(
            pattern,
            scope.files.mode === "patterns" ? (scope.files.syntax ?? "glob") : "glob",
          ),
        )
      )
        add("invalid_node_config", node.id, undefined, { field: "scope", reason: "invalid" });
    }
    // Choosing who by rules with no rule that names anyone would stop every run at this step.
    if (
      node.config.kind === "action.create_task" &&
      node.config.assignmentMode === "rules" &&
      (node.config.fallbackAssigneeIds ?? []).length === 0 &&
      !(node.config.rules ?? []).some((rule) => rule.assigneeIds.length > 0)
    )
      add("invalid_node_config", node.id, undefined, { field: "rules", reason: "required" });
    // A pattern that cannot be used matches no file, so the workflow would never start.
    if (node.config.kind === "trigger.source_upload") {
      const syntax = node.config.pathSyntax ?? "glob";
      if (
        (node.config.pathPatterns ?? []).some((pattern) => sourcePathPatternError(pattern, syntax))
      )
        add("invalid_trigger_config", node.id, undefined, {
          field: "pathPatterns",
          reason: "invalid",
        });
    }
    // Every finished task of the trigger's project would be sent back into that project.
    if (
      node.config.kind === "action.translation_as_source" &&
      node.config.destinationProjectId &&
      jobTrigger?.config.kind === "trigger.job_changed" &&
      jobTrigger.config.projectId === node.config.destinationProjectId
    ) {
      add("translation_as_source_same_project", node.id, undefined, {
        field: "destinationProjectId",
      });
    }
    for (const field of node.outputFields ?? [])
      if (
        field.path.split(".").some((key) => ["__proto__", "constructor", "prototype"].includes(key))
      )
        add("invalid_node_config", node.id);
    for (const [name, binding] of Object.entries(node.inputs ?? {})) {
      const field = inputFields.find((field) => field.name === name);
      let invalid =
        !field &&
        node.type !== "logic.set" &&
        !(node.type === "logic.merge" && name.startsWith("value.")) &&
        !(node.type === "action.http" && /^(headers|body)\./.test(name));
      if (
        /^(headers\.(authorization|x-api-key|cookie)|body\..*(token|password|secret))$/i.test(
          name,
        ) &&
        binding.kind !== "secret"
      )
        invalid = true;
      if (binding.kind === "literal" && field && !matchesWorkflowType(binding.value, field.type))
        invalid = true;
      if (node.config.kind === "logic.select_path" && name === "path") {
        if (binding.kind === "literal" && !isValidSelectPath(binding.value)) invalid = true;
        if (binding.kind !== "literal" && binding.kind !== "reference") invalid = true;
      }
      if (binding.kind === "reference") {
        if (!checkReference(node, binding)) invalid = true;
        const source = nodes.get(binding.nodeId);
        const output = source
          ? getWorkflowOutputFields(source).find((field) => field.path === binding.path.join("."))
          : undefined;
        if (
          output &&
          field &&
          output.type !== "unknown" &&
          field.type !== "unknown" &&
          output.type !== field.type
        )
          invalid = true;
      }
      if (
        binding.kind === "secret" &&
        !(node.type === "action.http" && /^(headers|body)\./.test(name))
      )
        invalid = true;
      if (binding.kind === "template")
        for (const match of binding.template.matchAll(/\{\{\s*nodes\.([^}.]+)\.([^}]+?)\s*\}\}/g))
          if (
            !checkReference(node, {
              kind: "reference",
              nodeId: match[1]!,
              path: match[2]!.trim().split("."),
            })
          )
            invalid = true;
      if (invalid) add("invalid_binding", node.id, undefined, { field: name, reason: "invalid" });
    }
    for (const binding of Object.values(node.collect ?? {}))
      if (
        binding.kind === "secret" ||
        (binding.kind === "reference" && !checkReference(node, binding, true))
      )
        add("invalid_binding", node.id);
    if (
      node.type !== "logic.for_each" &&
      node.type !== "logic.array_transform" &&
      node.type !== "logic.retry" &&
      node.type !== "logic.try_catch" &&
      (node.bodyNodeIds || node.collect)
    )
      add("invalid_loop", node.id);
    if (hasLiteralHttpCredentials(node))
      add("invalid_node_config", node.id, undefined, { reason: "literal_credential" });
  }
  return issues;
}
