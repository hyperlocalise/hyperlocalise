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

import { ProjectFilesBranchFilterView } from "./project-files-branch-filter-view";

export function projectProviderBranchesQueryKey(organizationSlug: string, projectId: string) {
  return ["project-provider-branches", organizationSlug, projectId] as const;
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
  const { client, loading } = useGoSvcClient();
  const branchesQuery = useQuery({
    queryKey: projectProviderBranchesQueryKey(organizationSlug, projectId),
    enabled: !loading,
    queryFn: async () =>
      (await client.projectBranch.pickerOptions(organizationSlug, projectId)).branches,
  });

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
