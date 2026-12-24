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
import { CalendarBlankIcon } from "@phosphor-icons/react";
import { useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { DatePickerButton } from "@/components/ui/date-input";
import { Text } from "@/components/ui/typography";
import { calendarDay, displayTimeZone, endOfCalendarDay } from "@/lib/time-zone/calendar-day";

import { projectDueDateMessages as messages } from "./project-due-date.messages";
import type { ProjectListRow } from "./project-list";

/** Catches a year typed one digit short. */
const FIRST_DAY = "2000-01-01";

type DueProject = Pick<ProjectListRow, "dueAt" | "openJobCount">;

/** A project is late once its due date has passed and it still has open jobs. */
export function isProjectOverdue(project: DueProject, now: number = Date.now()) {
  return Boolean(project.dueAt) && Date.parse(project.dueAt!) < now && project.openJobCount > 0;
}

/** When a project is due, as text. Nothing without a date. */
export function ProjectDueDateText({ project }: { project: DueProject }) {
  const intl = useIntl();
  if (!project.dueAt) return null;
  const overdue = isProjectOverdue(project);
  return (
    <Text tagName="span" size="inherit" tone={overdue ? "critical" : undefined}>
      {intl.formatMessage(overdue ? messages.overdue : messages.due, {
        date: intl.formatDate(project.dueAt, { dateStyle: "medium" }),
      })}
    </Text>
  );
}

/** A project's due date as text, which opens a calendar. */
export function ProjectDueDateButton({
  project,
  disabled,
  onChange,
}: {
  project: DueProject;
  disabled?: boolean;
  /** The end of the picked day, or null when the date is removed. */
  onChange: (dueAt: string | null) => void;
}) {
  const intl = useIntl();
  const timeZone = displayTimeZone(intl);
  return (
    <DatePickerButton
      label={intl.formatMessage(messages.label)}
      value={project.dueAt ? calendarDay(project.dueAt, timeZone) : ""}
      min={FIRST_DAY}
      disabled={disabled}
      onValueChange={(day) => onChange(day ? endOfCalendarDay(day, timeZone) : null)}
      trigger={<Button type="button" variant="quiet" size="sm" />}
    >
      <CalendarBlankIcon className="size-3.5" data-icon="inline-start" />
      {project.dueAt ? <ProjectDueDateText project={project} /> : intl.formatMessage(messages.set)}
    </DatePickerButton>
  );
}
