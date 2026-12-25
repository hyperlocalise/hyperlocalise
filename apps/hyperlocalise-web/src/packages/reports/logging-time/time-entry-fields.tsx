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
import { CalendarBlankIcon, ClockIcon } from "@phosphor-icons/react";
import { useIntl } from "react-intl";

import { DatePickerButton } from "@/components/ui/date-input";
import { FormDialogText } from "@/components/ui/form-dialog";
import { Box } from "@/components/ui/layout/box";
import { OptionInput, OptionRow } from "@/components/ui/option-row";
import { PropertyPill } from "@/components/ui/property-menu";
import { parseDuration, writeDuration } from "@/packages/reports/measuring-work/duration";

import { formatDuration } from "@/packages/reports/showing-figures/report-format";
import { logTimeDialogMessages as messages } from "./log-time-dialog.messages";

const MAX_MINUTES = 24 * 60;

/** The minutes that are typed, or null when they are not between a minute and a day. */
export function readLoggedMinutes(text: string) {
  const minutes = parseDuration(text);
  return minutes !== null && minutes >= 1 && minutes <= MAX_MINUTES ? minutes : null;
}

/** The day, the length and the note of a time entry, as rows of a dialog. */
export function TimeEntryFields({
  workDate,
  today,
  time,
  timeError,
  note,
  disabled,
  onWorkDateChange,
  onTimeChange,
  onNoteChange,
}: {
  workDate: string;
  today: string;
  /** As people type it, such as "1h 30m". */
  time: string;
  timeError?: string;
  note: string;
  disabled: boolean;
  onWorkDateChange: (day: string) => void;
  onTimeChange: (time: string) => void;
  onNoteChange: (note: string) => void;
}) {
  const intl = useIntl();
  const dateLabel = intl.formatMessage(messages.date);
  const timeLabel = intl.formatMessage(messages.time);
  const noteLabel = intl.formatMessage(messages.note);
  const minutes = readLoggedMinutes(time);
  return (
    <>
      <OptionRow label={dateLabel}>
        <DatePickerButton
          label={dateLabel}
          value={workDate}
          max={today}
          today={today}
          clearable={false}
          disabled={disabled}
          onValueChange={onWorkDateChange}
          trigger={<PropertyPill showCaret icon={<CalendarBlankIcon />} />}
        >
          {workDate === today
            ? intl.formatMessage(messages.today)
            : intl.formatDate(`${workDate}T00:00:00Z`, { dateStyle: "medium", timeZone: "UTC" })}
        </DatePickerButton>
      </OptionRow>
      <OptionRow
        label={timeLabel}
        error={timeError}
        // Says how it was read, when that is not as it was typed.
        help={
          minutes !== null && writeDuration(minutes) !== time.trim()
            ? formatDuration(intl, minutes)
            : null
        }
      >
        <OptionInput
          label={timeLabel}
          icon={<ClockIcon />}
          placeholder={writeDuration(90)}
          value={time}
          invalid={Boolean(timeError)}
          disabled={disabled}
          onValueChange={onTimeChange}
        />
      </OptionRow>
      <OptionRow label={noteLabel}>
        <Box width="full" paddingStart="1u">
          <FormDialogText
            label={noteLabel}
            placeholder={intl.formatMessage(messages.notePlaceholder)}
            maxLength={2000}
            value={note}
            disabled={disabled}
            onValueChange={onNoteChange}
          />
        </Box>
      </OptionRow>
    </>
  );
}
