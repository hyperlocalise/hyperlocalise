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

import type { ProjectFileRecord } from "@/api/routes/project/project.schema";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { apiClient } from "@/lib/api-client-instance";
import { readApiResponseError } from "@/lib/api-error";
import { resolvedProjectBranchName } from "@/lib/projects/branches/project-branch-name";
import { FileMoveDialog } from "@/packages/files/changing-files/file-move-dialog";
import { fileMoveDialogMessages as messages } from "@/packages/files/changing-files/file-move-dialog.messages";

export function ProjectFileMoveDialog({
  open,
  onOpenChange,
  organizationSlug,
  projectId,
  file,
  otherPaths,
  branch,
  onMoved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  organizationSlug: string;
  projectId: string;
  file: ProjectFileRecord;
  /** The files of the project, for the folders to choose from. */
  otherPaths: readonly string[];
  branch: string | null;
  onMoved?: (file: ProjectFileRecord, sourcePath: string) => void;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const failure = useFailureNotice();
  const filename = file.filename || file.sourcePath;
  const moveFailed = intl.formatMessage(messages.moveFailed, { filename });

  const moveFile = useMutation({
    onMutate: failure.clear,
    mutationFn: async (newSourcePath: string) => {
      const response = await apiClient.api.orgs[":organizationSlug"].projects[
        ":projectId"
      ].files.move.$post({
        param: { organizationSlug, projectId },
        json: {
          sourcePath: file.sourcePath,
          newSourcePath,
          branch: resolvedProjectBranchName(branch),
        },
      });

      if (!response.ok) {
        throw await readApiResponseError(response, moveFailed);
      }
      const body = await response.json();
      return body.file.sourcePath;
    },
    onSuccess: async (sourcePath) => {
      // The list has the file at its new path before the page points there.
      await queryClient.invalidateQueries({
        queryKey: ["project-files", organizationSlug, projectId],
      });
      onOpenChange(false);
      onMoved?.(file, sourcePath);
    },
    onError: (error) => {
      failure.show(moveFailed, error);
    },
  });

  return (
    <FileMoveDialog
      open={open}
      onOpenChange={onOpenChange}
      sourcePath={file.sourcePath}
      filename={filename}
      otherPaths={otherPaths}
      pending={moveFile.isPending}
      failure={failure.notice}
      onMove={moveFile.mutate}
    />
  );
}
