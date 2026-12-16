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
import { useId, useState } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Spinner } from "@/components/ui/spinner";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

import { deleteProjectDialogMessages } from "./delete-project-dialog.messages";
import type { ProjectListRow } from "./project-list";

/** True when the typed text matches the project name, ignoring surrounding whitespace. */
export function projectDeleteConfirmationMatches(typedName: string, projectName: string): boolean {
  const typed = typedName.trim();
  return typed !== "" && typed === projectName.trim();
}

export function DeleteProjectDialog({
  project,
  isDeleting,
  onOpenChange,
  onDelete,
}: {
  project: ProjectListRow | null;
  isDeleting: boolean;
  onOpenChange: (open: boolean) => void;
  onDelete: (input: { projectId: string; confirmName: string }) => void;
}) {
  // The last chosen project stays on show while the dialog closes.
  const [shownProject, setShownProject] = useState(project);
  if (project !== null && project !== shownProject) {
    setShownProject(project);
  }

  return (
    <AlertDialog open={project !== null} onOpenChange={onOpenChange}>
      {/* Not keyed: replacing it while it closes leaves an invisible overlay over the page. */}
      <AlertDialogContent>
        {/* Keyed by project so the typed name resets whenever another project is chosen. */}
        <DeleteProjectDialogBody
          key={shownProject?.id ?? "none"}
          project={shownProject}
          isDeleting={isDeleting}
          onDelete={(input) => {
            // A click that lands while the dialog closes must not delete again.
            if (project !== null) {
              onDelete(input);
            }
          }}
        />
      </AlertDialogContent>
    </AlertDialog>
  );
}

function DeleteProjectDialogBody({
  project,
  isDeleting,
  onDelete,
}: {
  project: ProjectListRow | null;
  isDeleting: boolean;
  onDelete: (input: { projectId: string; confirmName: string }) => void;
}) {
  const intl = useIntl();
  const inputId = useId();
  const [typedName, setTypedName] = useState("");
  const confirmed = project !== null && projectDeleteConfirmationMatches(typedName, project.name);

  return (
    <>
      <AlertDialogHeader>
        <AlertDialogTitle>
          <FormattedMessage {...deleteProjectDialogMessages.title} />
        </AlertDialogTitle>
        <AlertDialogDescription>
          {project
            ? intl.formatMessage(deleteProjectDialogMessages.descriptionWithName, {
                projectName: project.name,
              })
            : intl.formatMessage(deleteProjectDialogMessages.descriptionWithoutName)}
        </AlertDialogDescription>
      </AlertDialogHeader>
      {project ? (
        <form
          className="flex flex-col gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (confirmed && !isDeleting) {
              onDelete({ projectId: project.id, confirmName: typedName });
            }
          }}
        >
          <Label htmlFor={inputId}>
            {intl.formatMessage(deleteProjectDialogMessages.confirmNameLabel, {
              projectName: project.name,
            })}
          </Label>
          <Input
            id={inputId}
            autoComplete="off"
            spellCheck={false}
            value={typedName}
            disabled={isDeleting}
            placeholder={project.name}
            aria-label={intl.formatMessage(deleteProjectDialogMessages.confirmNameAriaLabel)}
            onChange={(event) => setTypedName(event.target.value)}
          />
        </form>
      ) : null}
      <AlertDialogFooter>
        <AlertDialogCancel disabled={isDeleting}>
          <FormattedMessage {...deleteProjectDialogMessages.cancel} />
        </AlertDialogCancel>
        <Button
          variant="destructive"
          disabled={isDeleting || !confirmed}
          onClick={() => {
            if (project && confirmed) {
              onDelete({ projectId: project.id, confirmName: typedName });
            }
          }}
        >
          {isDeleting ? <Spinner /> : <TrashIcon />}
          {isDeleting ? (
            <FormattedMessage {...deleteProjectDialogMessages.deleting} />
          ) : (
            <FormattedMessage {...deleteProjectDialogMessages.delete} />
          )}
        </Button>
      </AlertDialogFooter>
    </>
  );
}
