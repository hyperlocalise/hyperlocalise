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
import type { ReactNode } from "react";
import { FormattedMessage } from "react-intl";

import { DeleteDialog } from "@/components/ui/delete-dialog";

import { deleteProjectDialogMessages as messages } from "./delete-project-dialog.messages";

/** Asks people to type the name of a project before it is deleted with everything in it. */
export function DeleteProjectDialog({
  project,
  isDeleting,
  failure,
  onOpenChange,
  onDelete,
}: {
  /** The project to delete, or null while the dialog is closed. */
  project: { id: string; name: string } | null;
  isDeleting: boolean;
  /** Why it was not deleted. */
  failure?: ReactNode;
  onOpenChange: (open: boolean) => void;
  onDelete: (input: { projectId: string; confirmName: string }) => void;
}) {
  const projectName = project?.name ?? "";
  return (
    <DeleteDialog
      open={project !== null}
      onOpenChange={onOpenChange}
      title={<FormattedMessage {...messages.title} values={{ projectName }} />}
      description={<FormattedMessage {...messages.description} />}
      typeName={projectName}
      confirmLabel={<FormattedMessage {...messages.delete} />}
      pending={isDeleting}
      failure={failure}
      // The server compares the name too, and wants it exactly as it is saved.
      onConfirm={() => {
        if (project) onDelete({ projectId: project.id, confirmName: project.name });
      }}
    />
  );
}
