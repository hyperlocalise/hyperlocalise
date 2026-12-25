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
/** How a rule compares an attribute of a visitor with its value. */
export type ExperimentCriterionMatch =
  | "exact"
  | "gt"
  | "gte"
  | "lt"
  | "lte"
  | "is_null"
  | "is_not_null"
  | "in"
  | "contains_substring"
  | "contains_any"
  | "contains_substring_any";

export type ExperimentCriterionAttributeNode = {
  type: "attribute";
  name: string;
  match: ExperimentCriterionMatch;
  value?: string | number | boolean | string[];
};

/** Who is in an audience, as it is saved. */
export type ExperimentCriterionNode =
  | { type: "and" | "or" | "not"; children: ExperimentCriterionNode[] }
  | ExperimentCriterionAttributeNode;

export const HYPERLAB_ATTRIBUTE_PRESETS = [
  { name: "country", label: "Country" },
  { name: "locale", label: "Language" },
  { name: "region", label: "Region" },
  { name: "plan", label: "Plan" },
  { name: "device", label: "Device" },
  { name: "utm_source", label: "Traffic source" },
  { name: "utm_campaign", label: "Campaign name" },
] as const;

export const HYPERLAB_MATCH_OPTIONS: Array<{
  value: ExperimentCriterionMatch;
  label: string;
  needsValue: boolean;
  multi: boolean;
}> = [
  { value: "exact", label: "is", needsValue: true, multi: false },
  { value: "contains_substring", label: "contains", needsValue: true, multi: false },
  { value: "in", label: "is one of", needsValue: true, multi: true },
  { value: "gt", label: "is greater than", needsValue: true, multi: false },
  { value: "gte", label: "is at least", needsValue: true, multi: false },
  { value: "lt", label: "is less than", needsValue: true, multi: false },
  { value: "lte", label: "is at most", needsValue: true, multi: false },
  { value: "is_null", label: "is empty", needsValue: false, multi: false },
  { value: "is_not_null", label: "is not empty", needsValue: false, multi: false },
];

export type HyperlabRuleGroup = {
  type: "and" | "or";
  rules: ExperimentCriterionAttributeNode[];
  nested: ExperimentCriterionNode[];
};

export function emptyRuleGroup(): HyperlabRuleGroup {
  return { type: "or", rules: [], nested: [] };
}

export function emptyAttributeRule(): ExperimentCriterionAttributeNode {
  return {
    type: "attribute",
    name: "country",
    match: "exact",
    value: "",
  };
}

export function criterionToRuleGroup(criterion: unknown): HyperlabRuleGroup {
  if (!criterion || typeof criterion !== "object") {
    return emptyRuleGroup();
  }
  const node = criterion as ExperimentCriterionNode;
  if (node.type === "attribute") {
    return { type: "or", rules: [node], nested: [] };
  }
  if (node.type === "and" || node.type === "or") {
    return {
      type: node.type,
      rules: node.children.filter(
        (child): child is ExperimentCriterionAttributeNode => child.type === "attribute",
      ),
      nested: node.children.filter((child) => child.type !== "attribute"),
    };
  }
  return { type: "or", rules: [], nested: [node] };
}

export function ruleGroupToCriterion(group: HyperlabRuleGroup): ExperimentCriterionNode | null {
  const rules = group.rules
    .map(normalizeAttributeRule)
    .filter((rule): rule is ExperimentCriterionAttributeNode => rule !== null);
  const nested = group.nested ?? [];
  const children: ExperimentCriterionNode[] = [...rules, ...nested];
  if (children.length === 0) {
    return null;
  }
  if (children.length === 1) {
    return children[0];
  }
  return { type: group.type, children };
}

function normalizeAttributeRule(
  rule: ExperimentCriterionAttributeNode,
): ExperimentCriterionAttributeNode | null {
  const name = rule.name.trim();
  if (!name) {
    return null;
  }
  if (rule.match === "is_null" || rule.match === "is_not_null") {
    return { type: "attribute", name, match: rule.match };
  }
  if (
    rule.match === "in" ||
    rule.match === "contains_any" ||
    rule.match === "contains_substring_any"
  ) {
    const values = Array.isArray(rule.value)
      ? rule.value.map((value) => value.trim()).filter(Boolean)
      : String(rule.value ?? "")
          .split(",")
          .map((value) => value.trim())
          .filter(Boolean);
    if (values.length === 0) {
      return null;
    }
    return { type: "attribute", name, match: rule.match, value: values };
  }
  if (rule.value === undefined || rule.value === "") {
    return null;
  }
  if (isNumericMatch(rule.match)) {
    // Text never compares as a number, so the rule would save and then match nobody.
    const value = toNumber(rule.value);
    return value === null ? null : { type: "attribute", name, match: rule.match, value };
  }
  return { type: "attribute", name, match: rule.match, value: rule.value };
}

function isNumericMatch(match: ExperimentCriterionMatch) {
  return match === "gt" || match === "gte" || match === "lt" || match === "lte";
}

function toNumber(value: unknown): number | null {
  const number =
    typeof value === "number"
      ? value
      : typeof value === "string" && value.trim() !== ""
        ? Number(value)
        : Number.NaN;
  return Number.isFinite(number) ? number : null;
}

export type RuleProblem = "name" | "value" | "number";

/** Why a rule cannot be saved, or null. `ruleGroupToCriterion` would leave such a rule out. */
export function ruleProblem(rule: ExperimentCriterionAttributeNode): RuleProblem | null {
  if (!rule.name.trim()) {
    return "name";
  }
  if (normalizeAttributeRule(rule) !== null) {
    return null;
  }
  return isNumericMatch(rule.match) && attributeValueToInput(rule).trim() !== ""
    ? "number"
    : "value";
}

