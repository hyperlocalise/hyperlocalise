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
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { DeleteMemoryDialog } from "@/packages/memories/editing-memories/delete-memory-dialog";
import type { MemoryToDelete } from "@/packages/memories/editing-memories/memory-details";

import { buildMemoryDialogHref } from "./memory-page-dialog-url";

/** Loads the projects that use a memory, and deletes it. The library and the memory's page share it. */
export function WorkspaceDeleteMemoryDialog({
  organizationSlug,
  memory,
  onClose,
  onDeleted,
}: {
  organizationSlug: string;
  /** The memory to delete, or null while the dialog is closed. */
  memory: MemoryToDelete | null;
  onClose: () => void;
  /** Runs before the lists are read again, so a list can still say it on the row. */
  onDeleted: (memoryId: string) => void;
}) {
  const queryClient = useQueryClient();
  const { client, loading: isClientLoading } = useGoSvcClient();
  const memoryId = memory?.id ?? "";

  const projectsQuery = useQuery({
    queryKey: ["translation-memory-projects", organizationSlug, memoryId],
    queryFn: async () => (await client.memory.projects.list(organizationSlug, memoryId)).projects,
    enabled: !isClientLoading && memory !== null,
    // An older list would leave out a project that started using the memory since.
    staleTime: 0,
  });
  const deleteMemory = useMutation({
    mutationFn: (id: string) => client.memory.delete(organizationSlug, id),
    onSuccess: async (_, id) => {
      onDeleted(id);
      onClose();
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["translation-memories", organizationSlug] }),
        // The settings of each project list the memories it uses.
        queryClient.invalidateQueries({
          queryKey: ["project-translation-memories", organizationSlug],
        }),
      ]);
    },
  });

  return (
    <DeleteMemoryDialog
      memory={memory}
      onClose={() => {
        onClose();
        deleteMemory.reset();
      }}
      projects={projectsQuery}
      pending={deleteMemory.isPending}
      error={deleteMemory.error ? goSvcErrorMessage(deleteMemory.error, "") : null}
      exportLink={<OrgNavLink href={buildMemoryDialogHref(organizationSlug, memoryId, "export")} />}
      onDelete={deleteMemory.mutate}
    />
  );
}
