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

import type { TableControlledColumn } from "@/components/ui/table-column-head";
import type {
  ArrangedColumn,
  TableColumnKind,
  TABLE_COLUMN_REM,
} from "@/components/ui/table-column-layout";
import { Text } from "@/components/ui/typography";
import type {
  CustomField,
  CustomFieldType,
} from "@/packages/custom-fields/defining-fields/custom-field";
import { fieldTypes } from "@/packages/custom-fields/defining-fields/field-type";

import type { FieldTableRow } from "./field-table-view";

/** A column that is not one of the workspace's own fields. */
export type FieldTableColumn<T extends FieldTableRow> = {
  id: string;
  label: string;
  /** What it holds, which decides how it sorts. */
  kind?: TableColumnKind;
  /** Shows figures at the end of the column. */
  numeric?: boolean;
  width: Exclude<keyof typeof TABLE_COLUMN_REM, "fill">;
  /** The page can sort by it: `view.sort` then has its ID. */
  sortable?: boolean;
  render: (row: T) => ReactNode;
} & Pick<ArrangedColumn, "minRem" | "maxRem" | "optional">;

/** Every column but the name, for the table and for the menu above it. */
export type FieldTableShownColumn<T extends FieldTableRow> = TableControlledColumn & {
  width: keyof typeof TABLE_COLUMN_REM;
  sortable: boolean;
  field?: CustomField;
  render?: (row: T) => ReactNode;
};

const FIELD_KINDS: Record<CustomFieldType, TableColumnKind> = {
  text: "text",
  url: "text",
  number: "number",
  date: "date",
  single_select: "choice",
  multi_select: "choice",
  checkbox: "yes-no",
};

export function fieldTableColumns<T extends FieldTableRow>(
  columns: readonly FieldTableColumn<T>[],
  fields: readonly CustomField[],
): FieldTableShownColumn<T>[] {
  return [
    ...columns.map(({ sortable = false, ...column }) => ({ ...column, sortable })),
    ...fields.map((field): FieldTableShownColumn<T> => {
      const FieldIcon = fieldTypes[field.type].icon;
      return {
        id: field.id,
        label: (
          <Text tagName="span" size="inherit" dir="auto" lang="">
            {field.name}
          </Text>
        ),
        name: field.name,
        icon: <FieldIcon />,
        kind: FIELD_KINDS[field.type],
        numeric: field.type === "number",
        width: "medium",
        sortable: true,
        field,
      };
    }),
  ];
}
