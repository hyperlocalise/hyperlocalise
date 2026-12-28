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
import { useState } from "react";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";

import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-request";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import type { MemoryProjectChanges } from "@/packages/memories/assigning-memories/memory-project";
import {
  MemoryProjectsDialog,
  type MemoryProjectsSaveResult,
} from "@/packages/memories/assigning-memories/memory-projects-dialog";

export function tmProjectsQueryKey(organizationSlug: string, memoryId: string) {
  return ["translation-memory-projects", organizationSlug, memoryId];
}

/** Loads the projects of a memory and those that could use it too, and saves the changes. */
export function WorkspaceMemoryProjectsDialog({
  organizationSlug,
  memory,
  canEdit,
  open,
  onOpenChange,
  onSaved,
}: {
  organizationSlug: string;
  memory: { id: string; name: string; status: string; source: string };
  canEdit: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
}) {
  const queryClient = useQueryClient();
  const { client } = useGoSvcClient();
  // Null until the dialog shows its search.
  const [search, setSearch] = useState<string | null>(null);
  const projectsQuery = useQuery({
    queryKey: tmProjectsQueryKey(organizationSlug, memory.id),
    queryFn: async () => {
      const body = await client.memory.projects.list(organizationSlug, memory.id);
      return body.projects;
    },
  });
  const assignableQuery = useQuery({
    queryKey: ["translation-memory-assignable-projects", organizationSlug, memory.id, search],
    enabled: open && search !== null,
    queryFn: ({ signal }) =>
      client.memory.projects.listAssignable(
        organizationSlug,
        memory.id,
        { search: search || undefined },
        { signal },
      ),
    placeholderData: keepPreviousData,
  });

  const save = async (changes: MemoryProjectChanges): Promise<MemoryProjectsSaveResult> => {
    try {
      const body = await client.memory.projects.save(organizationSlug, memory.id, changes);
      queryClient.setQueryData(tmProjectsQueryKey(organizationSlug, memory.id), body.projects);
    } catch (error) {
      if (error instanceof GoSvcClientError && error.code === "memory_projects_stale") {
        const { data } = await projectsQuery.refetch();
        return { status: "stale", projects: data };
      }
      throw new Error(goSvcErrorMessage(error, ""), { cause: error });
    }
    onSaved();
    // The memories list shows how many projects use each memory.
    void queryClient.invalidateQueries({ queryKey: ["translation-memories", organizationSlug] });
    void queryClient.invalidateQueries({
      queryKey: ["project-translation-memories", organizationSlug],
    });
    void queryClient.invalidateQueries({
      queryKey: ["translation-memory-assignable-projects", organizationSlug, memory.id],
    });
    return { status: "saved" };
  };

  return (
    <MemoryProjectsDialog
      open={open}
      onOpenChange={onOpenChange}
      memory={memory}
      canEdit={canEdit}
      projects={projectsQuery.data}
      loadError={projectsQuery.isError ? goSvcErrorMessage(projectsQuery.error, "") : null}
      isLoading={projectsQuery.isFetching}
      onRetryLoad={() => void projectsQuery.refetch()}
      assignable={{
        projects: assignableQuery.data?.projects ?? [],
        total: assignableQuery.data?.total ?? 0,
        isLoading: assignableQuery.isFetching,
        isLoaded: assignableQuery.isSuccess,
        error: assignableQuery.isError ? goSvcErrorMessage(assignableQuery.error, "") : null,
        onRetry: () => void assignableQuery.refetch(),
      }}
      onSearch={setSearch}
      onSave={save}
      renderProjectLink={({ projectId, className, children }) => (
        <OrgNavLink href={`/org/${organizationSlug}/projects/${projectId}`} className={className}>
          {children}
        </OrgNavLink>
      )}
    />
  );
}
