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
import { FormattedMessage, useIntl } from "react-intl";
import { toast } from "sonner";

import type { ProjectFileRecord } from "@/api/routes/project/project.schema";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { apiClient } from "@/lib/api-client-instance";
import { readApiResponseError } from "@/lib/api-error";
import {
  DEFAULT_PROJECT_BRANCH_NAME,
  resolvedProjectBranchName,
} from "@/lib/projects/branches/project-branch-name";

import { projectFileDeleteDialogMessages as messages } from "./project-file-delete-dialog.messages";
import { TrashIcon } from "@phosphor-icons/react";

export function ProjectFileDeleteDialog({
  open,
  onOpenChange,
  organizationSlug,
  projectId,
  file,
  branch,
  onDeleted,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  organizationSlug: string;
  projectId: string;
  file: ProjectFileRecord;
  branch: string | null;
  onDeleted?: (file: ProjectFileRecord) => void;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const branchName = resolvedProjectBranchName(branch);
  const filename = file.filename || file.sourcePath;

  const deleteFile = useMutation({
    mutationFn: async () => {
      const response = await apiClient.api.orgs[":organizationSlug"].projects[
        ":projectId"
      ].files.$delete({
        param: { organizationSlug, projectId },
        query: { sourcePath: file.sourcePath, branch: branchName },
      });

      if (!response.ok) {
        throw await readApiResponseError(
          response,
          intl.formatMessage(messages.deleteFailed, { filename }),
        );
      }
    },
    onSuccess: async () => {
      onOpenChange(false);
      onDeleted?.(file);
      toast.success(intl.formatMessage(messages.deleted, { filename }));
      await queryClient.invalidateQueries({
        queryKey: ["project-files", organizationSlug, projectId],
      });
    },
    onError: (error) => {
      toast.error(
        error instanceof Error
          ? error.message
          : intl.formatMessage(messages.deleteFailed, { filename }),
      );
    },
  });

  return (
    <AlertDialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!deleteFile.isPending) {
          onOpenChange(nextOpen);
        }
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            <FormattedMessage {...messages.title} values={{ filename }} />
          </AlertDialogTitle>
          <AlertDialogDescription>
            {branchName === DEFAULT_PROJECT_BRANCH_NAME ? (
              <FormattedMessage {...messages.description} />
            ) : (
              <FormattedMessage {...messages.branchDescription} values={{ branch: branchName }} />
            )}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={deleteFile.isPending}>
            <FormattedMessage {...messages.cancel} />
          </AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={deleteFile.isPending}
            onClick={() => deleteFile.mutate()}
          >
            <TrashIcon data-icon="inline-start" />
            {deleteFile.isPending ? (
              <FormattedMessage {...messages.deleting} />
            ) : (
              <FormattedMessage {...messages.confirm} />
            )}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
