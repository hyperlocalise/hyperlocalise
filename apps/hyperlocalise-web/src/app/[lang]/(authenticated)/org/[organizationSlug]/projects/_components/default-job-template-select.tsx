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
"use client";

import type { ReactNode } from "react";
import { useId } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Row } from "@/components/ui/layout/row";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { JobTemplateOption } from "@/lib/projects/job-templates/use-job-template-options";

import { defaultJobTemplateSelectMessages as messages } from "./default-job-template-select.messages";

const NONE_VALUE = "__none__";

/**
 * Picks the job template the create-job dialog preselects, or none. A saved template that is no
 * longer listed (archived or deleted) stays selectable so saving other fields keeps it.
 */
export function DefaultJobTemplateSelect({
  value,
  options,
  disabled,
  description,
  error,
  done,
  onChange,
}: {
  value: string | null;
  options: readonly JobTemplateOption[];
  disabled?: boolean;
  description?: ReactNode;
  error?: string;
  /** "Saved" beside the label, where a choice saves by itself. */
  done?: ReactNode;
  onChange: (value: string | null) => void;
}) {
  const intl = useIntl();
  const fieldId = useId();
  const items = [
    { value: NONE_VALUE, label: intl.formatMessage(messages.none) },
    ...options.map((option) => ({ value: option.id, label: option.name })),
  ];
  if (value && !options.some((option) => option.id === value)) {
    items.push({ value, label: intl.formatMessage(messages.unavailable) });
  }

  return (
    <Field density="compact">
      <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false} width="auto">
        <FieldLabel htmlFor={fieldId}>
          <FormattedMessage {...messages.label} />
        </FieldLabel>
        {done}
      </Row>
      <Select
        value={value ?? NONE_VALUE}
        items={items}
        disabled={disabled}
        onValueChange={(next) => {
          if (next) {
            onChange(next === NONE_VALUE ? null : next);
          }
        }}
      >
        <SelectTrigger id={fieldId}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {items.map((item) => (
            <SelectItem key={item.value} value={item.value} label={item.label}>
              {item.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {description ? <FieldDescription>{description}</FieldDescription> : null}
      <FieldError errors={error ? [{ message: error }] : undefined} />
    </Field>
  );
}
