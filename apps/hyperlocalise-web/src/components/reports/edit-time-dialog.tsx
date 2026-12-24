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
import { useFailureNotice } from "@/components/ui/failure-notice";
import { FormDialog } from "@/components/ui/form-dialog";
import { Box } from "@/components/ui/layout/box";
import { writeDuration } from "@/lib/reporting/duration";

import { useDeleteTime, useEditTime, type TaskReport } from "./reports-queries";
import { taskReportMessages as messages } from "./task-report.messages";
import { readLoggedMinutes, TimeEntryFields } from "./time-entry-fields";
import { timeTabMessages as timeMessages } from "./time-tab.messages";

type TimeEntry = TaskReport["time"]["entries"][number];

/** Changes the day, time or note of a time entry, or deletes it. */
export function EditTimeDialog({
  organizationSlug,
  entry,
  today,
  onSaved,
  onDeleted,
  onClose,
}: {
  organizationSlug: string;
  entry: TimeEntry;
  today: string;
  /** Called once the page has the new figures. */
  onSaved: () => void;
  /** Called before the page loads the entries again, while it still shows this one. */
  onDeleted: () => void;
  onClose: () => void;
}) {
  const intl = useIntl();
  const edit = useEditTime(organizationSlug);
  const remove = useDeleteTime(organizationSlug, () => {
    onDeleted();
    onClose();
  });
  const [workDate, setWorkDate] = useState(entry.workDate.slice(0, 10));
  const [time, setTime] = useState(writeDuration(entry.minutes));
  const [note, setNote] = useState(entry.note ?? "");
  const [timeError, setTimeError] = useState<string>();
  const failure = useFailureNotice();
  const busy = edit.isPending || remove.isPending;

  async function run(action: () => Promise<unknown>, failed: string) {
    failure.clear();
    try {
      await action();
    } catch (cause) {
      failure.show(failed, cause);
    }
  }

  function save() {
    const minutes = readLoggedMinutes(time);
    setTimeError(minutes === null ? intl.formatMessage(timeMessages.timeInvalid) : undefined);
    if (minutes === null) return;
    void run(async () => {
      // The note is sent even when empty, so that it can be cleared.
      await edit.mutateAsync({ id: entry.id, workDate, minutes, note: note.trim() });
      onSaved();
      onClose();
    }, intl.formatMessage(messages.timeSaveFailed));
  }

  return (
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
        <Button
          variant="destructive"
          pending={remove.isPending}
          disabled={edit.isPending}
          onClick={() =>
            void run(
              () => remove.mutateAsync(entry.id),
              intl.formatMessage(messages.timeDeleteFailed),
            )
          }
        >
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
  );
}
