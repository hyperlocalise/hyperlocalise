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
"use client";

import { useState } from "react";
import { FloppyDiskIcon, TrashIcon } from "@phosphor-icons/react";
import { useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { DeleteDialog } from "@/components/ui/delete-dialog";
import { FailureNotice, useFailureNotice } from "@/components/ui/failure-notice";
import { FormDialog } from "@/components/ui/form-dialog";
import { Box } from "@/components/ui/layout/box";
import { writeDuration } from "@/packages/reports/measuring-work/duration";

import { useAction } from "@/hooks/use-action";
import type { TimeEntry, TimeEntryChange } from "./time-entry";
import { editTimeDialogMessages as messages } from "./edit-time-dialog.messages";
import { readLoggedMinutes, TimeEntryFields } from "./time-entry-fields";
import { logTimeDialogMessages } from "./log-time-dialog.messages";
import { formatFullDay } from "@/lib/time-zone/format-timestamp";

/** Changes the day, time or note of a time entry, or deletes it. */
export function EditTimeDialog({
  entry,
  today,
  onSave,
  onDelete,
  onSaved,
  onClose,
}: {
  entry: TimeEntry;
  today: string;
  /** Saves the entry, and is over once the page has the new figures. */
  onSave: (change: TimeEntryChange) => Promise<unknown>;
  /** Deletes the entry. The app closes this as soon as that worked, before it reads the page again. */
  onDelete: (id: string) => Promise<unknown>;
  onSaved: () => void;
  onClose: () => void;
}) {
  const intl = useIntl();
  const [workDate, setWorkDate] = useState(entry.workDate.slice(0, 10));
  const [time, setTime] = useState(writeDuration(entry.minutes));
  const [note, setNote] = useState(entry.note ?? "");
  const [timeError, setTimeError] = useState<string>();
  const failure = useFailureNotice();
  const [asking, setAsking] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const edit = useAction({
    run: onSave,
    onDone: () => {
      onSaved();
      onClose();
    },
    onFail: (_change, cause) => failure.show(intl.formatMessage(messages.timeSaveFailed), cause),
  });
  const remove = useAction({
    onStart: () => setDeleteError(null),
    run: onDelete,
    onFail: (_id, cause) => setDeleteError(cause instanceof Error ? cause.message : String(cause)),
  });
  const busy = edit.isPending || remove.isPending;

  function save() {
    failure.clear();
    const minutes = readLoggedMinutes(time);
    setTimeError(
      minutes === null ? intl.formatMessage(logTimeDialogMessages.timeInvalid) : undefined,
    );
    if (minutes === null) return;
    // The note is sent even when empty, so that it can be cleared.
    edit.start({ id: entry.id, workDate, minutes, note: note.trim() });
  }

  // A day without a time zone, so it is read and shown as the same day everywhere.
  const entryDate = formatFullDay(entry.workDate.slice(0, 10), intl);

  return (
    <>
      <FormDialog
        open
        onOpenChange={(open) => (open || busy ? null : onClose())}
        title={intl.formatMessage(messages.editTimeTitle)}
        description={intl.formatMessage(messages.editTimeDescription)}
        submitLabel={intl.formatMessage(messages.saveTime)}
        submitIcon={<FloppyDiskIcon data-icon="inline-start" />}
        submitDisabled={remove.isPending}
        pending={edit.isPending}
        failure={failure.notice}
        otherAction={
          <Button variant="destructive" disabled={edit.isPending} onClick={() => setAsking(true)}>
            <TrashIcon data-icon="inline-start" />
            {intl.formatMessage(messages.deleteTime)}
          </Button>
        }
        onSubmit={save}
      >
        <Box>
          <TimeEntryFields
            workDate={workDate}
            today={today}
            time={time}
            timeError={timeError}
            disabled={busy}
            onWorkDateChange={setWorkDate}
            onTimeChange={setTime}
            note={note}
            onNoteChange={setNote}
          />
        </Box>
      </FormDialog>
      <DeleteDialog
        open={asking}
        onOpenChange={(open) => {
          setAsking(open);
          if (!open) setDeleteError(null);
        }}
        title={intl.formatMessage(messages.deleteTimeTitle, {
          time: writeDuration(entry.minutes),
          date: entryDate,
        })}
        description={intl.formatMessage(messages.deleteTimeDescription)}
        confirmLabel={intl.formatMessage(messages.deleteTime)}
        pending={remove.isPending}
        failure={
          deleteError !== null ? (
            <FailureNotice
              title={intl.formatMessage(messages.timeDeleteFailed)}
              reason={deleteError}
            />
          ) : null
        }
        onConfirm={() => remove.start(entry.id)}
      />
    </>
  );
}
