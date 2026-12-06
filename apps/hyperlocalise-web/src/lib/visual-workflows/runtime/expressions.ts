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
import type { VisualWorkflowExecutionContext } from "./context";

const TEMPLATE_PATTERN = /\{\{\s*([^}]+?)\s*\}\}/g;

function readPath(root: Record<string, unknown>, path: string): unknown {
  const segments = path
    .split(".")
    .map((segment) => segment.trim())
    .filter(Boolean);
  let current: unknown = root;

  for (const segment of segments) {
    if (typeof current !== "object" || current === null) {
      return undefined;
    }
    if (
      ["__proto__", "constructor", "prototype"].includes(segment) ||
      !Object.hasOwn(current, segment)
    )
      return undefined;
    current = (current as Record<string, unknown>)[segment];
  }

  return current;
}

function resolveExpressionPath(path: string, context: VisualWorkflowExecutionContext): unknown {
  const trimmed = path.trim();
  if (trimmed.startsWith("trigger.")) {
    return readPath({ trigger: context.trigger }, trimmed);
  }
  if (trimmed.startsWith("nodes.")) {
    return readPath({ nodes: context.nodes }, trimmed);
  }
  return undefined;
}

/**
 * A list block: `{{#each <path> limit=N}} … {{/each}}`. The text between the tags is repeated for
 * each item of the list, one per line. Blocks do not nest: a block ends at the first `{{/each}}`.
 */
