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
import { PlusIcon } from "@phosphor-icons/react";
import type { ReactNode } from "react";
import { useIntl } from "react-intl";

import { PropertyMenu } from "@/components/ui/property-menu";
import type {
  CustomField,
  CustomFieldValue,
} from "@/packages/custom-fields/defining-fields/custom-field";
import { FieldOptionDot } from "@/packages/custom-fields/defining-fields/field-type";

import { fieldText } from "./field-text";
import { CutValue, FieldValueIcon } from "./field-value";
import { fillingInFieldsMessages as messages } from "./filling-in-fields.messages";

/** The choices of a field in a list to search, because a list of clients or offices gets long. */
export function FieldChoices({
  field,
  value,
  empty,
  showCaret = false,
  disabled = false,
  onChange,
  onAddOption,
}: {
  field: CustomField;
  value: CustomFieldValue | undefined;
  /** Stands for the value while nothing is chosen. */
  empty: ReactNode;
  /** Says that it opens a list, for a form. */
  showCaret?: boolean;
  disabled?: boolean;
  onChange: (value: CustomFieldValue) => void;
  /** Adds a choice to the field for everybody, and picks it. Leave out for people who may not. */
  onAddOption?: (name: string) => void;
}) {
  const intl = useIntl();
  const text = fieldText(field, value, intl);
  const multiple = field.type === "multi_select";
  const chosen: readonly string[] = Array.isArray(value)
    ? value
    : typeof value === "string"
      ? [value]
      : [];
  const pick = (id: string) => {
    if (!multiple) onChange(id);
    else onChange(chosen.includes(id) ? chosen.filter((other) => other !== id) : [...chosen, id]);
  };
  return (
    <PropertyMenu
      name={field.name}
      value={text ? <CutValue>{text}</CutValue> : empty}
      width="md"
      icon={text && !multiple ? <FieldValueIcon field={field} value={value} /> : undefined}
      empty={!text}
      multiple={multiple}
      showCaret={showCaret}
      disabled={disabled}
      searchPlaceholder={intl.formatMessage(onAddOption ? messages.searchOrAdd : messages.search)}
      emptyMessage={intl.formatMessage(messages.noChoices)}
      onClear={text ? () => onChange(null) : undefined}
      optionFromSearch={
        onAddOption
          ? (query) =>
              field.options.some(
                (option) => option.value.toLocaleLowerCase() === query.toLocaleLowerCase(),
              )
                ? null
                : {
                    value: "add",
                    label: intl.formatMessage(messages.addChoice, { choice: query }),
                    icon: <PlusIcon />,
                    onSelect: () => onAddOption(query),
                  }
          : undefined
      }
      groups={[
        {
          id: "choices",
          options: field.options.map((option) => ({
            value: option.id,
            label: option.value,
            icon: <FieldOptionDot field={field} optionId={option.id} />,
            checked: chosen.includes(option.id),
            onSelect: () => pick(option.id),
          })),
        },
      ]}
    />
  );
}
