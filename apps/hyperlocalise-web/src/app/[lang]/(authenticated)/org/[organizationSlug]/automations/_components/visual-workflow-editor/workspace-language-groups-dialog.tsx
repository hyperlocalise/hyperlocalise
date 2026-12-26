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
import { useQueryClient } from "@tanstack/react-query";

import { ApiResponseError } from "@/lib/api-error";
import {
  LanguageGroupsDialog,
  type LanguageGroupProblem,
} from "@/packages/workflows/choosing-work/language-groups-dialog";
import type { LanguageGroup } from "@/packages/workflows/choosing-work/work-options";

import {
  languageGroupsQueryKey,
  useLanguageGroups,
  type WorkWhatSources,
} from "./work-what-sources";

function problemOf(error: unknown): LanguageGroupProblem {
  if (error instanceof ApiResponseError) {
    if (error.code === "language_group_name_taken") return "name_taken";
    if (error.status === 403) return "not_allowed";
  }
  return "failed";
}

/** Loads and saves the workspace's language groups for their dialog. */
export function WorkspaceLanguageGroupsDialog({
  open,
  onOpenChange,
  organizationSlug,
  sources,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  organizationSlug: string;
  sources: WorkWhatSources;
}) {
  const queryClient = useQueryClient();
  const groupsQuery = useLanguageGroups(organizationSlug, sources);
  const setGroups = (update: (groups: LanguageGroup[]) => LanguageGroup[]) =>
    queryClient.setQueryData<LanguageGroup[]>(languageGroupsQueryKey(organizationSlug), (current) =>
      update(current ?? []).toSorted((left, right) => left.name.localeCompare(right.name)),
    );
  // A count that reads the group counted its old languages.
  const refreshCounts = () =>
    void queryClient.invalidateQueries({ queryKey: ["work-what-preview", organizationSlug] });

  return (
    <LanguageGroupsDialog
      open={open}
      onOpenChange={onOpenChange}
      groups={groupsQuery.data}
      loadFailed={groupsQuery.isError}
      onRetryLoad={() => void groupsQuery.refetch()}
      problemOf={problemOf}
      onCreate={async (input) => {
        const group = await sources.createGroup(organizationSlug, input);
        setGroups((groups) => [...groups, group]);
      }}
      onUpdate={async (groupId, input) => {
        const group = await sources.updateGroup(organizationSlug, groupId, input);
        setGroups((groups) => groups.map((entry) => (entry.id === group.id ? group : entry)));
        refreshCounts();
      }}
      onDelete={async (groupId) => {
        await sources.deleteGroup(organizationSlug, groupId);
        setGroups((groups) => groups.filter((entry) => entry.id !== groupId));
        refreshCounts();
      }}
    />
  );
}
