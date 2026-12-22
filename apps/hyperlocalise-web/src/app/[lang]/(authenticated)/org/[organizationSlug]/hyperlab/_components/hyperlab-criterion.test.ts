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
import { expect, test } from "vite-plus/test";

import type { ExperimentCriterionMatch } from "@/lib/database/schema/experiments";

import {
  criterionToRuleGroup,
  matchesCriterion,
  ruleProblem,
  sampleVisitor,
  ruleGroupToCriterion,
  summarizeCriterion,
} from "./hyperlab-criterion";

test("drops empty rules when saving an audience", () => {
  expect(
    ruleGroupToCriterion({
      type: "and",
      rules: [
        { type: "attribute", name: "country", match: "exact", value: "JP" },
        { type: "attribute", name: "", match: "exact", value: "" },
      ],
      nested: [],
    }),
  ).toEqual({
    type: "attribute",
    name: "country",
    match: "exact",
    value: "JP",
  });
});

test("returns null for a blank audience", () => {
  expect(ruleGroupToCriterion({ type: "or", rules: [], nested: [] })).toBeNull();
});

test("summarizes a marketer-readable audience", () => {
  const criterion = {
    type: "and" as const,
    children: [
      { type: "attribute" as const, name: "country", match: "exact" as const, value: "JP" },
      { type: "attribute" as const, name: "plan", match: "exact" as const, value: "pro" },
    ],
  };
  expect(summarizeCriterion(criterion)).toBe("Country is JP and Plan is pro");
  expect(criterionToRuleGroup(criterion).rules).toHaveLength(2);
});

test("round-trips nested audience groups without dropping them", () => {
  const criterion = {
    type: "and" as const,
    children: [
      { type: "attribute" as const, name: "country", match: "exact" as const, value: "JP" },
      {
        type: "or" as const,
        children: [
          { type: "attribute" as const, name: "plan", match: "exact" as const, value: "pro" },
          { type: "attribute" as const, name: "plan", match: "exact" as const, value: "ent" },
        ],
      },
    ],
  };
  const group = criterionToRuleGroup(criterion);
  expect(group.rules).toHaveLength(1);
  expect(group.nested).toHaveLength(1);
  expect(ruleGroupToCriterion(group)).toEqual(criterion);
  expect(summarizeCriterion(criterion)).toBe("Country is JP and (Plan is pro or Plan is ent)");
});

test("round-trips a not root without rewriting it", () => {
  const criterion = {
    type: "not" as const,
    children: [
      { type: "attribute" as const, name: "country", match: "exact" as const, value: "US" },
    ],
  };
  expect(ruleGroupToCriterion(criterionToRuleGroup(criterion))).toEqual(criterion);
  expect(summarizeCriterion(criterion)).toBe("not Country is US");
});

const rule = (
  name: string,
  match: ExperimentCriterionMatch,
  value?: string | number | string[],
) => ({
  type: "attribute" as const,
  name,
  match,
  ...(value === undefined ? {} : { value }),
});

test("saves a number for number conditions and refuses text", () => {
  expect(
    ruleGroupToCriterion({ type: "and", rules: [rule("age", "gte", "18")], nested: [] }),
  ).toEqual(rule("age", "gte", 18));
  expect(ruleProblem(rule("age", "gt", "adult"))).toBe("number");
  expect(ruleProblem(rule("age", "gt", ""))).toBe("value");
  expect(ruleProblem(rule(" ", "exact", "JP"))).toBe("name");
  expect(ruleProblem(rule("country", "in", " , "))).toBe("value");
  expect(ruleProblem(rule("country", "is_null"))).toBeNull();
});

test.each([
  [rule("country", "exact", "FR"), { country: "FR" }, true],
  [rule("country", "exact", "FR"), { country: "fr" }, false],
  [rule("country", "exact", "FR"), {}, false],
  [rule("country", "in", ["FR", "BE"]), { country: "BE" }, true],
  [rule("age", "gte", 18), { age: "18" }, true],
  [rule("age", "gt", 18), { age: "18" }, false],
  [rule("age", "gt", 18), { age: "old" }, false],
  [rule("plan", "is_null"), { plan: " " }, true],
  [rule("plan", "is_not_null"), { plan: "pro" }, true],
  [rule("tags", "contains_any", ["b"]), { tags: "a, b" }, true],
  [rule("url", "contains_substring", "sale"), { url: "/sale/1" }, true],
])("tests a visitor against %j", (criterion, values, expected) => {
  expect(matchesCriterion(criterion, sampleVisitor(criterion, values))).toBe(expected);
});

test("tests groups, and matches everyone without rules", () => {
  const fr = rule("country", "exact", "FR");
  const pro = rule("plan", "exact", "pro");
  expect(matchesCriterion({ type: "and", children: [fr, pro] }, { country: "FR" })).toBe(false);
  expect(matchesCriterion({ type: "or", children: [fr, pro] }, { country: "FR" })).toBe(true);
  expect(matchesCriterion({ type: "not", children: [fr] }, { country: "FR" })).toBe(false);
  expect(matchesCriterion(null, {})).toBe(true);
});
