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
import { CalendarBlankIcon } from "@phosphor-icons/react";
import { useEffect, useRef } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Box } from "@/components/ui/layout/box";

import { DatePickerButton } from "@/components/ui/date-input";
import { OptionCheckbox, OptionInput, OptionRow } from "@/components/ui/option-row";
import { PropertyPill } from "@/components/ui/property-menu";
import { Text } from "@/components/ui/typography";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import {
  isEmptyValue,
  type CustomField,
  type CustomFieldValue,
} from "@/packages/custom-fields/defining-fields/custom-field";

import { FieldChoices } from "./field-choices";
import { draftProblem, type FieldDraft } from "./field-draft";
import { fieldText } from "./field-text";
import { fillingInFieldsMessages as messages } from "./filling-in-fields.messages";

/** Fields as rows of a form that saves them together. */
export function FieldRows({
  fields,
  draft,
  tried,
  disabled = false,
  onChange,
}: {
  fields: readonly CustomField[];
  draft: FieldDraft;
  /**
   * How many times people tried to save. From the first time it shows what is wrong, and each time
   * it moves to the first field that needs them, which can be far down a long form.
   */
  tried: number;
  disabled?: boolean;
  onChange: (draft: FieldDraft) => void;
}) {
  const intl = useIntl();
  const rows = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (tried === 0) return;
    rows.current
      ?.querySelector("[data-slot=field-error]")
      ?.closest("[role=group]")
      ?.querySelector<HTMLElement>("input, button")
      ?.focus();
  }, [tried]);

  const items = fields.map((field) => {
    const problem = tried > 0 ? draftProblem(field, draft[field.id], intl) : null;
    return (
      <OptionRow
        key={field.id}
        label={
          <Text tagName="span" size="inherit" breakBehavior="anywhere" dir="auto" lang="">
            {field.name}
            {field.required ? (
              <>
                <Text tagName="span" size="inherit" tone="critical" aria-hidden>
                  {" *"}
                </Text>
                <VisuallyHidden>
                  {" "}
                  <FormattedMessage {...messages.required} />
                </VisuallyHidden>
              </>
            ) : null}
          </Text>
        }
        error={problem}
        help={
          field.description ? (
            <Text tagName="span" size="inherit" breakBehavior="anywhere" dir="auto" lang="">
              {field.description}
            </Text>
          ) : undefined
        }
      >
        <DraftControl
          field={field}
          value={draft[field.id]}
          invalid={problem !== null}
          disabled={disabled}
          onChange={(value) => onChange({ ...draft, [field.id]: value })}
        />
      </OptionRow>
    );
  });
  return (
    <Box ref={rows} display="contents">
      {items}
    </Box>
  );
}

function DraftControl({
  field,
  value,
  invalid,
  disabled,
  onChange,
}: {
  field: CustomField;
  value: CustomFieldValue | undefined;
  invalid: boolean;
  disabled: boolean;
  onChange: (value: CustomFieldValue) => void;
}) {
  const intl = useIntl();
  switch (field.type) {
    case "single_select":
    case "multi_select":
      return (
        <FieldChoices
          field={field}
          value={value}
          empty={intl.formatMessage(messages.choose)}
          showCaret
          disabled={disabled}
          onChange={onChange}
        />
      );
    case "checkbox":
      return (
        <OptionCheckbox
          label={field.name}
          checked={value === true}
          disabled={disabled}
          onCheckedChange={onChange}
        >
          <FormattedMessage {...messages.yes} />
        </OptionCheckbox>
      );
    case "date":
      return (
        <DatePickerButton
          label={field.name}
          value={typeof value === "string" ? value : ""}
          disabled={disabled}
          onValueChange={(day) => onChange(day || null)}
          trigger={
            <PropertyPill showCaret icon={<CalendarBlankIcon />} empty={isEmptyValue(value)} />
          }
        >
          {fieldText(field, value, intl) || intl.formatMessage(messages.chooseDate)}
        </DatePickerButton>
      );
    default:
      return (
        <OptionInput
          label={field.name}
          width={field.type === "number" ? "small" : "full"}
          inputMode={field.type === "number" ? "decimal" : field.type === "url" ? "url" : undefined}
          placeholder={field.type === "url" ? "https://" : undefined}
          value={isEmptyValue(value) ? "" : String(value)}
          invalid={invalid}
          disabled={disabled}
          onValueChange={onChange}
        />
      );
  }
}
