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

import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { DeleteDialog } from "@/components/ui/delete-dialog";
import { FailureNotice } from "@/components/ui/failure-notice";
import { formDialogMessages } from "@/components/ui/form-dialog.messages";
import { OperationProgress } from "@/components/ui/operation-progress";

import { branchesPageMessages as messages } from "./branches-page.messages";
import { shortBranchLabel, type ProjectBranch } from "./project-branch";

type BranchQuestionProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Stays set while the dialog closes. */
  branch: ProjectBranch | null;
  pending: boolean;
  /** Why it didn't work. */
  error?: string;
  onConfirm: () => void;
};

/** Asks before the parent's changes come into a branch. */
export function SyncBranchDialog({
  open,
  onOpenChange,
  branch,
  parent,
  pending,
  error,
  onConfirm,
}: BranchQuestionProps & { parent: ProjectBranch | null }) {
  const intl = useIntl();
  const names = {
    name: branch ? shortBranchLabel(branch) : "",
    parent: parent ? shortBranchLabel(parent) : "",
  };
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title={<FormattedMessage {...messages.syncTitle} values={names} />}
      description={<FormattedMessage {...messages.syncDescription} values={names} />}
      cancelLabel={<FormattedMessage {...formDialogMessages.cancel} />}
      confirmLabel={<FormattedMessage {...messages.confirmSync} />}
      pending={pending}
      failure={
        error ? (
          <FailureNotice title={intl.formatMessage(messages.syncFailed)} reason={error} />
        ) : null
      }
      onConfirm={onConfirm}
    >
      {pending ? (
        <OperationProgress
          label={<FormattedMessage {...messages.syncing} values={names} />}
          slowHint={<FormattedMessage {...messages.syncingSlow} />}
        />
      ) : null}
    </ConfirmDialog>
  );
}

/** Asks before a branch and all that is on it goes away. */
export function DeleteBranchDialog({
  open,
  onOpenChange,
  branch,
  pending,
  error,
  onConfirm,
}: BranchQuestionProps) {
  const intl = useIntl();
  return (
    <DeleteDialog
      open={open}
      onOpenChange={onOpenChange}
      title={
        <FormattedMessage
          {...messages.deleteTitle}
          values={{ name: branch ? shortBranchLabel(branch) : "" }}
        />
      }
      description={<FormattedMessage {...messages.deleteDescription} />}
      confirmLabel={<FormattedMessage {...messages.confirmDelete} />}
      pending={pending}
      failure={
        error ? (
          <FailureNotice title={intl.formatMessage(messages.deleteFailed)} reason={error} />
        ) : null
      }
      onConfirm={onConfirm}
    />
  );
}
