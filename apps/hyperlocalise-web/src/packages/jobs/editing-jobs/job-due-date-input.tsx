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
import { useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { DatePickerButton } from "@/components/ui/date-input";
import { DueDate, DueDateIcon } from "@/components/ui/due-date";
import { Row } from "@/components/ui/layout/row";
import { PropertyPill } from "@/components/ui/property-menu";
import { Text } from "@/components/ui/typography";
import { calendarDay, displayTimeZone, endOfCalendarDay } from "@/lib/time-zone/calendar-day";

import { jobDueDateInputMessages as messages } from "./job-due-date-input.messages";

/** Catches a year typed one digit short. */
const FIRST_DAY = "2000-01-01";

function toDay(dueAt: string | null | undefined, timeZone: string) {
  if (!dueAt || Number.isNaN(Date.parse(dueAt))) return "";
  return calendarDay(dueAt, timeZone);
}

/** A job's due date as text, which opens a calendar. */
export function JobDueDateInput({
  dueAt,
  closed,
  disabled,
  onSave,
  onClear,
  appearance = "text",
}: {
  dueAt: string | null | undefined;
  /** The job is finished or cancelled, so its date no longer warns. */
  closed?: boolean;
  disabled?: boolean;
  onSave: (nextDueAt: string) => void;
  /** Left out where the date can be changed but not removed. */
  onClear?: () => void;
  /** `pill` is for a side panel, where the date stands without a label. */
  appearance?: "text" | "pill";
}) {
  const intl = useIntl();
  const timeZone = displayTimeZone(intl);
  return (
    <DatePickerButton
      label={intl.formatMessage(messages.dueDateAriaLabel)}
      value={toDay(dueAt, timeZone)}
      min={FIRST_DAY}
      clearable={Boolean(onClear)}
      disabled={disabled}
      onValueChange={(day) => {
        if (day) onSave(endOfCalendarDay(day, timeZone));
        else onClear?.();
      }}
      trigger={
        appearance === "pill" ? (
          <PropertyPill icon={<DueDateIcon value={dueAt} closed={closed} />} empty={!dueAt} />
        ) : (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            weight="regular"
            height="line"
            flushStart
          />
        )
      }
    >
      {dueAt ? (
        <Row tagName="span" spacing="0.5u" alignY="center" width="auto">
          {/* Without DueDate's own icon, whose name would make this "Due date Due Jun 20". */}
          {appearance === "text" ? <DueDateIcon value={dueAt} closed={closed} /> : null}
          <DueDate value={dueAt} closed={closed} showIcon={false} showTooltip={false} />
        </Row>
      ) : appearance === "pill" ? (
        intl.formatMessage(messages.setDueDate)
      ) : (
        <Text tagName="span" tone="subtle" size="inherit">
          {intl.formatMessage(messages.noDueDate)}
        </Text>
      )}
    </DatePickerButton>
  );
}
