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
import type { ViewToolbarActiveFilter, ViewToolbarFilterCategory } from "./view-toolbar";

/** The row of active filters a menu's selection gives: one entry per field that has a value. */
export function activeFiltersOf<TField extends string>(
  categories: readonly ViewToolbarFilterCategory<TField>[],
  selectedValues: Readonly<Partial<Record<TField, readonly string[]>>>,
): ViewToolbarActiveFilter<TField>[] {
  return categories.flatMap((category) => {
    const values = selectedValues[category.id];
    if (!values?.length) return [];
    const options = values.map((value) =>
      category.options.find((option) => option.value === value),
    );
    return [
      {
        id: category.id,
        field: category.id,
        fieldLabel: category.label,
        valueLabel: values.map((value, index) => options[index]?.label ?? value).join(", "),
        // An icon belongs to one value, so several are told by their names.
        valueIcon: options.length === 1 ? options[0]?.icon : undefined,
      },
    ];
  });
}

/** Days as `YYYY-MM-DD`. Both ends count, and a missing end is open. */
export type DateFilterRange = { from?: string; to?: string };

/** Periods that end today, by how many days before today they start. */
export const datePeriods = { today: 0, last_7_days: 6, last_30_days: 29 } as const;
export type DatePeriod = keyof typeof datePeriods;

/** Stands for days someone picked that are none of the periods. */
export const CUSTOM_DATES_VALUE = "custom";

/** A calendar day in the person's own time zone, as the date fields write it. */
export function calendarDay(daysAgo = 0, now = new Date()) {
  const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() - daysAgo);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`;
}

/** The selected value of a date field: a period, `CUSTOM_DATES_VALUE`, or none. */
export function selectedDatePeriod({ from, to }: DateFilterRange): string[] {
  if (!from && !to) return [];
  const period = Object.entries(datePeriods).find(
    ([, daysAgo]) => !to && from === calendarDay(daysAgo),
  );
  return [period?.[0] ?? CUSTOM_DATES_VALUE];
}

/** The days after someone picks a value of a date field. Picking the one that is on clears it. */
export function toggleDatePeriod(range: DateFilterRange, value: string): DateFilterRange {
  if (selectedDatePeriod(range)[0] === value) return {};
  return value in datePeriods ? { from: calendarDay(datePeriods[value as DatePeriod]) } : range;
}
