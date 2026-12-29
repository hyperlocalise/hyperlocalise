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
import { DateInput } from "@/components/ui/date-input";
import { Grid } from "@/components/ui/layout/grid";
import { TimeInput } from "@/components/ui/time-input";
import { FormattedMessage, useIntl } from "react-intl";

import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { UnsavedMark } from "@/components/ui/unsaved-mark";
import { useRequired } from "@/components/ui/use-form-mistakes";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

import { scheduleFieldsMessages as messages } from "./schedule-fields.messages";
import {
  inspectWallTime,
  timezoneSelectItems,
  type WallTimeOccurrence,
} from "./experiment-schedule";

export type ExperimentScheduleValue = {
  timezone: string;
  startDate: string;
  startTime: string;
  startOccurrence: WallTimeOccurrence;
  endDate: string;
  endTime: string;
  endOccurrence: WallTimeOccurrence;
};

/** Start, end and timezone. A clock time that happens twice asks which one is meant. */
export function HyperlabScheduleFields({
  value,
  unsaved,
  onChange,
}: {
  value: ExperimentScheduleValue;
  /** What was changed on a page that isn't saved yet. */
  unsaved?: { start: boolean; end: boolean; timezone: boolean };
  onChange: (patch: Partial<ExperimentScheduleValue>) => void;
}) {
  const start = inspectWallTime(
    value.startDate,
    value.startTime,
    value.timezone,
    value.startOccurrence,
  );
  const end = inspectWallTime(value.endDate, value.endTime, value.timezone, value.endOccurrence);
  const timezoneItems = timezoneSelectItems(value.timezone);

  return (
    <Rows spacing="2u">
      <MomentFields
        id="start"
        legend={<FormattedMessage {...messages.startsLabel} />}
        dateLabel={<FormattedMessage {...messages.startDateLabel} />}
        timeLabel={<FormattedMessage {...messages.startTimeLabel} />}
        unsaved={unsaved?.start}
        date={value.startDate}
        time={value.startTime}
        timezone={value.timezone}
        occurrence={value.startOccurrence}
        onDate={(startDate) => onChange({ startDate })}
        onTime={(startTime) => onChange({ startTime })}
        onOccurrence={(startOccurrence) => onChange({ startOccurrence })}
      />
      <MomentFields
        id="end"
        legend={<FormattedMessage {...messages.endsLabel} />}
        dateLabel={<FormattedMessage {...messages.endDateLabel} />}
        timeLabel={<FormattedMessage {...messages.endTimeLabel} />}
        unsaved={unsaved?.end}
        date={value.endDate}
        time={value.endTime}
        timezone={value.timezone}
        occurrence={value.endOccurrence}
        onDate={(endDate) => onChange({ endDate })}
        onTime={(endTime) => onChange({ endTime })}
        onOccurrence={(endOccurrence) => onChange({ endOccurrence })}
      />
      {start.iso && end.iso && end.iso <= start.iso ? (
        <FieldError>
          <FormattedMessage {...messages.scheduleOrderHint} />
        </FieldError>
      ) : null}
      <Field>
        <FieldLabel htmlFor="hyperlab-timezone" unsaved={unsaved?.timezone}>
          <FormattedMessage {...messages.timezoneLabel} />
        </FieldLabel>
        <Select
          value={value.timezone}
          items={timezoneItems}
          onValueChange={(timezone) => {
            if (timezone) {
              onChange({ timezone });
            }
          }}
        >
          <SelectTrigger id="hyperlab-timezone" width="xl">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              {timezoneItems.map((item) => (
                <SelectItem key={item.value} value={item.value} label={item.label}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
      </Field>
    </Rows>
  );
}

function MomentFields({
  id,
  legend,
  dateLabel,
  timeLabel,
  unsaved = false,
  date,
  time,
  timezone,
  occurrence,
  onDate,
  onTime,
  onOccurrence,
}: {
  id: "start" | "end";
  legend: ReactNode;
  dateLabel: ReactNode;
  timeLabel: ReactNode;
  unsaved?: boolean;
  date: string;
  time: string;
  timezone: string;
  occurrence: WallTimeOccurrence;
  onDate: (value: string) => void;
  onTime: (value: string) => void;
  onOccurrence: (value: WallTimeOccurrence) => void;
}) {
  const intl = useIntl();
  const missingDate = useRequired(
    date,
    intl.formatMessage(id === "start" ? messages.startDateMissing : messages.endDateMissing),
  );
  const missingTime = useRequired(
    time,
    intl.formatMessage(id === "start" ? messages.startTimeMissing : messages.endTimeMissing),
  );
  const earlier = inspectWallTime(date, time, timezone, "earlier");
  const later = inspectWallTime(date, time, timezone, "later");
  const offset = (iso: string | null) =>
    iso
      ? (new Intl.DateTimeFormat(intl.locale, { timeZone: timezone, timeZoneName: "shortOffset" })
          .formatToParts(new Date(iso))
          .find((part) => part.type === "timeZoneName")?.value ?? "")
      : "";
  const occurrences = [
    {
      value: "earlier",
      label: intl.formatMessage(messages.occurrenceEarlier, { offset: offset(earlier.iso) }),
    },
    {
      value: "later",
      label: intl.formatMessage(messages.occurrenceLater, { offset: offset(later.iso) }),
    },
  ];

  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-2 text-sm font-medium">
        <Row spacing="1u" alignY="center" constrainChildren={false}>
          {legend}
          {unsaved ? <UnsavedMark /> : null}
        </Row>
      </legend>
      <Grid columns={{ small: 2, base: 1 }} spacing="1.5u">
        <Field>
          <FieldLabel htmlFor={`hyperlab-${id}-date`}>{dateLabel}</FieldLabel>
          <DateInput id={`hyperlab-${id}-date`} value={date} onValueChange={onDate} />
          <FieldError>{missingDate}</FieldError>
        </Field>
        <Field>
          <FieldLabel htmlFor={`hyperlab-${id}-time`}>{timeLabel}</FieldLabel>
          <TimeInput id={`hyperlab-${id}-time`} value={time} onValueChange={onTime} />
          <FieldError>{missingTime}</FieldError>
        </Field>
      </Grid>
      {earlier.status === "nonexistent" ? (
        <FieldError>
          <FormattedMessage {...messages.scheduleNonexistent} />
        </FieldError>
      ) : null}
      {earlier.status === "ambiguous" ? (
        <Field>
          <FieldLabel htmlFor={`hyperlab-${id}-occurrence`}>
            <FormattedMessage {...messages.occurrenceLabel} />
          </FieldLabel>
          <Select
            value={occurrence}
            items={occurrences}
            onValueChange={(next) => {
              if (next === "earlier" || next === "later") {
                onOccurrence(next);
              }
            }}
          >
            <SelectTrigger id={`hyperlab-${id}-occurrence`} width="xl">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {occurrences.map((item) => (
                  <SelectItem key={item.value} value={item.value} label={item.label}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
          <FieldDescription>
            <FormattedMessage {...messages.scheduleAmbiguous} />
          </FieldDescription>
        </Field>
      ) : null}
    </fieldset>
  );
}
