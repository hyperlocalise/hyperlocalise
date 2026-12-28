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
import type { ComponentProps } from "react";

import { AffectedProjects } from "@/components/projects-menu/affected-projects";
import { Button } from "@/components/ui/button";
import { DeleteDialog } from "@/components/ui/delete-dialog";
import { FailureNotice } from "@/components/ui/failure-notice";
import { Row } from "@/components/ui/layout/row";
import { TypographyP } from "@/components/ui/typography";

import { deleteGlossaryDialogMessages as messages } from "./delete-glossary-dialog.messages";

/** Shows which projects use a glossary, and deletes it once its name is typed. */
export function DeleteGlossaryDialog({
  open,
  onOpenChange,
  glossary,
  projects,
  pending,
  error,
  onExport,
  onDelete,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  glossary: { name: string; termCount: number | null };
  /** The query of the projects that use the glossary. */
  projects: ComponentProps<typeof AffectedProjects>["query"] & { isSuccess: boolean };
  pending: boolean;
  /** Why it was not deleted. */
  error?: string;
  /** Opens the export in place of this dialog. */
  onExport: () => void;
  onDelete: () => void;
}) {
  const intl = useIntl();
  return (
    <DeleteDialog
      open={open}
      onOpenChange={onOpenChange}
      title={<FormattedMessage {...messages.title} values={{ glossaryName: glossary.name }} />}
      description={
        glossary.termCount === null ? (
          <FormattedMessage {...messages.allTerms} />
        ) : (
          <FormattedMessage {...messages.terms} values={{ count: glossary.termCount }} />
        )
      }
      typeName={glossary.name}
      confirmLabel={<FormattedMessage {...messages.confirm} />}
      // Nobody confirms a deletion before they have seen which projects it affects.
      confirmDisabled={!projects.isSuccess}
      pending={pending}
      failure={
        error ? <FailureNotice title={intl.formatMessage(messages.failed)} reason={error} /> : null
      }
      onConfirm={onDelete}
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
        <Button variant="link" size="sm" disabled={pending} onClick={onExport}>
          <FormattedMessage {...messages.exportFirst} />
        </Button>
      </Row>
    </DeleteDialog>
  );
}
