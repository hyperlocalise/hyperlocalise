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
import type { ProjectBranch } from "./project-branch";

const mainBranchId = "11111111-1111-4111-8111-111111111111";
const featureBranchId = "22222222-2222-4222-8222-222222222222";
const releaseBranchId = "33333333-3333-4333-8333-333333333333";

function createProjectBranch(overrides: Partial<ProjectBranch>): ProjectBranch {
  return {
    id: mainBranchId,
    name: "main",
    title: null,
    isDefault: true,
    isProtected: false,
    status: "active",
    fileCount: 12,
    keyCount: 86,
    ...overrides,
  };
}

export const projectBranchesMainFixture = createProjectBranch({});

export const projectBranchesFeatureFixture = createProjectBranch({
  id: featureBranchId,
  name: "feature-checkout",
  title: "Checkout",
  isDefault: false,
  fileCount: 14,
  keyCount: 91,
});

export const projectBranchesProtectedFixture = createProjectBranch({
  id: featureBranchId,
  name: "feature-checkout",
  title: "Checkout",
  isDefault: false,
  isProtected: true,
  fileCount: 14,
  keyCount: 91,
});

export const projectBranchesMergedFixture = createProjectBranch({
  id: releaseBranchId,
  name: "release-ios",
  title: "iOS release",
  isDefault: false,
  status: "merged",
  fileCount: 0,
  keyCount: 0,
});

export const projectBranchesFixture: ProjectBranch[] = [
  projectBranchesMainFixture,
  projectBranchesFeatureFixture,
];

export const projectBranchesWithHistoryFixture: ProjectBranch[] = [
  projectBranchesMainFixture,
  projectBranchesFeatureFixture,
  projectBranchesMergedFixture,
];

export const nativeProjectBranchOptionsFixture = [
  { name: "main", title: null as string | null },
  { name: "feature-checkout", title: "Feature checkout" },
];
