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
import type { GoSvcRequestOptions } from "./go-svc-client.types";
import { runOperation } from "./go-svc-operation";
import { orgPath, type GoSvcRequest } from "./go-svc-request";

/** A version branch of a native project, as go-svc returns it. */
export type ProjectBranchRecord = {
  id: string;
  projectId: string;
  name: string;
  title: string | null;
  baseBranchId: string | null;
  isDefault: boolean;
  isProtected: boolean;
  status: "active" | "merged";
  lastSyncedAt: string | null;
  createdByUserId: string | null;
  mergedAt: string | null;
  mergedIntoBranchId: string | null;
  createdAt: string;
  updatedAt: string;
  fileCount: number;
  keyCount: number;
};

/** One entry of the branch picker: a native project's active branches, or a TMS project's. */
export type ProjectBranchOption = {
  name: string;
  title: string | null;
};

export type ProjectBranchMergeTranslation = { locale: string; text: string; status: string };

export type ProjectBranchMergeChange = {
  /** `removed`: the branch removed a string the target still has. */
  kind: "added" | "changed" | "conflicted" | "removed";
  sourcePath: string | null;
  key: string;
  sourceText: string;
  targetSourceText: string | null;
  /** The source text changed on the branch alone and is written. */
  sourceChanged: boolean;
  /** Both sides changed the source text; written only with `use_branch`. */
  sourceConflicted: boolean;
  /** Written: changed on the branch alone. */
  translations: ProjectBranchMergeTranslation[];
  /** Changed on both sides; written only with `use_branch`. */
  conflictedTranslations: ProjectBranchMergeTranslation[];
};

type CreateProjectBranchBody = {
  name: string;
  title?: string | null;
  baseBranchName?: string;
  clone?: boolean;
};

type MergeProjectBranchBody = {
  strategy: ProjectBranchConflictStrategy;
  targetName?: string;
  deleteAfter?: boolean;
  /** Hide on the target the strings the branch removed. */
  propagateRemovals?: boolean;
};

/** How a merge or sync settles a string both branches changed. */
export type ProjectBranchConflictStrategy = "use_branch" | "use_base";

export class GoSvcProjectBranchApi {
  constructor(private readonly request: GoSvcRequest) {}

  list(organizationSlug: string, projectId: string, options: GoSvcRequestOptions = {}) {
    return this.request.json<{ branches: ProjectBranchRecord[]; canManage: boolean }>(
      branchesPath(organizationSlug, projectId),
      options,
    );
  }

  /** Lists the branches the files, screenshots and editor pickers offer. */
  pickerOptions(organizationSlug: string, projectId: string, options: GoSvcRequestOptions = {}) {
    return this.request.json<{ branches: ProjectBranchOption[] }>(
      orgPath(organizationSlug, "projects", projectId, "files", "branches"),
      options,
    );
  }

  create(
    organizationSlug: string,
    projectId: string,
    body: CreateProjectBranchBody,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ branch: ProjectBranchRecord }>(
      branchesPath(organizationSlug, projectId),
      { method: "POST", body, ...options },
    );
  }

  /** Creates a branch of any size. Large ones take minutes. */
  createAndWait(
    organizationSlug: string,
    projectId: string,
    body: CreateProjectBranchBody,
    options: GoSvcRequestOptions = {},
  ) {
    return runOperation<{ branch: { id: string; name: string } }>(
      this.request,
      organizationSlug,
      branchesPath(organizationSlug, projectId),
      body,
      options,
    );
  }

  update(
    organizationSlug: string,
    projectId: string,
    branchName: string,
    body: { title?: string | null; isProtected?: boolean },
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ branch: ProjectBranchRecord }>(
      branchesPath(organizationSlug, projectId, branchName),
      { method: "PATCH", body, ...options },
    );
  }

  delete(
    organizationSlug: string,
    projectId: string,
    branchName: string,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.empty(branchesPath(organizationSlug, projectId, branchName), {
      method: "DELETE",
      ...options,
    });
  }

  previewMerge(
    organizationSlug: string,
    projectId: string,
    branchName: string,
    query: { targetName?: string } = {},
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ changes: ProjectBranchMergeChange[] }>(
      branchesPath(organizationSlug, projectId, branchName, "merge"),
      { query, ...options },
    );
  }

  merge(
    organizationSlug: string,
    projectId: string,
    branchName: string,
    body: MergeProjectBranchBody,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ branch: ProjectBranchRecord }>(
      branchesPath(organizationSlug, projectId, branchName, "merge"),
      { method: "POST", body, ...options },
    );
  }

  /** Merges a branch of any size, and returns the branch merged into. */
  mergeAndWait(
    organizationSlug: string,
    projectId: string,
    branchName: string,
    body: MergeProjectBranchBody,
    options: GoSvcRequestOptions = {},
  ) {
    return runOperation<{ branch: { id: string; name: string } }>(
      this.request,
      organizationSlug,
      branchesPath(organizationSlug, projectId, branchName, "merge"),
      body,
      options,
    );
  }

  sync(
    organizationSlug: string,
    projectId: string,
    branchName: string,
    body: { strategy: ProjectBranchConflictStrategy },
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ branch: ProjectBranchRecord }>(
      branchesPath(organizationSlug, projectId, branchName, "sync"),
      { method: "POST", body, ...options },
    );
  }

  /** Syncs a branch of any size from its parent, and returns the branch. */
  syncAndWait(
    organizationSlug: string,
    projectId: string,
    branchName: string,
    body: { strategy: ProjectBranchConflictStrategy },
    options: GoSvcRequestOptions = {},
  ) {
    return runOperation<{ branch: { id: string; name: string } }>(
      this.request,
      organizationSlug,
      branchesPath(organizationSlug, projectId, branchName, "sync"),
      body,
      options,
    );
  }
}

// A branch name such as "feature/checkout" is one path segment: orgPath encodes its slash.
function branchesPath(organizationSlug: string, projectId: string, ...segments: string[]) {
  return orgPath(organizationSlug, "projects", projectId, "branches", ...segments);
}
