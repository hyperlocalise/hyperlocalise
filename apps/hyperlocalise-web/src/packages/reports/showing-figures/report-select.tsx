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
import { type ReactNode, useId } from "react";

import { Field, FieldLabel, type FieldWidth } from "@/components/ui/field";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Text } from "@/components/ui/typography";

/** A labelled choice of one value, as the reports' tables and forms use it. */
export function ReportSelect({
  label,
  value,
  options,
  onChange,
  disabled,
  width = "sm",
  hideLabel,
  placeholder,
}: {
  label: string;
  value: string;
  /** `content` is what people see, when it is more than the label, such as a language. */
  options: { value: string; label: string; content?: ReactNode }[];
  onChange: (value: string) => void;
  disabled?: boolean;
  width?: FieldWidth;
  /** In a table row, where the column heading already says what the field is. */
  hideLabel?: boolean;
  /** Shown while nothing is chosen. */
  placeholder?: string;
}) {
  const id = useId();
  const chosen = options.find((option) => option.value === value);
  return (
    <Field width={width}>
      <FieldLabel htmlFor={id} visuallyHidden={hideLabel}>
        {label}
      </FieldLabel>
      <Select
        value={value}
        disabled={disabled}
        onValueChange={(next) => {
          if (next) onChange(next);
        }}
      >
        <SelectTrigger id={id} aria-label={label} width="full">
          <SelectValue>
            {chosen?.content ??
              chosen?.label ??
              (value || (
                <Text tagName="span" tone="subtle" size="inherit">
                  {placeholder}
                </Text>
              ))}
          </SelectValue>
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            {options.map((option) => (
              <SelectItem key={option.value} value={option.value} label={option.label}>
                {option.content ?? option.label}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
    </Field>
  );
}
