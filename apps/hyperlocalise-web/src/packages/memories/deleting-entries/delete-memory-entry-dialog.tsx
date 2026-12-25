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

import { DeleteDialog, DeleteDialogAffected } from "@/components/ui/delete-dialog";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { Language } from "@/components/ui/language";
import { Row } from "@/components/ui/layout/row";
import { useAction } from "@/hooks/use-action";
import type { MemoryEntry } from "@/packages/memories/describing-entries/memory-entry";

import { deleteMemoryEntryDialogMessages as messages } from "./delete-memory-entry-dialog.messages";
import { MemoryEntryPair } from "./naming-entries/memory-entry-pair";

/** Asks before it deletes one entry. */
export function DeleteMemoryEntryDialog<Entry extends MemoryEntry>({
  entry,
  onDelete,
  onDeleted,
  onClose,
}: {
  /** Null keeps the dialog closed. */
  entry: Entry | null;
  /** Rejects with the reason, which the dialog then shows. */
  onDelete: (entry: Entry) => Promise<unknown>;
  onDeleted: (entry: Entry) => void;
  onClose: () => void;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const deletion = useAction<Entry>({
    onStart: failure.clear,
    run: onDelete,
    onDone: (_result, deleted) => {
      onDeleted(deleted);
      onClose();
    },
    onFail: (_entry, error) => failure.show(intl.formatMessage(messages.entryDeleteFailed), error),
  });
  return (
    <DeleteDialog
      open={entry !== null}
      onOpenChange={(open) => {
        if (open) return;
        failure.clear();
        onClose();
      }}
      title={<FormattedMessage {...messages.confirmEntryDeleteTitle} />}
      description={<FormattedMessage {...messages.confirmEntryDeleteBody} />}
      confirmLabel={<FormattedMessage {...messages.confirmEntryDeleteAction} />}
      pending={deletion.isPending}
      failure={failure.notice}
      onConfirm={() => {
        if (entry) deletion.start(entry);
      }}
    >
      {entry ? (
        <DeleteDialogAffected
          title={
            <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
              <Language locale={entry.sourceLocale} />
              <Language locale={entry.targetLocale} />
            </Row>
          }
          items={[{ id: entry.id, name: <MemoryEntryPair entry={entry} /> }]}
        />
      ) : null}
    </DeleteDialog>
  );
}