export const VISUAL_WORKFLOW_EACH_BLOCK_PATTERN =
  /\{\{\s*#each\s+([^\s}]+)(?:\s+limit\s*=\s*(\d+))?\s*\}\}([\s\S]*?)\{\{\s*\/each\s*\}\}/g;

/** Items a list block prints when it names no `limit`. */
export const EACH_BLOCK_DEFAULT_LIMIT = 10;
/** The most items a list block prints, whatever `limit` it names. */
export const EACH_BLOCK_MAX_LIMIT = 100;

export type VisualWorkflowTemplateOptions = {
  /**
   * How a list of plain values prints: as JSON (the default, which settings, conditions and
   * requests read back), or joined by ", " for text a person reads, such as a message.
   */
  arrays?: "json" | "joined";
};

function isPrimitive(value: unknown): value is string | number | boolean {
  return typeof value === "string" || typeof value === "number" || typeof value === "boolean";
}

function stringifyResolvedValue(value: unknown, options?: VisualWorkflowTemplateOptions): string {
  if (value === null || value === undefined) {
    return "";
  }
  if (typeof value === "string") {
    return value;
  }
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  if (
    options?.arrays === "joined" &&
    Array.isArray(value) &&
    value.length > 0 &&
    value.every(isPrimitive)
  ) {
    return value.map(String).join(", ");
  }
  return JSON.stringify(value);
}

function isEachItemPath(path: string): boolean {
  return path === "item" || path.startsWith("item.");
}

function renderEachBlock(
  block: { path: string; limit: string | undefined; body: string },
  context: VisualWorkflowExecutionContext,
  options?: VisualWorkflowTemplateOptions,
): string {
  const value = resolveExpressionPath(block.path, context);
  if (value === undefined) throw new Error("missing_workflow_input");
  if (value === null) return "";
  const items: unknown[] = Array.isArray(value) ? value : [value];
  const requested = block.limit === undefined ? EACH_BLOCK_DEFAULT_LIMIT : Number(block.limit);
  const limit = Math.min(Math.max(requested, 1), EACH_BLOCK_MAX_LIMIT);
  // The line breaks that only set the tags on their own lines are not part of each line.
  const body = block.body.replace(/^[ \t]*\r?\n/, "").replace(/\r?\n[ \t]*$/, "");
  const lines = items.slice(0, limit).map((item) =>
    body.replace(TEMPLATE_PATTERN, (_match, expression: string) => {
      const path = expression.trim();
      if (!isEachItemPath(path)) {
        const outer = resolveExpressionPath(path, context);
        if (outer === undefined) throw new Error("missing_workflow_input");
        return stringifyResolvedValue(outer, options);
      }
      // A field one item lacks prints as nothing, so one sparse item does not stop the message.
      const field = path === "item" ? item : readPath({ item }, path);
      return stringifyResolvedValue(field, options);
    }),
  );
  if (items.length > limit) lines.push(`and ${items.length - limit} more`);
  return lines.join("\n");
}

export function resolveVisualWorkflowTemplate(
  template: string,
  context: VisualWorkflowExecutionContext,
  options?: VisualWorkflowTemplateOptions,
): string {
  // Each part is rendered once: text a value prints is never read again as a template.
  let rendered = "";
  let last = 0;
  const plain = (text: string) =>
    text.replace(TEMPLATE_PATTERN, (_match, expression: string) => {
      const value = resolveExpressionPath(expression, context);
      if (value === undefined) throw new Error("missing_workflow_input");
      return stringifyResolvedValue(value, options);
    });
  for (const match of template.matchAll(VISUAL_WORKFLOW_EACH_BLOCK_PATTERN)) {
    const start = match.index ?? 0;
    rendered += plain(template.slice(last, start));
    rendered += renderEachBlock(
      { path: match[1]!, limit: match[2], body: match[3] ?? "" },
      context,
      options,
    );
    last = start + match[0].length;
  }
  return rendered + plain(template.slice(last));
}

export function resolveVisualWorkflowCollection(
  template: unknown,
  context: VisualWorkflowExecutionContext,
): unknown[] {
  if (Array.isArray(template)) return template;
  if (typeof template !== "string") throw new Error("workflow_collection_must_be_array");
  const match = template.trim().match(/^\{\{\s*([^}]+?)\s*\}\}$/);
  let value: unknown;
  if (match?.[1]) value = resolveExpressionPath(match[1], context);
  else {
    try {
      value = JSON.parse(template);
    } catch {
      throw new Error("workflow_collection_must_be_array");
    }
  }
  if (!Array.isArray(value)) throw new Error("workflow_collection_must_be_array");
  return value;
}

export function evaluateVisualWorkflowCondition(
  condition: string,
  context: VisualWorkflowExecutionContext,
  alreadyResolved = false,
): boolean {
  const resolved = (
    alreadyResolved ? condition : resolveVisualWorkflowTemplate(condition, context)
  ).trim();
  if (!resolved) {
    return false;
  }

  const comparisonMatch = resolved.match(/^(.+?)\s*(===|!==|==|!=|>=|<=|>|<)\s*(.+)$/);
  if (comparisonMatch) {
    const left = comparisonMatch[1]?.trim() ?? "";
    const operator = comparisonMatch[2] ?? "==";
    const right = comparisonMatch[3]?.trim() ?? "";
    const leftNumber = Number(left);
    const rightNumber = Number(right);
    const numericComparison =
      left.length > 0 &&
      right.length > 0 &&
      Number.isFinite(leftNumber) &&
      Number.isFinite(rightNumber);

    if (numericComparison) {
      switch (operator) {
        case "===":
        case "==":
          return leftNumber === rightNumber;
        case "!==":
        case "!=":
          return leftNumber !== rightNumber;
        case ">":
          return leftNumber > rightNumber;
        case ">=":
          return leftNumber >= rightNumber;
        case "<":
          return leftNumber < rightNumber;
        case "<=":
          return leftNumber <= rightNumber;
      }
    }

    switch (operator) {
      case "===":
      case "==":
        return left === right;
      case "!==":
      case "!=":
        return left !== right;
      default:
        return false;
    }
  }

  const lowered = resolved.toLowerCase();
  if (lowered === "true" || lowered === "yes" || lowered === "1") {
    return true;
  }
  if (lowered === "false" || lowered === "no" || lowered === "0") {
    return false;
  }

  return true;
}
