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

import {
  projectBranchesFeatureFixture,
  projectBranchesMergedFixture,
  projectBranchesTreeFixture,
  projectBranchesWithHistoryFixture,
} from "./branches.fixture";
import {
  branchNameProblem,
  branchTree,
  typedBranchName,
  type BranchFilters,
  type BranchNode,
} from "./project-branch";

describe("branchNameProblem", () => {
  it.each([
    ["feature/checkout", null],
    ["v1.2", null],
    ["/release/", null],
    // A merged branch gives its name back.
    [projectBranchesMergedFixture.name, null],
    ["main", "taken"],
    ["feature//cart", "invalid"],
    ["-release", "invalid"],
    [".release", "invalid"],
    ["release-", "invalid"],
    ["größe", "invalid"],
  ])("says %s is %s", (name, problem) => {
    expect(branchNameProblem(name, projectBranchesWithHistoryFixture)).toBe(problem);
  });
});

it("turns spaces into dashes", () => {
  expect(typedBranchName("  winter  sale ")).toBe("winter-sale-");
});

describe("branchTree", () => {
  /** One line for each branch, with a step for each level and brackets when it doesn't match. */
  const draw = (nodes: BranchNode[], step = ""): string[] =>
    nodes.flatMap(({ branch: { name }, isMatch, children }) => [
      step + (isMatch ? name : `(${name})`),
      ...draw(children, `${step}- `),
    ]);
  const find = (filters: Partial<BranchFilters>, branches = projectBranchesTreeFixture) =>
    draw(branchTree(branches, { view: "all", query: "", ...filters }));

  it("puts each branch under the one it came from, and merged ones last", () => {
    expect(find({})).toEqual([
      "main",
      "- feature-checkout",
      "- - feature-apple-pay",
      "- campaign/winter-sale-2027",
      "- release-ios",
    ]);
  });

  it("finds branches by title, name and maker, and keeps the ones above them", () => {
    expect(find({ query: "HANA apple" })).toEqual([
      "(main)",
      "- (feature-checkout)",
      "- - feature-apple-pay",
    ]);
    expect(find({ view: "merged" })).toEqual(["(main)", "- release-ios"]);
    expect(find({ query: "nothing" })).toEqual([]);
  });

  it("still shows branches whose parent is gone or goes in a circle", () => {
    const branch = (id: string, baseBranchId: string) => ({
      ...projectBranchesFeatureFixture,
      id,
      name: id,
      baseBranchId,
    });
    expect(find({}, [branch("lost", "gone"), branch("a", "b"), branch("b", "a")])).toEqual([
      "lost",
      "a",
      "- b",
    ]);
  });
});
