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
/** What a field can hold. */
export const CUSTOM_FIELD_TYPES = [
  "text",
  "single_select",
  "multi_select",
  "number",
  "date",
  "url",
  "checkbox",
] as const;
export type CustomFieldType = (typeof CUSTOM_FIELD_TYPES)[number];

/** What people fill the field in on. */
export type CustomFieldTarget = "job" | "project";

export type CustomFieldOption = { id: string; value: string };

/** One of the workspace's own fields. */
export type CustomField = {
  id: string;
  key: string;
  name: string;
  /** Help for people who fill it in. */
  description: string;
  type: CustomFieldType;
  usedOn: readonly CustomFieldTarget[];
  /** Our forms ask for a value. A job or project made elsewhere can still lack one. */
  required: boolean;
  options: readonly CustomFieldOption[];
};

/** A value as it is stored: a choice is the ID of its option, and a date is a day. */
export type CustomFieldValue = string | number | boolean | readonly string[] | null;

/** The values of one job or project, by field ID. A field without a value is left out. */
export type CustomFieldValues = Readonly<Record<string, CustomFieldValue>>;

export const NO_CUSTOM_FIELD_VALUES: CustomFieldValues = {};

export const isSelectField = (field: Pick<CustomField, "type">) =>
  field.type === "single_select" || field.type === "multi_select";

export const isTypedField = (field: Pick<CustomField, "type">) =>
  field.type === "text" || field.type === "number" || field.type === "url";

export const fieldsUsedOn = (fields: readonly CustomField[], target: CustomFieldTarget) =>
  fields.filter((field) => field.usedOn.includes(target));

export const isEmptyValue = (value: CustomFieldValue | undefined): value is null | undefined | "" =>
  value === null ||
  value === undefined ||
  value === "" ||
  (Array.isArray(value) && value.length === 0);

/** The options of a field that a value holds, in the order of the field. */
export function chosenOptions(field: CustomField, value: CustomFieldValue | undefined) {
  const ids: readonly unknown[] = Array.isArray(value) ? value : [value];
  return field.options.filter((option) => ids.includes(option.id));
}

/** What a new or changed field is saved as. An option without an ID is new. */
export type CustomFieldDraft = {
  name: string;
  type: CustomFieldType;
  description: string;
  usedOn: CustomFieldTarget[];
  required: boolean;
  options: { id?: string; value: string }[];
};

/** How many jobs and projects have a value for a field. */
export type CustomFieldUsage = { jobCount: number; projectCount: number };

/** The limits of the server. */
export const MAX_FIELD_OPTIONS = 500;
export const MAX_FIELD_NAME = 200;
export const MAX_FIELD_DESCRIPTION = 2000;
export const MAX_OPTION_LENGTH = 200;
