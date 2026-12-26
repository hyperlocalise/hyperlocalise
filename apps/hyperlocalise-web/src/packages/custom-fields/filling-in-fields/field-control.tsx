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
import { ArrowSquareOutIcon, CalendarBlankIcon } from "@phosphor-icons/react";
import { useRef, useState } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { DatePickerButton } from "@/components/ui/date-input";
import { FieldError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Rows } from "@/components/ui/layout/rows";
import { NoValue } from "@/components/ui/no-value";
import { PropertyPill } from "@/components/ui/property-menu";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import {
  isEmptyValue,
  isSelectField,
  type CustomField,
  type CustomFieldValue,
} from "@/packages/custom-fields/defining-fields/custom-field";

import { FieldChoices } from "./field-choices";
import { fieldText, typedProblem, typedText, valueFromText } from "./field-text";
import { CutValue, FieldValue, FieldValueIcon } from "./field-value";
import { fillingInFieldsMessages as messages } from "./filling-in-fields.messages";

type FieldControlProps = {
  field: CustomField;
  value: CustomFieldValue | undefined;
  /** False shows the value to read. */
  editable?: boolean;
  onChange: (value: CustomFieldValue) => void;
  /** Adds a choice to the field for everybody, and picks it. Leave out for people who may not. */
  onAddOption?: (name: string) => void;
};

/** One field that changes where it stands: a list, a calendar, a tick, or a line to type in. */
export function FieldControl({
  field,
  value,
  editable = true,
  onChange,
  onAddOption,
}: FieldControlProps) {
  const intl = useIntl();
  if (!editable) return <FieldValue field={field} value={value} oneLine />;

  const text = fieldText(field, value, intl);
  const empty = !text;
  if (isSelectField(field)) {
    return (
      <FieldChoices
        field={field}
        value={value}
        empty={<NoValue />}
        onChange={onChange}
        onAddOption={onAddOption}
      />
    );
  }
  if (field.type === "date") {
    return (
      <DatePickerButton
        label={field.name}
        value={typeof value === "string" ? value : ""}
        onValueChange={(day) => onChange(day || null)}
        trigger={<PropertyPill icon={empty ? undefined : <CalendarBlankIcon />} empty={empty} />}
      >
        {empty ? <NoValue /> : text}
      </DatePickerButton>
    );
  }
  if (field.type === "checkbox") {
    return (
      <PropertyPill
        icon={<FieldValueIcon field={field} value={value} />}
        empty={value !== true}
        role="checkbox"
        aria-checked={value === true}
        aria-label={field.name}
        onClick={() => onChange(value !== true)}
      >
        {empty ? <NoValue /> : text}
      </PropertyPill>
    );
  }
  return <TypedControl field={field} value={value} text={text} onChange={onChange} />;
}

function TypedControl({
  field,
  value,
  text,
  onChange,
}: Pick<FieldControlProps, "field" | "value" | "onChange"> & { text: string }) {
  const intl = useIntl();
  /** Null while the value is only shown. */
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const button = useRef<HTMLButtonElement>(null);

  const close = (refocus: boolean) => {
    setDraft(null);
    setError(null);
    if (refocus) requestAnimationFrame(() => button.current?.focus());
  };
  const save = (refocus: boolean) => {
    if (draft === null) return;
    const problem = typedProblem(field.type, draft, intl);
    if (problem) {
      setError(problem);
      return;
    }
    const next = valueFromText(field.type, draft, intl);
    if (next !== (isEmptyValue(value) ? null : value)) onChange(next);
    close(refocus);
  };

  if (draft !== null) {
    return (
      <Rows spacing="0.5u">
        <Input
          autoFocus
          size="compact"
          aria-label={field.name}
          aria-invalid={error ? true : undefined}
          value={draft}
          inputMode={field.type === "number" ? "decimal" : field.type === "url" ? "url" : undefined}
          onFocus={(event) => event.currentTarget.select()}
          onChange={(event) => {
            setDraft(event.target.value);
            setError(null);
          }}
          onBlur={() => save(false)}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) return;
            if (event.key === "Enter") {
              event.preventDefault();
              save(true);
            }
            if (event.key === "Escape") {
              event.stopPropagation();
              close(true);
            }
          }}
        />
        {error ? <FieldError>{error}</FieldError> : null}
      </Rows>
    );
  }
  return (
    <>
      <PropertyPill
        ref={button}
        empty={!text}
        onClick={() => setDraft(typedText(field.type, value, intl))}
      >
        <VisuallyHidden>
          <FormattedMessage {...messages.editNamed} values={{ name: field.name }} />
        </VisuallyHidden>
        {text ? <CutValue>{text}</CutValue> : <NoValue />}
      </PropertyPill>
      {field.type === "url" && text ? (
        <Button
          size="icon-xs"
          variant="quiet"
          aria-label={intl.formatMessage(messages.openNamed, { name: field.name })}
          render={<a href={String(value)} target="_blank" rel="noopener noreferrer" />}
        >
          <ArrowSquareOutIcon />
        </Button>
      ) : null}
    </>
  );
}
