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
import { ArrowCounterClockwiseIcon } from "@phosphor-icons/react";
import { useState } from "react";
import { FormattedMessage } from "react-intl";

import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Text } from "@/components/ui/typography";

import { undoJobButtonMessages as messages } from "./undo-job-button.messages";

/** What an undo of the job would do now. */
export type UndoableJob = {
  /** Translations the job wrote. When it is `tooLarge`, the most that `onUndo` can put back. */
  translationCount: number;
  /** Those that nobody changed since. */
  undoableCount: number;
  tooLarge: boolean;
};

/** Puts back what a job wrote, after a question. Nothing when there is nothing left to put back. */
export function UndoJobButton({
  job: { translationCount, undoableCount, tooLarge },
  pending = false,
  onUndo,
  onUndoLarge,
}: {
  job: UndoableJob;
  pending?: boolean;
  onUndo: () => void;
  /** Undoes a job that is `tooLarge`, and asks first. Without it, such a job has no button. */
  onUndoLarge?: () => void;
}) {
  const [open, setOpen] = useState(false);
  if (undoableCount === 0) return null;
  if (tooLarge) {
    if (!onUndoLarge) return null;
    return (
      <Button size="xs" variant="outline" pending={pending} onClick={onUndoLarge}>
        <ArrowCounterClockwiseIcon data-icon="inline-start" />
        <FormattedMessage {...messages.undoAll} />
      </Button>
    );
  }
  const changedSince = translationCount - undoableCount;
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={setOpen}
      trigger={
        <Button size="xs" variant="outline" pending={pending}>
          <ArrowCounterClockwiseIcon data-icon="inline-start" />
          <FormattedMessage {...messages.undo} values={{ count: undoableCount }} />
        </Button>
      }
      title={<FormattedMessage {...messages.title} />}
      description={<FormattedMessage {...messages.description} values={{ count: undoableCount }} />}
      cancelLabel={<FormattedMessage {...messages.cancel} />}
      confirmLabel={<FormattedMessage {...messages.confirm} />}
      icon={ArrowCounterClockwiseIcon}
      onConfirm={() => {
        setOpen(false);
        onUndo();
      }}
    >
      {changedSince > 0 ? (
        <Text size="small" tone="subtle">
          <FormattedMessage {...messages.changedSince} values={{ count: changedSince }} />
        </Text>
      ) : null}
    </ConfirmDialog>
  );
}
