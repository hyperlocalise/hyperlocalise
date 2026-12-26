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
  isEmptyValue,
  isSelectField,
  isTypedField,
  type CustomField,
  type CustomFieldValue,
  type CustomFieldValues,
} from "@/packages/custom-fields/defining-fields/custom-field";

import { typedProblem, typedText, valueFromText, type FieldIntl } from "./field-text";
import { fillingInFieldsMessages as messages } from "./filling-in-fields.messages";

/** What people filled in so far, by field ID. Typed fields hold their text as it was typed. */
export type FieldDraft = Readonly<Record<string, CustomFieldValue>>;

export function draftFromValues(
  fields: readonly CustomField[],
  values: CustomFieldValues,
  intl: FieldIntl,
): FieldDraft {
  return Object.fromEntries(
    fields.map((field) => {
      const value = values[field.id];
      return [field.id, isTypedField(field) ? typedText(field.type, value, intl) : (value ?? null)];
    }),
  );
}

/** What stops a field from being saved, or null. */
export function draftProblem(
  field: CustomField,
  value: CustomFieldValue | undefined,
  intl: FieldIntl,
): string | null {
  const missing = isEmptyValue(value) || (typeof value === "string" && !value.trim());
  if (missing) {
    // An empty tick box is an answer: no.
    if (!field.required || field.type === "checkbox") return null;
    return intl.formatMessage(isSelectField(field) ? messages.chooseOne : messages.fillIn);
  }
  return isTypedField(field) ? typedProblem(field.type, String(value), intl) : null;
}

export const draftIsReady = (fields: readonly CustomField[], draft: FieldDraft, intl: FieldIntl) =>
  fields.every((field) => draftProblem(field, draft[field.id], intl) === null);

/** The values to save: null empties a field. */
export function valuesFromDraft(
  fields: readonly CustomField[],
  draft: FieldDraft,
  intl: FieldIntl,
): Record<string, CustomFieldValue> {
  return Object.fromEntries(
    fields.map((field) => {
      const value = draft[field.id];
      return [
        field.id,
        isEmptyValue(value)
          ? field.type === "checkbox" && field.required
            ? false
            : null
          : isTypedField(field)
            ? valueFromText(field.type, String(value), intl)
            : value!,
      ];
    }),
  );
}

/** Only what changed, so that nobody else's newer value is replaced by an old one. */
export function changedValues(
  fields: readonly CustomField[],
  before: CustomFieldValues,
  after: CustomFieldValues,
): Record<string, CustomFieldValue> {
  const same = (field: CustomField) =>
    isEmptyValue(before[field.id]) && isEmptyValue(after[field.id])
      ? true
      : JSON.stringify(before[field.id]) === JSON.stringify(after[field.id]);
  return Object.fromEntries(
    fields.filter((field) => !same(field)).map((field) => [field.id, after[field.id] ?? null]),
  );
}
