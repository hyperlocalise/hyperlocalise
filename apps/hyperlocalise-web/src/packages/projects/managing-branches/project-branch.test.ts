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
  projectBranchesFixture,
  projectBranchesMergedFixture,
  projectBranchesWithHistoryFixture,
} from "./branches.fixture";
import { branchNameProblem, filterBranches, typedBranchName } from "./project-branch";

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

it("finds branches by title, name and maker, and puts merged ones last", () => {
  const found = (query: string) =>
    filterBranches([projectBranchesMergedFixture, ...projectBranchesFixture], {
      view: "all",
      query,
    }).map(({ name }) => name);
  expect(found("")).toEqual(["main", "feature-checkout", "release-ios"]);
  expect(found("LENA ios")).toEqual(["release-ios"]);
});
