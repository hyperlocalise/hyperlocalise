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
import { useState, type ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { FormDialog, FormDialogName } from "@/components/ui/form-dialog";

import { branchesPageMessages as messages } from "./branches-page.messages";
import { BRANCH_TITLE_MAX_LENGTH, shortBranchLabel, type ProjectBranch } from "./project-branch";
import { useOnOpen } from "./use-on-open";

/** Changes what people see instead of a branch's name. */
export function BranchTitleDialog({
  open,
  onOpenChange,
  branch,
  pending,
  failure,
  onSave,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Stays set while the dialog closes. */
  branch: ProjectBranch | null;
  pending: boolean;
  failure?: ReactNode;
  onSave: (title: string | null) => void;
}) {
  const intl = useIntl();
  const [title, setTitle] = useState(branch?.title ?? "");
  useOnOpen(open, () => setTitle(branch?.title ?? ""));

  return (
    <FormDialog
      open={open}
      onOpenChange={(nextOpen) => onOpenChange(nextOpen)}
      size="lg"
      title={
        <FormattedMessage
          {...messages.titleTitle}
          values={{ name: branch ? shortBranchLabel({ name: branch.name, title: null }) : "" }}
        />
      }
      description={<FormattedMessage {...messages.titleDescription} />}
      showDescription
      submitLabel={<FormattedMessage {...messages.saveTitle} />}
      pending={pending}
      failure={failure}
      onSubmit={() => onSave(title.trim() || null)}
    >
      <FormDialogName
        label={intl.formatMessage(messages.titleLabel)}
        placeholder={branch?.name ?? ""}
        selectText
        maxLength={BRANCH_TITLE_MAX_LENGTH}
        value={title}
        onValueChange={setTitle}
      />
    </FormDialog>
  );
}
