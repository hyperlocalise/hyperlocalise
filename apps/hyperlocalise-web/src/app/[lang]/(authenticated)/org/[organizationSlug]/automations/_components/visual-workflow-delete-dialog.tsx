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
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { TrashIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { visualWorkflowsPageMessages } from "./visual-workflows-page.messages";

export function VisualWorkflowDeleteDialog({
  open,
  workflowName,
  isDeleting,
  error,
  onOpenChange,
  onConfirm,
}: {
  open: boolean;
  workflowName: string;
  isDeleting: boolean;
  /** Why the workflow was not deleted. */
  error?: ReactNode;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
}) {
  const intl = useIntl();

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title={<FormattedMessage {...visualWorkflowsPageMessages.deleteTitle} />}
      description={intl.formatMessage(visualWorkflowsPageMessages.deleteDescription, {
        workflowName,
      })}
      cancelLabel={<FormattedMessage {...visualWorkflowsPageMessages.deleteCancel} />}
      confirmLabel={<FormattedMessage {...visualWorkflowsPageMessages.deleteConfirm} />}
      icon={TrashIcon}
      destructive
      pending={isDeleting}
      error={error}
      onConfirm={onConfirm}
    />
  );
}
