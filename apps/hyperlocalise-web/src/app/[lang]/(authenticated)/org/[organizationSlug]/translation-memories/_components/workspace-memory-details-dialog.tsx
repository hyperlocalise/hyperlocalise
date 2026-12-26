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
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useIntl } from "react-intl";

import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { translationMemoryQueryKey } from "@/lib/memory/translation-memory-query";
import type {
  MemoryDetails,
  MemoryDetailsChanges,
} from "@/packages/memories/editing-memories/memory-details";
import { MemoryDetailsDialog } from "@/packages/memories/editing-memories/memory-details-dialog";
import { memoryDetailsDialogMessages as messages } from "@/packages/memories/editing-memories/memory-details-dialog.messages";

/** Saves the details of a memory. The library and the memory's page share it. */
export function WorkspaceMemoryDetailsDialog({
  organizationSlug,
  memory,
  onSaved,
  onClose,
}: {
  organizationSlug: string;
  /** The memory to edit, or null while the dialog is closed. */
  memory: MemoryDetails | null;
  /** Runs once the page has the new details. */
  onSaved: (memoryId: string) => void;
  onClose: () => void;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const { client } = useGoSvcClient();
  const save = useMutation({
    mutationFn: ({ id, changes }: { id: string; changes: MemoryDetailsChanges }) =>
      client.memory.update(organizationSlug, id, changes),
    onSuccess: async (_, { id }) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["translation-memories", organizationSlug] }),
        queryClient.invalidateQueries({
          queryKey: translationMemoryQueryKey(organizationSlug, id),
        }),
      ]);
      onClose();
      onSaved(id);
    },
  });

  return (
    <MemoryDetailsDialog
      memory={memory}
      isSaving={save.isPending}
      error={
        save.error ? goSvcErrorMessage(save.error, intl.formatMessage(messages.saveFailed)) : null
      }
      onSave={(id, changes) => save.mutate({ id, changes })}
      onClose={() => {
        save.reset();
        onClose();
      }}
    />
  );
}
