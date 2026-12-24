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
import { TrashIcon } from "@phosphor-icons/react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";

import { deleteMemoryDialogMessages as messages } from "./delete-memory-dialog.messages";

export type MemoryToDelete = { id: string; name: string; entryCount: number };

/** Confirms deleting a workspace memory. The library and the memory's page share it. */
export function DeleteMemoryDialog({
  organizationSlug,
  memory,
  onClose,
  onDeleted,
}: {
  organizationSlug: string;
  /** The memory to delete, or null while the dialog is closed. */
  memory: MemoryToDelete | null;
  onClose: () => void;
  onDeleted?: () => void;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const { client } = useGoSvcClient();

  const deleteMemory = useMutation({
    mutationFn: (memoryId: string) => client.memory.delete(organizationSlug, memoryId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: ["translation-memories", organizationSlug],
      });
      toast.success(intl.formatMessage(messages.deleted));
      onClose();
      onDeleted?.();
    },
  });

  return (
    <ConfirmDialog
      open={memory !== null}
      onOpenChange={(open) => {
        if (open) return;
        deleteMemory.reset();
        onClose();
      }}
      title={<FormattedMessage {...messages.title} />}
      description={
        <FormattedMessage
          {...messages.description}
          values={{ memoryName: memory?.name ?? "", count: memory?.entryCount ?? 0 }}
        />
      }
      cancelLabel={<FormattedMessage {...messages.cancel} />}
      confirmLabel={<FormattedMessage {...messages.confirm} />}
      icon={TrashIcon}
      destructive
      pending={deleteMemory.isPending}
      error={
        deleteMemory.error
          ? goSvcErrorMessage(deleteMemory.error, intl.formatMessage(messages.deleteFailed))
          : undefined
      }
      onConfirm={() => {
        if (memory) deleteMemory.mutate(memory.id);
      }}
    />
  );
}
