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

import { fileDeleteDialogMessages as messages } from "./file-delete-dialog.messages";

/** Asks before a file is deleted with its strings and their translations. */
export function FileDeleteDialog({
  open,
  onOpenChange,
  filename,
  branchName,
  pending = false,
  failure,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  filename: string;
  /** The branch it goes from, while other branches keep it. Null for the main one. */
  branchName: string | null;
  pending?: boolean;
  /** Why it couldn't be deleted, as a `FailureNotice`. */
  failure?: ReactNode;
  onConfirm: () => void;
}) {
  return (
    <DeleteDialog
      open={open}
      onOpenChange={onOpenChange}
      title={<FormattedMessage {...messages.title} values={{ filename }} />}
      description={
        branchName === null ? (
          <FormattedMessage {...messages.description} />
        ) : (
          <FormattedMessage {...messages.branchDescription} values={{ branch: branchName }} />
        )
      }
      confirmLabel={<FormattedMessage {...messages.confirm} />}
      pending={pending}
      failure={failure}
      onConfirm={onConfirm}
    />
  );
}
