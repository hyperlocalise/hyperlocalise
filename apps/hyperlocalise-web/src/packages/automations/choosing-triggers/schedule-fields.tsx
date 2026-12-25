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
import type { ReactNode } from "react";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { FieldError } from "@/components/ui/field";
import { Select, SelectContent, SelectItem } from "@/components/ui/select";
import { Text } from "@/components/ui/typography";

import { choosingTriggersMessages as messages } from "./choosing-triggers.messages";
import { PillSelectTrigger, Prose } from "./reading-as-prose/trigger-line";

export type AutomationSchedule = {
  cadence: "hourly" | "daily" | "weekly";
  /** 0 is Sunday. Only a weekly schedule uses it. */
  dayOfWeek: number;
  /** From 0 to 23, in the chosen time zone. An hourly schedule doesn't use it. */
  hour: number;
};

function formatHour(hourUtc: number) {
  return `${String(hourUtc).padStart(2, "0")}:00`;
}

const CADENCE_MESSAGE_BY_VALUE: Record<AutomationSchedule["cadence"], MessageDescriptor> = {
  hourly: messages.cadenceHour,
  daily: messages.cadenceDay,
  weekly: messages.cadenceWeek,
};

/** How often the automation runs, and when. */
export function ScheduleFields({
  schedule,
  weekdays,
  timeZoneField,
  disabled,
  error,
  onChange,
}: {
  schedule: AutomationSchedule;
  /** The days to choose from, in order. */
  weekdays: Array<{ value: number; label: string }>;
  /** The app's time zone select. An hourly schedule doesn't show it. */
  timeZoneField: ReactNode;
  disabled?: boolean;
  error?: string;
  onChange: (change: Partial<AutomationSchedule>) => void;
}) {
  const intl = useIntl();
  const selectedWeekday = weekdays.find((weekday) => weekday.value === schedule.dayOfWeek);

  return (
    <>
      <Prose>
        <FormattedMessage {...messages.every} />
      </Prose>
      <Select
        value={schedule.cadence}
        onValueChange={(value) => onChange({ cadence: value as AutomationSchedule["cadence"] })}
        disabled={disabled}
      >
        <PillSelectTrigger aria-label={intl.formatMessage(messages.cadenceAriaLabel)}>
          <Text tagName="span" lineClamp={1} size="inherit">
            <FormattedMessage {...CADENCE_MESSAGE_BY_VALUE[schedule.cadence]} />
          </Text>
        </PillSelectTrigger>
        <SelectContent>
          <SelectItem value="hourly">
            <FormattedMessage {...messages.cadenceHour} />
          </SelectItem>
          <SelectItem value="daily">
            <FormattedMessage {...messages.cadenceDay} />
          </SelectItem>
          <SelectItem value="weekly">
            <FormattedMessage {...messages.cadenceWeek} />
          </SelectItem>
        </SelectContent>
      </Select>
      {schedule.cadence === "weekly" ? (
        <>
          <Prose>
            <FormattedMessage {...messages.onWeekday} />
          </Prose>
          <Select
            value={String(schedule.dayOfWeek)}
            onValueChange={(value) => onChange({ dayOfWeek: Number(value) })}
            disabled={disabled}
          >
            <PillSelectTrigger aria-label={intl.formatMessage(messages.weekdayAriaLabel)}>
              <Text tagName="span" lineClamp={1} size="inherit">
                {selectedWeekday?.label}
              </Text>
            </PillSelectTrigger>
            <SelectContent>
              {weekdays.map((weekday) => (
                <SelectItem key={weekday.value} value={String(weekday.value)}>
                  {weekday.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </>
      ) : null}
      {schedule.cadence !== "hourly" ? (
        <>
          <Prose>
            <FormattedMessage {...messages.at} />
          </Prose>
          <Select
            value={String(schedule.hour)}
            onValueChange={(value) => onChange({ hour: Number(value) })}
            disabled={disabled}
          >
            <PillSelectTrigger aria-label={intl.formatMessage(messages.hourAriaLabel)}>
              <Text tagName="span" lineClamp={1} size="inherit">
                {formatHour(schedule.hour)}
              </Text>
            </PillSelectTrigger>
            <SelectContent maxHeight="medium">
              {Array.from({ length: 24 }, (_, hour) => (
                <SelectItem key={hour} value={String(hour)}>
                  {formatHour(hour)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {timeZoneField}
        </>
      ) : null}
      <FieldError size="xsmall">{error}</FieldError>
    </>
  );
}
