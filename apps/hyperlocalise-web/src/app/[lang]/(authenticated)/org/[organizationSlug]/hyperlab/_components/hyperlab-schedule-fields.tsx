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
import { Rows } from "@/components/ui/layout/rows";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

import { hyperlabMessages as sharedMessages } from "./hyperlab.messages";
import { hyperlabExperimentMessages as messages } from "./hyperlab-experiment.messages";
import { inspectWallTime, timezoneSelectItems, type WallTimeOccurrence } from "./hyperlab-schedule";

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
  onChange,
  disabled,
}: {
  value: ExperimentScheduleValue;
  onChange: (patch: Partial<ExperimentScheduleValue>) => void;
  disabled?: boolean;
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
        dateLabel={<FormattedMessage {...sharedMessages.startDateLabel} />}
        timeLabel={<FormattedMessage {...sharedMessages.startTimeLabel} />}
        date={value.startDate}
        time={value.startTime}
        timezone={value.timezone}
        occurrence={value.startOccurrence}
        onDate={(startDate) => onChange({ startDate })}
        onTime={(startTime) => onChange({ startTime })}
        onOccurrence={(startOccurrence) => onChange({ startOccurrence })}
        disabled={disabled}
      />
      <MomentFields
        id="end"
        legend={<FormattedMessage {...messages.endsLabel} />}
        dateLabel={<FormattedMessage {...sharedMessages.endDateLabel} />}
        timeLabel={<FormattedMessage {...sharedMessages.endTimeLabel} />}
        date={value.endDate}
        time={value.endTime}
        timezone={value.timezone}
        occurrence={value.endOccurrence}
        onDate={(endDate) => onChange({ endDate })}
        onTime={(endTime) => onChange({ endTime })}
        onOccurrence={(endOccurrence) => onChange({ endOccurrence })}
        disabled={disabled}
      />
      {start.iso && end.iso && end.iso <= start.iso ? (
        <FieldError>
          <FormattedMessage {...messages.scheduleOrderHint} />
        </FieldError>
      ) : null}
      <Field>
        <FieldLabel htmlFor="hyperlab-timezone">
          <FormattedMessage {...sharedMessages.timezoneLabel} />
        </FieldLabel>
        <Select
          value={value.timezone}
          items={timezoneItems}
          onValueChange={(timezone) => {
            if (timezone) {
              onChange({ timezone });
            }
          }}
          disabled={disabled}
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
  date,
  time,
  timezone,
  occurrence,
  onDate,
  onTime,
  onOccurrence,
  disabled,
}: {
  id: "start" | "end";
  legend: ReactNode;
  dateLabel: ReactNode;
  timeLabel: ReactNode;
  date: string;
  time: string;
  timezone: string;
  occurrence: WallTimeOccurrence;
  onDate: (value: string) => void;
  onTime: (value: string) => void;
  onOccurrence: (value: WallTimeOccurrence) => void;
  disabled?: boolean;
}) {
  const intl = useIntl();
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
      <legend className="mb-2 text-sm font-medium">{legend}</legend>
      <Grid columns={{ small: 2, base: 1 }} spacing="1.5u">
        <Field>
          <FieldLabel htmlFor={`hyperlab-${id}-date`}>{dateLabel}</FieldLabel>
          <DateInput
            id={`hyperlab-${id}-date`}
            value={date}
            onValueChange={onDate}
            disabled={disabled}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor={`hyperlab-${id}-time`}>{timeLabel}</FieldLabel>
          <TimeInput
            id={`hyperlab-${id}-time`}
            value={time}
            onValueChange={onTime}
            disabled={disabled}
          />
        </Field>
      </Grid>
      {earlier.status === "nonexistent" ? (
        <FieldError>
          <FormattedMessage {...sharedMessages.scheduleNonexistent} />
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
            disabled={disabled}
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
            <FormattedMessage {...sharedMessages.scheduleAmbiguous} />
          </FieldDescription>
        </Field>
      ) : null}
    </fieldset>
  );
}
