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
import type { ComponentProps, ReactElement } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { AffectedProjects } from "@/components/projects-menu/affected-projects";
import { Button } from "@/components/ui/button";
import { DeleteDialog } from "@/components/ui/delete-dialog";
import { FailureNotice } from "@/components/ui/failure-notice";
import { Row } from "@/components/ui/layout/row";
import { TypographyP } from "@/components/ui/typography";

import { deleteMemoryDialogMessages as messages } from "./delete-memory-dialog.messages";
import type { MemoryToDelete } from "./memory-details";

/** Shows what deleting a workspace memory affects, and deletes it once its name is typed. */
export function DeleteMemoryDialog({
  memory,
  onClose,
  projects,
  pending,
  error,
  exportLink,
  onDelete,
}: {
  /** The memory to delete, or null while the dialog is closed. */
  memory: MemoryToDelete | null;
  onClose: () => void;
  /** The query of the projects that use the memory. */
  projects: ComponentProps<typeof AffectedProjects>["query"] & { isSuccess: boolean };
  pending: boolean;
  /** Why it was not deleted, or an empty text when nothing is known. */
  error: string | null;
  /** An empty link to the memory's export. */
  exportLink: ReactElement;
  onDelete: (memoryId: string) => void;
}) {
  const intl = useIntl();
  return (
    <DeleteDialog
      open={memory !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={<FormattedMessage {...messages.title} values={{ memoryName: memory?.name ?? "" }} />}
      description={
        <FormattedMessage {...messages.description} values={{ count: memory?.entryCount ?? 0 }} />
      }
      typeName={memory?.name ?? ""}
      confirmLabel={<FormattedMessage {...messages.confirm} />}
      // Nobody confirms a deletion before they have seen which projects it affects.
      confirmDisabled={!projects.isSuccess}
      pending={pending}
      failure={
        error !== null ? (
          <FailureNotice title={intl.formatMessage(messages.deleteFailed)} reason={error} />
        ) : null
      }
      onConfirm={() => {
        if (memory) onDelete(memory.id);
      }}
    >
      <AffectedProjects
        query={projects}
        title={(count) => <FormattedMessage {...messages.affectedProjects} values={{ count }} />}
        none={<FormattedMessage {...messages.noProjects} />}
        note={<FormattedMessage {...messages.translationsStay} />}
      />
      <Row spacing="1u" alignX="spaceBetween" alignY="center">
        <TypographyP size="small" tone="subtle">
          <FormattedMessage {...messages.exportHint} />
        </TypographyP>
        <Button variant="link" size="sm" disabled={pending} render={exportLink} onClick={onClose}>
          <FormattedMessage {...messages.exportFirst} />
        </Button>
      </Row>
    </DeleteDialog>
  );
}
