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

import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { DateInput } from "@/components/ui/date-input";
import { PassedDueDayAlert } from "@/components/ui/due-date";
import { FormDialog } from "@/components/ui/form-dialog";
import { Row } from "@/components/ui/layout/row";
import { calendarDay, displayTimeZone, endOfCalendarDay } from "@/lib/time-zone/calendar-day";

import { jobSelectionBarMessages as messages } from "./job-selection-bar.messages";

/** The day being picked, typed or in a calendar. */
function DueDayFields({
  day,
  missing,
  onDayChange,
}: {
  day: string;
  missing: boolean;
  onDayChange: (day: string) => void;
}) {
  const intl = useIntl();
  return (
    <>
      <DateInput
        calendar={false}
        aria-label={intl.formatMessage(messages.dueDateInputAria)}
        aria-invalid={(missing && !day) || undefined}
        value={day}
        onValueChange={onDayChange}
      />
      <Calendar value={day || null} onValueChange={onDayChange} />
      <PassedDueDayAlert day={day} />
    </>
  );
}

/** Picks the day that jobs are due, or takes their due date away. For a popover. */
export function JobDueDateForm({
  onSubmit,
}: {
  /** With the end of the day in the person's time zone, or null for no due date. */
  onSubmit: (dueAt: string | null) => void;
}) {
  const intl = useIntl();
  const [day, setDay] = useState("");
  const [missing, setMissing] = useState(false);
  return (
    <>
      <DueDayFields day={day} missing={missing} onDayChange={setDay} />
      <Row spacing="1u" alignX="spaceBetween" alignY="center" width="auto">
        <Button type="button" variant="ghost" size="sm" onClick={() => onSubmit(null)}>
          <FormattedMessage {...messages.clearDueDate} />
        </Button>
        <Button
          type="button"
          size="sm"
          // Never disabled: a typed date only counts once this press leaves its field.
          onClick={() => {
            if (day) onSubmit(endOfCalendarDay(day, displayTimeZone(intl)));
            else setMissing(true);
          }}
        >
          <FormattedMessage {...messages.applyDueDate} />
        </Button>
      </Row>
    </>
  );
}

/** Picks the day in a dialog, for "Pick a date…" in the menu of a job. */
export function JobDueDateDialog({
  open,
  count,
  value,
  onOpenChange,
  onSubmit,
}: {
  open: boolean;
  /** How many jobs get the date. */
  count: number;
  /** The due date that the jobs share, as ISO. */
  value?: string | null;
  onOpenChange: (open: boolean) => void;
  onSubmit: (dueAt: string) => void;
}) {
  const intl = useIntl();
  const timeZone = displayTimeZone(intl);
  const [day, setDay] = useState(() => (value ? calendarDay(value, timeZone) : ""));
  const [missing, setMissing] = useState(false);
  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      size="sm"
      title={<FormattedMessage {...messages.dueDateTitle} values={{ count }} />}
      description={<FormattedMessage {...messages.dueDateDescription} />}
      submitLabel={<FormattedMessage {...messages.applyDueDate} />}
      onSubmit={() => {
        if (day) onSubmit(endOfCalendarDay(day, timeZone));
        else setMissing(true);
      }}
    >
      <DueDayFields day={day} missing={missing} onDayChange={setDay} />
    </FormDialog>
  );
}
