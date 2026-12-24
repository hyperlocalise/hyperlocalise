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
import { FormattedMessage, useIntl } from "react-intl";

import { DeleteDialog } from "@/components/ui/delete-dialog";
import { FailureNotice } from "@/components/ui/failure-notice";

import { deleteProjectDialogMessages as messages } from "./delete-project-dialog.messages";
import type { ProjectListRow } from "./project-list";

/** Asks people to type the name of a project before it is deleted with everything in it. */
export function DeleteProjectDialog({
  project,
  isDeleting,
  error,
  onOpenChange,
  onDelete,
}: {
  /** The project to delete, or null while the dialog is closed. */
  project: ProjectListRow | null;
  isDeleting: boolean;
  /** Why it was not deleted. */
  error?: string;
  onOpenChange: (open: boolean) => void;
  onDelete: (input: { projectId: string; confirmName: string }) => void;
}) {
  const intl = useIntl();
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
      failure={
        error ? <FailureNotice title={intl.formatMessage(messages.failed)} reason={error} /> : null
      }
      // The server compares the name too, and wants it exactly as it is saved.
      onConfirm={() => {
        if (project) onDelete({ projectId: project.id, confirmName: project.name });
      }}
    />
  );
}
