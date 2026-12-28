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
import type { IntlShape } from "react-intl";

import { DateRangeInput } from "@/components/ui/date-input";
import { Rows } from "@/components/ui/layout/rows";
import { Text } from "@/components/ui/typography";
import { datePeriods, firstDayOf, type DatePeriod } from "@/lib/time-zone/date-periods";

import type { ViewToolbarFilterCategory } from "./view-toolbar";
import {
  CUSTOM_DATES_VALUE,
  selectedDatePeriod,
  type DateFilterRange,
} from "./view-toolbar-filter-values";
import { viewToolbarMessages as messages } from "./view-toolbar.messages";
import { FULL_DAY, formatFullDay } from "@/lib/time-zone/format-timestamp";

const PERIOD_MESSAGES = {
  today: messages.today,
  last_7_days: messages.last7Days,
  last_30_days: messages.last30Days,
};

/** The chosen days as text, such as "1 – 20 Nov 2026". The days have no time zone of their own. */
export function dateRangeLabel(intl: IntlShape, range: DateFilterRange) {
  const { to } = range;
  const from = firstDayOf(range.from);
  const format = { ...FULL_DAY, timeZone: "UTC" };
  if (from && to) return intl.formatDateTimeRange(new Date(from), new Date(to), format);
  return from
    ? intl.formatMessage(messages.sinceDate, { date: formatFullDay(from, intl) })
    : intl.formatMessage(messages.untilDate, { date: formatFullDay(to!, intl) });
}

/**
 * A date field for a Filter menu: Today, Last 7 days and Last 30 days, then two date inputs. Read
 * its selection with `selectedDatePeriod`, and apply a picked value with `toggleDatePeriod`.
 */
export function dateFilterCategory<TField extends string>({
  intl,
  id,
  label,
  icon,
  range,
  hint,
  onRangeChange,
}: {
  intl: IntlShape;
  id: TField;
  label: string;
  icon?: ReactNode;
  range: DateFilterRange;
  /** Shown under the date inputs, such as whose time zone the days are in. */
  hint?: ReactNode;
  onRangeChange: (range: DateFilterRange) => void;
}): ViewToolbarFilterCategory<TField> {
  const custom = selectedDatePeriod(range)[0] === CUSTOM_DATES_VALUE;
  return {
    id,
    label,
    icon,
    choice: "one",
    operator: "none",
    secondary: true,
    options: [
      ...(Object.keys(datePeriods) as DatePeriod[]).map((period) => ({
        value: period,
        label: intl.formatMessage(PERIOD_MESSAGES[period]),
      })),
      ...(custom ? [{ value: CUSTOM_DATES_VALUE, label: dateRangeLabel(intl, range) }] : []),
    ],
    footer: (
      <Rows spacing="1u">
        <DateRangeInput
          size="sm"
          labels="visible"
          fromLabel={intl.formatMessage(messages.dateFrom)}
          toLabel={intl.formatMessage(messages.dateTo)}
          value={{ from: firstDayOf(range.from) ?? "", to: range.to ?? "" }}
          onValueChange={(next) =>
            onRangeChange({ from: next.from || undefined, to: next.to || undefined })
          }
        />
        {hint ? (
          <Text size="xsmall" tone="subtle" breakBehavior="word">
            {hint}
          </Text>
        ) : null}
      </Rows>
    ),
  };
}
