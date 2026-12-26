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
  NO_CUSTOM_FIELD_VALUES,
  type CustomFieldValues,
} from "@/packages/custom-fields/defining-fields/custom-field";

type Update = (id: string, held: CustomFieldValues) => CustomFieldValues;

function patchRecord(record: unknown, update: Update): unknown {
  if (typeof record !== "object" || record === null || !("id" in record)) return record;
  if (typeof record.id !== "string") return record;
  const held =
    "customFieldValues" in record && record.customFieldValues
      ? (record.customFieldValues as CustomFieldValues)
      : NO_CUSTOM_FIELD_VALUES;
  const next = update(record.id, held);
  return next === held ? record : { ...record, customFieldValues: next };
}

/** Changes the values in cached data: a list of jobs or projects, or one. Leaves the rest alone. */
export function patchCustomFieldValues(data: unknown, update: Update): unknown {
  if (!Array.isArray(data)) return patchRecord(data, update);
  const next = data.map((record) => patchRecord(record, update));
  return next.some((record, index) => record !== data[index]) ? next : data;
}
