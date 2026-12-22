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
import { useState } from "react";
import { XIcon } from "@phosphor-icons/react";
import { useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { calendarDay, displayTimeZone, endOfCalendarDay } from "@/lib/time-zone/calendar-day";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";

import { nativeJobDueDateFieldMessages as messages } from "./native-job-due-date-field.messages";

const FIRST_COMPLETE_YEAR = "1000";

function toDateInputValue(dueAt: string | null | undefined, timeZone: string) {
  if (!dueAt || Number.isNaN(Date.parse(dueAt))) return "";
  return calendarDay(dueAt, timeZone);
}

/** A job's due date: text until clicked, then a date picker. */
export function JobDueDateInput({
  dueAt,
  disabled,
  onSave,
  onClear,
}: {
  dueAt: string | null | undefined;
  disabled?: boolean;
  onSave: (nextDueAt: string) => void;
  /** Left out where the date can be changed but not removed. */
  onClear?: () => void;
}) {
  const intl = useIntl();
  const timeZone = displayTimeZone(intl);
  const value = toDateInputValue(dueAt, timeZone);
  const [isEditing, setIsEditing] = useState(false);
  const [draft, setDraft] = useState<string | null>(null);
  const stopEditing = () => {
    setIsEditing(false);
    setDraft(null);
  };

  // Text until clicked, so a job without a date reads "No due date" rather
  // than showing an empty dd/mm/yyyy picker.
  if (!isEditing) {
    return (
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="-ms-2 -my-1 h-auto px-2 py-1 font-normal"
        disabled={disabled}
        aria-label={intl.formatMessage(messages.dueDateAriaLabel)}
        onClick={() => setIsEditing(true)}
      >
        {dueAt ? (
          intl.formatDate(dueAt, { dateStyle: "medium" })
        ) : (
          <Text tagName="span" tone="subtle" size="inherit">
            {intl.formatMessage(messages.noDueDate)}
          </Text>
        )}
      </Button>
    );
  }

  return (
    <Row spacing="0.5u" alignY="center" width="auto">
      <Input
        type="date"
        size="sm"
        className="w-40"
        aria-label={intl.formatMessage(messages.dueDateAriaLabel)}
        value={draft ?? value}
        disabled={disabled}
        autoFocus
        onBlur={stopEditing}
        onKeyDown={(event) => {
          if (event.key === "Escape") stopEditing();
        }}
        onChange={(event) => {
          const next = event.target.value;
          setDraft(next);
          // Typing a year passes through 0002 and 0020 on its way to 2026.
          if (next === value || (next && next < FIRST_COMPLETE_YEAR)) return;
          if (next) {
            onSave(endOfCalendarDay(next, timeZone));
          } else {
            onClear?.();
          }
        }}
      />
      {value && onClear ? (
        <Button
          type="button"
          size="icon-sm"
          variant="ghost"
          aria-label={intl.formatMessage(messages.clearDueDate)}
          disabled={disabled}
          // Keep the picker focused so the click lands before blur closes it.
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => {
            onClear();
            stopEditing();
          }}
        >
          <XIcon />
        </Button>
      ) : null}
    </Row>
  );
}
