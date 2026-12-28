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
import { useState } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import type { ContentEditorBulkProgressListener } from "@/components/content-editor/shared/dependencies";
import { DeleteDialog } from "@/components/ui/delete-dialog";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { OperationProgress } from "@/components/ui/operation-progress";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";

import { contentEditorDeleteCommentsDialogMessages as messages } from "./content-editor-delete-comments-dialog.messages";

type Choice = "resolved" | "all";

/** Asks which comments on the ticked strings to delete for good. */
export function ContentEditorDeleteCommentsDialog({
  open,
  onOpenChange,
  stringCount,
  language,
  onDelete,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  stringCount: number;
  /** The name of the language whose comments go. */
  language: string;
  onDelete: (onlyResolved: boolean, onProgress: ContentEditorBulkProgressListener) => Promise<void>;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const [wasOpen, setWasOpen] = useState(open);
  // Resolved threads first, because what is deleted can't come back.
  const [choice, setChoice] = useState<Choice>("resolved");
  const [isDeleting, setIsDeleting] = useState(false);
  /** Set while the strings take more than one request. */
  const [progress, setProgress] = useState<{ completed: number; total: number } | null>(null);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setChoice("resolved");
      failure.clear();
    }
  }

  async function confirm() {
    failure.clear();
    setIsDeleting(true);
    try {
      await onDelete(choice === "resolved", (completed, total) =>
        setProgress({ completed, total }),
      );
      onOpenChange(false);
    } catch (error) {
      failure.show(intl.formatMessage(messages.failed), error);
    } finally {
      setIsDeleting(false);
      setProgress(null);
    }
  }

  return (
    <DeleteDialog
      open={open}
      onOpenChange={onOpenChange}
      title={<FormattedMessage {...messages.title} values={{ count: stringCount }} />}
      description={<FormattedMessage {...messages.description} values={{ language }} />}
      confirmLabel={<FormattedMessage {...messages.confirm} />}
      pending={isDeleting}
      failure={failure.notice}
      onConfirm={() => void confirm()}
    >
      <RadioGroup<Choice>
        variant="card"
        aria-label={intl.formatMessage(messages.choice)}
        value={choice}
        disabled={isDeleting}
        onValueChange={setChoice}
      >
        <RadioGroupItem
          value="resolved"
          description={<FormattedMessage {...messages.onlyResolvedDescription} />}
        >
          <FormattedMessage {...messages.onlyResolved} />
        </RadioGroupItem>
        <RadioGroupItem value="all" description={<FormattedMessage {...messages.allDescription} />}>
          <FormattedMessage {...messages.all} />
        </RadioGroupItem>
      </RadioGroup>
      {progress ? (
        <OperationProgress label={<FormattedMessage {...messages.deleting} />} {...progress} />
      ) : null}
    </DeleteDialog>
  );
}