export function countRules(criterion: unknown): number {
  if (!criterion || typeof criterion !== "object") {
    return 0;
  }
  const node = criterion as ExperimentCriterionNode;
  return node.type === "attribute"
    ? 1
    : node.children.reduce((total, child) => total + countRules(child), 0);
}

export function attributeValueToInput(rule: ExperimentCriterionAttributeNode): string {
  if (Array.isArray(rule.value)) {
    return rule.value.join(", ");
  }
  if (rule.value === undefined || rule.value === null) {
    return "";
  }
  return String(rule.value);
}

export function summarizeCriterion(criterion: unknown): string {
  if (!criterion || typeof criterion !== "object") {
    return "";
  }
  return summarizeCriterionNode(criterion as ExperimentCriterionNode);
}

function summarizeCriterionNode(node: ExperimentCriterionNode): string {
  if (node.type === "attribute") {
    const preset = HYPERLAB_ATTRIBUTE_PRESETS.find((item) => item.name === node.name);
    const name = preset?.label ?? node.name;
    const match =
      HYPERLAB_MATCH_OPTIONS.find((item) => item.value === node.match)?.label ?? node.match;
    const value = attributeValueToInput(node);
    return value ? `${name} ${match} ${value}` : `${name} ${match}`;
  }
  const parts = node.children.map(summarizeCriterionNode).filter(Boolean);
  if (parts.length === 0) {
    return "";
  }
  if (node.type === "not") {
    return parts.length === 1 ? `not ${parts[0]}` : `not (${parts.join(" and ")})`;
  }
  const joiner = node.type === "and" ? " and " : " or ";
  if (parts.length === 1) {
    return parts[0];
  }
  return parts
    .map((part) => (part.includes(" and ") || part.includes(" or ") ? `(${part})` : part))
    .join(joiner);
}

/** Every visitor detail the rules read, nested groups included. */
export function criterionAttributeNames(criterion: unknown): string[] {
  if (!criterion || typeof criterion !== "object") {
    return [];
  }
  const node = criterion as ExperimentCriterionNode;
  if (node.type === "attribute") {
    return [node.name];
  }
  return Array.isArray(node.children)
    ? [...new Set(node.children.flatMap((child) => criterionAttributeNames(child)))]
    : [];
}

/** The kinds of value a rule may compare one visitor detail with. */
function valueKinds(
  node: ExperimentCriterionNode,
  name: string,
): Set<"number" | "boolean" | "list"> {
  if (node.type !== "attribute") {
    return new Set(node.children.flatMap((child) => [...valueKinds(child, name)]));
  }
  if (node.name !== name) {
    return new Set();
  }
  if (node.match === "contains_any") {
    return new Set(["list"]);
  }
  if (isNumericMatch(node.match) || typeof node.value === "number") {
    return new Set(["number"]);
  }
  return new Set(typeof node.value === "boolean" ? (["boolean"] as const) : []);
}

type SampleValue = string | number | boolean | string[];
export type SampleVisitor = Partial<Record<string, SampleValue>>;

/**
 * The visitor an app would send for these sample values. Each is given the type the rules expect.
 * An empty field is a detail the app does not send.
 */
export function sampleVisitor(
  criterion: ExperimentCriterionNode | null,
  values: Readonly<Record<string, string>>,
): SampleVisitor {
  const visitor: SampleVisitor = {};
  for (const name of criterionAttributeNames(criterion)) {
    const text = (values[name] ?? "").trim();
    if (!criterion || text === "") {
      continue;
    }
    const kinds = valueKinds(criterion, name);
    const number = kinds.has("number") ? toNumber(text) : null;
    if (number !== null) {
      visitor[name] = number;
    } else if (kinds.has("boolean") && (text === "true" || text === "false")) {
      visitor[name] = text === "true";
    } else if (kinds.has("list")) {
      visitor[name] = text
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean);
    } else {
      visitor[name] = text;
    }
  }
  return visitor;
}

/** The same answer `internal/experiment/criterion.go` gives an app. No rules match everyone. */
export function matchesCriterion(
  criterion: ExperimentCriterionNode | null,
  visitor: Readonly<SampleVisitor>,
): boolean {
  if (!criterion) {
    return true;
  }
  switch (criterion.type) {
    case "and":
      return criterion.children.every((child) => matchesCriterion(child, visitor));
    case "or":
      return criterion.children.some((child) => matchesCriterion(child, visitor));
    case "not":
      return !criterion.children[0] || !matchesCriterion(criterion.children[0], visitor);
    case "attribute":
      return matchesAttribute(criterion, visitor[criterion.name]);
  }
}

function matchesAttribute(
  rule: ExperimentCriterionAttributeNode,
  value: SampleValue | undefined,
): boolean {
  if (rule.match === "is_null") {
    return value === undefined;
  }
  if (value === undefined) {
    return false;
  }
  const expected = Array.isArray(rule.value) ? rule.value : [String(rule.value)];
  switch (rule.match) {
    case "is_not_null":
      return true;
    case "exact":
      return value === rule.value;
    case "in":
      return expected.includes(String(value));
    case "contains_any":
      return (Array.isArray(value) ? value.map(String) : [String(value)]).some((item) =>
        expected.includes(item),
      );
    case "contains_substring":
    case "contains_substring_any":
      return typeof value === "string" && expected.some((item) => value.includes(item));
    default: {
      if (typeof value !== "number" || typeof rule.value !== "number") {
        return false;
      }
      return rule.match === "gt"
        ? value > rule.value
        : rule.match === "gte"
          ? value >= rule.value
          : rule.match === "lt"
            ? value < rule.value
            : value <= rule.value;
    }
  }
}
