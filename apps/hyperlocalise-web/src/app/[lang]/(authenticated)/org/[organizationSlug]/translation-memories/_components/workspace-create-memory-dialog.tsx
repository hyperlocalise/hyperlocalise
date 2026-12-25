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
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useIntl } from "react-intl";

import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import {
  CreateMemoryDialog,
  type NewMemory,
} from "@/packages/memories/browsing-memories/create-memory-dialog";
import { createMemoryDialogMessages as messages } from "@/packages/memories/browsing-memories/create-memory-dialog.messages";

/** Loads the projects that can use a new memory, and creates it. */
export function WorkspaceCreateMemoryDialog({
  organizationSlug,
  open,
  onClose,
  onCreated,
  onImportFile,
}: {
  organizationSlug: string;
  open: boolean;
  onClose: () => void;
  onCreated: (memoryId: string) => void;
  onImportFile: () => void;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const { client, loading } = useGoSvcClient();
  const projectsQuery = useQuery({
    queryKey: ["translation-memory-projects", organizationSlug],
    queryFn: async () => (await client.project.list(organizationSlug)).projects,
    enabled: open && !loading,
    select: (projects) =>
      projects
        .map(({ id, name, icon }) => ({ id, name, icon }))
        .toSorted((left, right) => left.name.localeCompare(right.name)),
  });

  const create = async (memory: NewMemory) => {
    let memoryId: string;
    try {
      // One request: go-svc saves the memory and its projects together, or neither.
      memoryId = (await client.memory.create(organizationSlug, memory)).memory.id;
    } catch (error) {
      const fallback = intl.formatMessage(messages.createFailed);
      throw new Error(goSvcErrorMessage(error, fallback), { cause: error });
    }
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["translation-memories", organizationSlug] }),
      // The settings of each project list the memories it uses.
      queryClient.invalidateQueries({
        queryKey: ["project-translation-memories", organizationSlug],
      }),
    ]);
    onClose();
    onCreated(memoryId);
  };

  return (
    <CreateMemoryDialog
      open={open}
      onClose={onClose}
      projects={projectsQuery.data ?? []}
      projectsLoading={projectsQuery.isPending}
      onRetryProjects={projectsQuery.isError ? () => void projectsQuery.refetch() : undefined}
      onCreate={create}
      onImportFile={onImportFile}
    />
  );
}
