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
import { GlossariesIcon } from "@/components/ui/app-icons";
import type { ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { DeleteDialog, DeleteDialogAffected } from "@/components/ui/delete-dialog";

import { glossaryConceptListMessages as messages } from "../glossary-concept-list.messages";
import type { GlossaryConceptSummary } from "../glossary-concept";

export function DeleteConceptsDialog({
  open,
  concepts,
  glossaryName,
  pending,
  progress,
  onOpenChange,
  onConfirm,
}: {
  open: boolean;
  concepts: readonly GlossaryConceptSummary[];
  glossaryName: string;
  pending: boolean;
  /** Shown under the list while the concepts are deleted. */
  progress?: ReactNode;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
}) {
  const intl = useIntl();
  const count = concepts.length;
  return (
    <DeleteDialog
      open={open}
      onOpenChange={onOpenChange}
      title={intl.formatMessage(messages.deleteDialogTitle, { count })}
      description={intl.formatMessage(messages.deleteDialogDescription, { count, glossaryName })}
      warning={<FormattedMessage {...messages.deleteDialogWarning} />}
      confirmLabel={intl.formatMessage(messages.deleteDialogConfirm, { count })}
      confirmDisabled={count === 0}
      pending={pending}
      onConfirm={onConfirm}
    >
      <DeleteDialogAffected
        title={intl.formatMessage(messages.deleteDialogTermCount, {
          count: concepts.reduce((sum, concept) => sum + concept.termCount, 0),
        })}
        icon={GlossariesIcon}
        items={concepts.map((concept) => ({
          id: concept.id,
          name: intl.formatMessage(messages.deleteDialogConcept, {
            name: concept.primaryTerm,
            count: concept.termCount,
          }),
        }))}
      />
      {progress}
    </DeleteDialog>
  );
}
