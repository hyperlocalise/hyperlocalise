"use client";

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
import { useQuery } from "@tanstack/react-query";

import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { DEFAULT_PROJECT_BRANCH_NAME } from "@/lib/projects/branches/project-branch-name";

import { ProjectFilesBranchFilterView } from "./project-files-branch-filter-view";

export function projectProviderBranchesQueryKey(organizationSlug: string, projectId: string) {
  return ["project-provider-branches", organizationSlug, projectId] as const;
}

function useProjectFilesBranchesQuery(organizationSlug: string, projectId: string, enabled = true) {
  const { client, loading } = useGoSvcClient();
  const query = useQuery({
    queryKey: projectProviderBranchesQueryKey(organizationSlug, projectId),
    enabled: enabled && !loading,
    queryFn: async () =>
      (await client.projectBranch.pickerOptions(organizationSlug, projectId)).branches,
  });
  return { query, loading };
}

/**
 * Whether the native project has no active branch named `branch`: a mistyped or old link. False
 * until the list is known, and never true for the default branch, which every project has.
 */
export function useIsProjectBranchMissing({
  organizationSlug,
  projectId,
  branch,
  enabled,
}: {
  organizationSlug: string;
  projectId: string;
  branch: string | null;
  enabled: boolean;
}) {
  const canBeMissing = enabled && branch !== null && branch !== DEFAULT_PROJECT_BRANCH_NAME;
  const { query } = useProjectFilesBranchesQuery(organizationSlug, projectId, canBeMissing);
  // A cached list that is being refreshed may be older than the branch.
  const isListCurrent = query.isFetchedAfterMount || !query.isFetching;
  return (
    canBeMissing &&
    isListCurrent &&
    query.data !== undefined &&
    !query.data.some((entry) => entry.name === branch)
  );
}

export function ProjectFilesBranchFilter({
  organizationSlug,
  projectId,
  selectedBranch,
  onSelectedBranchChange,
  allowAllBranches = true,
}: {
  organizationSlug: string;
  projectId: string;
  selectedBranch: string | null;
  onSelectedBranchChange: (branch: string | null) => void;
  allowAllBranches?: boolean;
}) {
  const { query: branchesQuery, loading } = useProjectFilesBranchesQuery(
    organizationSlug,
    projectId,
  );

  return (
    <ProjectFilesBranchFilterView
      branches={branchesQuery.data ?? []}
      selectedBranch={selectedBranch}
      onSelectedBranchChange={onSelectedBranchChange}
      isLoading={loading || branchesQuery.isLoading}
      allowAllBranches={allowAllBranches}
    />
  );
}
