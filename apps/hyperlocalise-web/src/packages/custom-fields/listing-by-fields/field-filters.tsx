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
import { CheckSquareIcon, MinusIcon, SquareIcon } from "@phosphor-icons/react";
import type { IntlShape } from "react-intl";

import type { ViewToolbarFilterCategory } from "@/components/ui/view-toolbar";
import {
  isSelectField,
  type CustomField,
} from "@/packages/custom-fields/defining-fields/custom-field";
import { FieldOptionDot, fieldTypes } from "@/packages/custom-fields/defining-fields/field-type";
import { fillingInFieldsMessages } from "@/packages/custom-fields/filling-in-fields/filling-in-fields.messages";

import { NO_VALUE_FILTER, type FieldFilter } from "./field-list";
import { listingByFieldsMessages as messages } from "./listing-by-fields.messages";

const PREFIX = "field:";

/** A field in a filter menu that also has other filters. */
export type FieldFilterId = `field:${string}`;

const filterId = (fieldId: string): FieldFilterId => `${PREFIX}${fieldId}`;

/** The field a filter is about, or null for a filter that is not about a field. */
export const filteredFieldId = (id: string) =>
  id.startsWith(PREFIX) ? id.slice(PREFIX.length) : null;

/** The fields people can filter by: those with choices, and yes or no. */
export function fieldFilterCategories(
  fields: readonly CustomField[],
  intl: IntlShape,
): ViewToolbarFilterCategory<FieldFilterId>[] {
  return fields
    .filter((field) => isSelectField(field) || field.type === "checkbox")
    .map((field) => {
      const FieldIcon = fieldTypes[field.type].icon;
      const none = {
        value: NO_VALUE_FILTER,
        label: intl.formatMessage(messages.noValue),
        icon: <MinusIcon aria-hidden className="size-4 text-muted-foreground" />,
      };
      return {
        id: filterId(field.id),
        label: field.name,
        icon: <FieldIcon aria-hidden className="size-4" />,
        options: isSelectField(field)
          ? [
              ...field.options.map((option) => ({
                value: option.id,
                label: option.value,
                icon: <FieldOptionDot field={field} optionId={option.id} />,
              })),
              none,
            ]
          : [
              {
                value: "true",
                label: intl.formatMessage(fillingInFieldsMessages.yes),
                icon: <CheckSquareIcon aria-hidden className="size-4" />,
              },
              {
                value: "false",
                label: intl.formatMessage(fillingInFieldsMessages.no),
                icon: <SquareIcon aria-hidden className="size-4" />,
              },
              none,
            ],
      };
    });
}

/** The chosen values of each field, as a `ViewToolbarFilterMenu` takes them. */
export const selectedFieldFilters = (
  fields: readonly CustomField[],
  filters: readonly FieldFilter[],
): Record<FieldFilterId, string[]> =>
  Object.fromEntries(
    fields.map((field) => [
      filterId(field.id),
      filters.filter((filter) => filter.fieldId === field.id).map((filter) => filter.value),
    ]),
  );
