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
import {
  chosenOptions,
  isEmptyValue,
  isSelectField,
  type CustomField,
  type CustomFieldOption,
  type CustomFieldValues,
} from "@/packages/custom-fields/defining-fields/custom-field";
import { fieldText, type FieldIntl } from "@/packages/custom-fields/filling-in-fields/field-text";

import type { FieldSort } from "./field-table-view";

type Row = { values: CustomFieldValues };

/** What a filter calls "no value", and the values of a yes or no field. */
export const NO_VALUE_FILTER = "none";

/** One value a list is narrowed by. Several of one field show rows with any of them. */
export type FieldFilter = { fieldId: string; value: string };

/** Everything the fields say about a row, for a search. */
export const fieldSearchText = (
  fields: readonly CustomField[],
  values: CustomFieldValues,
  intl: FieldIntl,
) => fields.map((field) => fieldText(field, values[field.id], intl)).join("\n");

/** Adds a value to the filters, or takes it off. */
export function toggleFieldFilter(
  filters: readonly FieldFilter[],
  fieldId: string,
  value: string,
): FieldFilter[] {
  const without = filters.filter((filter) => filter.fieldId !== fieldId || filter.value !== value);
  return without.length < filters.length ? without : [...filters, { fieldId, value }];
}

/** The rows in the order of a field. Rows without a value stay last, whichever way it goes. */
export function sortByField<T extends Row>(
  rows: readonly T[],
  fields: readonly CustomField[],
  sort: FieldSort | null,
  intl: FieldIntl,
): readonly T[] {
  const field = sort && fields.find((item) => item.id === sort.fieldId);
  if (!field) return rows;
  const collator = new Intl.Collator(intl.locale, { numeric: true, sensitivity: "base" });
  const rank = (row: T): number | string | null => {
    const value = row.values[field.id];
    if (isEmptyValue(value)) return null;
    if (isSelectField(field)) {
      const [first] = chosenOptions(field, value);
      return first ? field.options.indexOf(first) : null;
    }
    return typeof value === "string" ? value : Number(value);
  };
  const ranked = rows.map((row) => ({ row, rank: rank(row) }));
  return ranked
    .toSorted((a, b) => {
      if (a.rank === null || b.rank === null) {
        return Number(a.rank === null) - Number(b.rank === null);
      }
      const order =
        typeof a.rank === "number" && typeof b.rank === "number"
          ? a.rank - b.rank
          : collator.compare(String(a.rank), String(b.rank));
      return sort.descending ? -order : order;
    })
    .map(({ row }) => row);
}

/** The rows under each choice of a field, in the order of the choices, and then the rest. */
export function groupByField<T extends Row>(
  rows: readonly T[],
  field: CustomField,
): { option: CustomFieldOption | null; rows: T[] }[] {
  const groups = new Map<string | null, T[]>();
  for (const row of rows) {
    const id = chosenOptions(field, row.values[field.id])[0]?.id ?? null;
    const group = groups.get(id);
    if (group) group.push(row);
    else groups.set(id, [row]);
  }
  return [...field.options, null].flatMap((option) => {
    const group = groups.get(option?.id ?? null);
    return group ? [{ option, rows: group }] : [];
  });
}
