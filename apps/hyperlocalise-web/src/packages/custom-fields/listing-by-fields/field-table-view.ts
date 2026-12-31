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
import type { TableLayoutState } from "@/components/ui/use-table-layout";
import type {
  CustomField,
  CustomFieldValue,
  CustomFieldValues,
} from "@/packages/custom-fields/defining-fields/custom-field";

/** Which way a list is sorted, by a field or by another column of its table. */
export type FieldSort = { fieldId: string; descending: boolean };

/** How one person looks at a list with field columns. */
export type FieldTableView = {
  sort: FieldSort | null;
  /** The field with one choice that the rows are grouped by. */
  groupFieldId: string | null;
};

export const DEFAULT_FIELD_TABLE_VIEW: FieldTableView = {
  sort: null,
  groupFieldId: null,
};

/** One job or project. The page adds what its own columns need. */
export type FieldTableRow = {
  id: string;
  name: string;
  values: CustomFieldValues;
  /** False shows its values to read. */
  editable: boolean;
};

/** What people who set up fields can do from a column. */
export type FieldColumnActions = {
  onAdd: () => void;
  onEdit: (field: CustomField) => void;
  onDelete: (field: CustomField) => void;
};

/** The fields of a list, and what the app does with them. */
export type FieldTableData = {
  /** Every field used on the rows, in their order. `table` says which are hidden. */
  fields: readonly CustomField[];
  view: FieldTableView;
  /** The width and place of each column, and the row size. The sort is in `view`. */
  table: TableLayoutState;
  /** The field that this person just added. The table moves to its column. */
  addedFieldId?: string;
  onViewChange: (change: Partial<FieldTableView>) => void;
  onChange: (row: FieldTableRow, field: CustomField, value: CustomFieldValue) => void;
  /** Adds a choice to a field and gives it to the row. Leave out for people who may not. */
  onAddOption?: (row: FieldTableRow, field: CustomField, name: string) => void;
  columnActions?: FieldColumnActions;
};

const FIELD_ID = /^[0-9a-f-]{36}$/i;

/** A sort in an address: the field, with a minus in front for the other way round. */
export const writeFieldSort = ({ fieldId, descending }: FieldSort) =>
  `${descending ? "-" : ""}${fieldId}`;

/** Reads a sort by a field, or by a column that the list itself has. */
export function readFieldSort(
  text: string | null | undefined,
  isColumn: (id: string) => boolean = () => false,
): FieldSort | null {
  const descending = text?.startsWith("-") ?? false;
  const fieldId = text?.slice(descending ? 1 : 0) ?? "";
  return FIELD_ID.test(fieldId) || isColumn(fieldId) ? { fieldId, descending } : null;
}

export const isFieldId = (text: string | null | undefined): text is string =>
  FIELD_ID.test(text ?? "");

/** The hidden columns as older versions of the app kept them in the browser. */
export function readHiddenFieldIds(text: string | null): string[] {
  try {
    const ids: unknown = JSON.parse(text ?? "[]");
    return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
}
