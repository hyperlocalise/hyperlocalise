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
import { GlobeIcon } from "@phosphor-icons/react";
import type { ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { DateInput } from "@/components/ui/date-input";
import { Field, FieldError } from "@/components/ui/field";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { OptionRow, OptionSelect } from "@/components/ui/option-row";
import { TimeInput } from "@/components/ui/time-input";
import { useRequired } from "@/components/ui/use-form-mistakes";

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

/** Start, end and timezone, a row each. A clock time that happens twice asks which one is meant. */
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
  const intl = useIntl();
  const start = inspectWallTime(
    value.startDate,
    value.startTime,
    value.timezone,
    value.startOccurrence,
  );
  const end = inspectWallTime(value.endDate, value.endTime, value.timezone, value.endOccurrence);
  const timezoneLabel = intl.formatMessage(messages.timezoneLabel);

  return (
    <>
      <MomentRow
        id="start"
        label={<FormattedMessage {...messages.startsLabel} />}
        unsaved={unsaved?.start}
        date={value.startDate}
        time={value.startTime}
        timezone={value.timezone}
        occurrence={value.startOccurrence}
        onDate={(startDate) => onChange({ startDate })}
        onTime={(startTime) => onChange({ startTime })}
        onOccurrence={(startOccurrence) => onChange({ startOccurrence })}
      />
      <MomentRow
        id="end"
        label={<FormattedMessage {...messages.endsLabel} />}
        error={
          start.iso && end.iso && end.iso <= start.iso ? (
            <FormattedMessage {...messages.scheduleOrderHint} />
          ) : null
        }
        unsaved={unsaved?.end}
        date={value.endDate}
        time={value.endTime}
        timezone={value.timezone}
        occurrence={value.endOccurrence}
        onDate={(endDate) => onChange({ endDate })}
        onTime={(endTime) => onChange({ endTime })}
        onOccurrence={(endOccurrence) => onChange({ endOccurrence })}
      />
      <OptionRow label={timezoneLabel} unsaved={unsaved?.timezone}>
        <OptionSelect
          label={timezoneLabel}
          value={value.timezone}
          options={timezoneSelectItems(value.timezone).map((item) => ({
            ...item,
            icon: <GlobeIcon />,
          }))}
          onValueChange={(timezone) => onChange({ timezone })}
        />
      </OptionRow>
    </>
  );
}

function MomentRow({
  id,
  label,
  error,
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
  label: ReactNode;
  error?: ReactNode;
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
  const occurrenceLabel = intl.formatMessage(messages.occurrenceLabel);

  return (
    <>
      <OptionRow
        label={label}
        unsaved={unsaved}
        error={
          earlier.status === "nonexistent" ? (
            <FormattedMessage {...messages.scheduleNonexistent} />
          ) : (
            error
          )
        }
      >
        <Box paddingStart="1u" paddingY="0.25u" minWidth="0">
          <Row spacing="1u" alignY="start" wrap="wrap" constrainChildren={false}>
            <Field width="xs">
              <DateInput
                aria-label={intl.formatMessage(
                  id === "start" ? messages.startDateLabel : messages.endDateLabel,
                )}
                value={date}
                onValueChange={onDate}
              />
              <FieldError>{missingDate}</FieldError>
            </Field>
            <Field width="xs">
              <TimeInput
                aria-label={intl.formatMessage(
                  id === "start" ? messages.startTimeLabel : messages.endTimeLabel,
                )}
                value={time}
                onValueChange={onTime}
              />
              <FieldError>{missingTime}</FieldError>
            </Field>
          </Row>
        </Box>
      </OptionRow>
      {earlier.status === "ambiguous" ? (
        <OptionRow
          label={occurrenceLabel}
          help={<FormattedMessage {...messages.scheduleAmbiguous} />}
        >
          <OptionSelect
            label={occurrenceLabel}
            value={occurrence}
            options={[
              {
                value: "earlier",
                label: intl.formatMessage(messages.occurrenceEarlier, {
                  offset: offset(earlier.iso),
                }),
              },
              {
                value: "later",
                label: intl.formatMessage(messages.occurrenceLater, { offset: offset(later.iso) }),
              },
            ]}
            onValueChange={onOccurrence}
          />
        </OptionRow>
      ) : null}
    </>
  );
}
