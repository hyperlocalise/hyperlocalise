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
import { useId, useState } from "react";

import { DEFAULT_TABLE_COLUMN_LAYOUT } from "@/components/ui/table-column-layout";
import { useTableLayout } from "@/components/ui/use-table-layout";
import type { CustomField } from "@/packages/custom-fields/defining-fields/custom-field";
import { jobFieldsFixture } from "@/packages/custom-fields/defining-fields/custom-fields.fixture";

import {
  DEFAULT_FIELD_TABLE_VIEW,
  type FieldTableData,
  type FieldTableRow,
  type FieldTableView,
} from "./field-table-view";

/** For a story that doesn't change its columns, or that passes the data of `useFieldTableFixture`. */
export const fieldTableDataFixture: FieldTableData = {
  fields: jobFieldsFixture,
  view: DEFAULT_FIELD_TABLE_VIEW,
  table: {
    layout: DEFAULT_TABLE_COLUMN_LAYOUT,
    onLayoutChange: () => {},
    rowSize: "compact",
    onRowSizeChange: () => {},
    sort: null,
    onSortChange: () => {},
    isChanged: false,
    onReset: () => {},
  },
  onViewChange: () => {},
  onChange: () => {},
};

/** Rows and columns that change as they do in the app, without a server. */
export function useFieldTableFixture<T extends FieldTableRow>(
  startRows: readonly T[],
  {
    fields: startFields = jobFieldsFixture,
    canManage = true,
    view: startView,
  }: {
    fields?: readonly CustomField[];
    canManage?: boolean;
    view?: Partial<FieldTableView>;
  } = {},
) {
  const [rows, setRows] = useState(startRows);
  const [fields, setFields] = useState(startFields);
  const [view, setView] = useState<FieldTableView>({ ...DEFAULT_FIELD_TABLE_VIEW, ...startView });
  const table = useTableLayout(`fixture-${useId()}`);
  const [addedFieldId, setAddedFieldId] = useState<string>();
  const setMany = (ids: readonly string[], field: CustomField, value: unknown) =>
    setRows((current) =>
      current.map((row) =>
        ids.includes(row.id)
          ? { ...row, values: { ...row.values, [field.id]: value as never } }
          : row,
      ),
    );
  const data: FieldTableData = {
    fields,
    view,
    table,
    addedFieldId,
    onViewChange: (change) => setView((current) => ({ ...current, ...change })),
    onChange: (row, field, value) => setMany([row.id], field, value),
    ...(canManage
      ? {
          onAddOption: (row, field, name) => {
            const option = { id: `new-${field.options.length}`, value: name };
            setFields((current) =>
              current.map((item) =>
                item.id === field.id ? { ...item, options: [...item.options, option] } : item,
              ),
            );
            const held = row.values[field.id];
            setMany(
              [row.id],
              field,
              field.type === "multi_select"
                ? [...(Array.isArray(held) ? held : []), option.id]
                : option.id,
            );
          },
          columnActions: {
            onAdd: () => {
              const id = `field-${fields.length}`;
              setFields((current) => [...current, { ...startFields[1]!, id, name: "New field" }]);
              setAddedFieldId(id);
            },
            onEdit: () => {},
            onDelete: (field) =>
              setFields((current) => current.filter((item) => item.id !== field.id)),
          },
        }
      : {}),
  };
  return { rows, data, setMany };
}
