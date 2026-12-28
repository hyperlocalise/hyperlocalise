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

import { DateInput } from "@/components/ui/date-input";
import { CalendarBlankIcon, CaretDownIcon } from "@phosphor-icons/react";
import { useId, useState } from "react";
import { useIntl } from "react-intl";
import { addMonths } from "@ui-sdk/react/date";

import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Field, FieldLabel } from "@/components/ui/field";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { REPORT_PRESET_DAYS } from "@/packages/reports/measuring-work/report-period";
import {
  REPORT_WEEK_STARTS,
  type ReportWeekStart,
} from "@/packages/reports/measuring-work/report-units";

import { reportsFiltersMessages as messages } from "./reports-filters.messages";
import type { ReportSettings } from "./report-settings";
import { reportDates } from "./report-dates";
import type { ReportsPreset, ReportsUrlState } from "./reports-url-state";

type Intl = ReturnType<typeof useIntl>;

const PRESETS: readonly ReportsPreset[] = [
  ...REPORT_PRESET_DAYS.map((days) => String(days) as ReportsPreset),
  "month",
  "last_month",
  "quarter",
  "all",
];

function presetLabel(intl: Intl, preset: ReportsPreset) {
  switch (preset) {
    case "month":
      return intl.formatMessage(messages.presetMonth);
    case "last_month":
      return intl.formatMessage(messages.presetLastMonth);
    case "quarter":
      return intl.formatMessage(messages.presetQuarter);
    case "all":
      return intl.formatMessage(messages.presetAll);
    default:
      return intl.formatMessage(messages.presetLastDays, { days: Number(preset) });
  }
}

const toDate = (day: string) => new Date(`${day}T00:00:00Z`);

/** The dates a report covers, shortened where they share a month or year. */
function formatRange(intl: Intl, from: string, to: string) {
  return intl.formatDateTimeRange(toDate(from), toDate(to), {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

/**
 * The dates filter: one button naming the range, which opens the ready-made ranges beside a
 * calendar. A ready-made range moves with today; dates picked on the calendar (the first day,
 * then the last) or typed are fixed. Days are UTC, from the day Reports started to today.
 */
export function ReportsDateRange({
  state,
  settings,
  weekStart = "monday",
  onChange,
}: {
  state: ReportsUrlState;
  settings: Pick<ReportSettings, "today" | "startedDay">;
  /** The day the reports' weeks start on. */
  weekStart?: ReportWeekStart;
  onChange: (change: Partial<ReportsUrlState>) => void;
}) {
  const intl = useIntl();
  const id = useId();
  const labelId = `${id}-label`;
  const valueId = `${id}-value`;
  const [open, setOpen] = useState(false);
  // The first day picked on the calendar, until the last is picked.
  const [pickedFrom, setPickedFrom] = useState<string | null>(null);
  const dates = reportDates(state, settings.today, settings.startedDay);
  const range = formatRange(intl, dates.from, dates.to);
  const first =
    settings.startedDay && settings.startedDay < settings.today
      ? settings.startedDay
      : settings.today;
  const applyCustom = (from: string, to: string) => {
    setPickedFrom(null);
    onChange(from <= to ? { range: "custom", from, to } : { range: "custom", from: to, to: from });
  };
  // Two months, the range's last on the right; the calendar stops at the first month allowed.
  const leftMonth = addMonths(dates.to, -1).slice(0, 7);

  return (
    <Field width="auto">
      <FieldLabel id={labelId} visuallyHidden>
        {intl.formatMessage(messages.dates)}
      </FieldLabel>
      <Popover
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          setPickedFrom(null);
        }}
      >
        <PopoverTrigger
          render={
            // Named by the label and the range it shows.
            <Button
              variant="pill"
              size="compact"
              aria-labelledby={`${labelId} ${valueId}`}
              width="shrink"
            />
          }
        >
          <CalendarBlankIcon aria-hidden />
          <Text tagName="span" id={valueId} lineClamp={1} numeric="tabular" size="inherit">
            {state.range === "custom"
              ? range
              : intl.formatMessage(messages.presetRange, {
                  preset: presetLabel(intl, state.range),
                  range,
                })}
          </Text>
          <CaretDownIcon aria-hidden className="ms-auto" />
        </PopoverTrigger>
        <PopoverContent
          align="start"
          aria-label={intl.formatMessage(messages.dates)}
          width="auto"
          padding="0"
          spacing="0"
          overflow="auto"
        >
          <Box display="flex" collapseBelow="small">
            <ul
              aria-label={intl.formatMessage(messages.readyRanges)}
              className="flex flex-wrap gap-1 border-b p-2 sm:w-44 sm:flex-col sm:flex-nowrap sm:border-e sm:border-b-0"
            >
              {PRESETS.map((preset) => (
                <Box tagName="li" key={preset}>
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-pressed={state.range === preset}
                    width="full"
                    align="start"
                    weight="regular"
                    onClick={() => {
                      onChange({ range: preset });
                      setOpen(false);
                    }}
                  >
                    {presetLabel(intl, preset)}
                  </Button>
                </Box>
              ))}
            </ul>
            <Box display="flex" flexDirection="column" spacing="1.5u" padding="1.5u">
              <Row spacing="1u">
                <Field>
                  <FieldLabel>{intl.formatMessage(messages.from)}</FieldLabel>
                  <DateInput
                    calendar={false}
                    clearable={false}
                    value={dates.from}
                    min={first}
                    max={settings.today}
                    onValueChange={(from) => applyCustom(from, dates.to)}
                  />
                </Field>
                <Field>
                  <FieldLabel>{intl.formatMessage(messages.to)}</FieldLabel>
                  <DateInput
                    calendar={false}
                    clearable={false}
                    value={dates.to}
                    min={first}
                    max={settings.today}
                    onValueChange={(to) => applyCustom(dates.from, to)}
                  />
                </Field>
              </Row>
              <Calendar
                mode="range"
                months={2}
                // As the charts' weeks start, not as the language's do. 0 is Sunday.
                weekStartsOn={(REPORT_WEEK_STARTS.indexOf(weekStart) + 1) % 7}
                defaultMonth={leftMonth}
                today={settings.today}
                min={first}
                max={settings.today}
                value={[dates.from, dates.to]}
                onAnchorChange={(day) => setPickedFrom(day)}
                onValueChange={([from, to]) => {
                  applyCustom(from, to);
                  setOpen(false);
                }}
              />
              <Text aria-live="polite" size="xsmall" tone="subtle">
                {intl.formatMessage(pickedFrom ? messages.pickLastDay : messages.pickFirstDay)}
              </Text>
            </Box>
          </Box>
        </PopoverContent>
      </Popover>
    </Field>
  );
}
