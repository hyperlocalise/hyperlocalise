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
import { useId, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";
import { toast } from "sonner";

import type { ProjectFileRecord } from "@/api/routes/project/project.schema";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiClient } from "@/lib/api-client-instance";
import { readApiResponseError } from "@/lib/api-error";
import { resolvedProjectBranchName } from "@/lib/projects/branches/project-branch-name";
import { Rows } from "@/components/ui/layout/rows";

import { projectFileMoveDialogMessages as messages } from "./project-file-move-dialog.messages";

export function ProjectFileMoveDialog({
  open,
  onOpenChange,
  organizationSlug,
  projectId,
  file,
  branch,
  onMoved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  organizationSlug: string;
  projectId: string;
  file: ProjectFileRecord;
  branch: string | null;
  onMoved?: (file: ProjectFileRecord, sourcePath: string) => void;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const pathFieldId = useId();
  const [newSourcePath, setNewSourcePath] = useState(file.sourcePath);
  const filename = file.filename || file.sourcePath;
  const trimmedPath = newSourcePath.trim();

  const moveFile = useMutation({
    mutationFn: async () => {
      const response = await apiClient.api.orgs[":organizationSlug"].projects[
        ":projectId"
      ].files.move.$post({
        param: { organizationSlug, projectId },
        json: {
          sourcePath: file.sourcePath,
          newSourcePath: trimmedPath,
          branch: resolvedProjectBranchName(branch),
        },
      });

      if (!response.ok) {
        throw await readApiResponseError(
          response,
          intl.formatMessage(messages.moveFailed, { filename }),
        );
      }
      const body = await response.json();
      return body.file.sourcePath;
    },
    onSuccess: async (sourcePath) => {
      onOpenChange(false);
      onMoved?.(file, sourcePath);
      toast.success(intl.formatMessage(messages.moved, { filename, sourcePath }));
      await queryClient.invalidateQueries({
        queryKey: ["project-files", organizationSlug, projectId],
      });
    },
    onError: (error) => {
      toast.error(
        error instanceof Error
          ? error.message
          : intl.formatMessage(messages.moveFailed, { filename }),
      );
    },
  });

  const canSubmit = trimmedPath.length > 0 && trimmedPath !== file.sourcePath;

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!moveFile.isPending) {
          onOpenChange(nextOpen);
        }
      }}
    >
      <DialogContent size="lg">
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (canSubmit && !moveFile.isPending) {
              moveFile.mutate();
            }
          }}
        >
          <DialogHeader>
            <DialogTitle>
              <FormattedMessage {...messages.title} values={{ filename }} />
            </DialogTitle>
            <DialogDescription>
              <FormattedMessage {...messages.description} />
            </DialogDescription>
          </DialogHeader>
          <Rows spacing="1u">
            <Label htmlFor={pathFieldId}>
              <FormattedMessage {...messages.pathLabel} />
            </Label>
            <Input
              id={pathFieldId}
              value={newSourcePath}
              maxLength={2048}
              autoFocus
              disabled={moveFile.isPending}
              onChange={(event) => setNewSourcePath(event.target.value)}
            />
          </Rows>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={moveFile.isPending}
              onClick={() => onOpenChange(false)}
            >
              <FormattedMessage {...messages.cancel} />
            </Button>
            <Button type="submit" disabled={!canSubmit || moveFile.isPending}>
              {moveFile.isPending ? (
                <FormattedMessage {...messages.moving} />
              ) : (
                <FormattedMessage {...messages.confirm} />
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
