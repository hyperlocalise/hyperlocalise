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
import { FailureNotice } from "@/components/ui/failure-notice";
import { DeleteDialog } from "@/components/ui/delete-dialog";
import { FormattedMessage, useIntl } from "react-intl";

import { visualWorkflowsPageMessages } from "./visual-workflows-page.messages";

export function VisualWorkflowDeleteDialog({
  open,
  workflowName,
  isDeleting,
  failed,
  onOpenChange,
  onConfirm,
}: {
  open: boolean;
  workflowName: string;
  isDeleting: boolean;
  /** The last try didn't delete the workflow. */
  failed: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
}) {
  const intl = useIntl();

  return (
    <DeleteDialog
      open={open}
      onOpenChange={onOpenChange}
      title={
        <FormattedMessage {...visualWorkflowsPageMessages.deleteTitle} values={{ workflowName }} />
      }
      description={<FormattedMessage {...visualWorkflowsPageMessages.deleteDescription} />}
      confirmLabel={<FormattedMessage {...visualWorkflowsPageMessages.deleteConfirm} />}
      pending={isDeleting}
      failure={
        failed ? (
          <FailureNotice title={intl.formatMessage(visualWorkflowsPageMessages.deleteFailed)} />
        ) : null
      }
      onConfirm={onConfirm}
    />
  );
}
