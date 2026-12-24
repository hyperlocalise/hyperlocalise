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
import { useId, useMemo, useState, type ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import {
  Combobox,
  ComboboxChip,
  ComboboxChips,
  ComboboxChipsInput,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxItem,
  ComboboxList,
  ComboboxValue,
} from "@/components/ui/combobox";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Language } from "@/components/ui/language";
import {
  formatLocaleDisplayName,
  formatLocaleOptionLabel,
} from "@/lib/i18n/locale-display-names.messages";
import { canonicalizeLocale, COMMON_LOCALES, isValidLocaleInput } from "@/lib/i18n/locales";

import { memoryTargetLocalesFieldMessages as messages } from "./memory-target-locales-field.messages";

/** The target languages of a memory. A code that is not in the list can be typed. */
export function MemoryTargetLocalesField({
  value,
  onChange,
  sourceLocale,
  disabled,
  error,
  description,
}: {
  value: string[];
  onChange: (locales: string[]) => void;
  /** Not offered: a language is not translated into itself. */
  sourceLocale: string;
  disabled?: boolean;
  error?: string;
  description?: ReactNode;
}) {
  const intl = useIntl();
  const inputId = useId();
  const [query, setQuery] = useState("");

  const options = useMemo(() => {
    const locales = new Set<string>([...COMMON_LOCALES, ...value]);
    const typed = isValidLocaleInput(query) ? canonicalizeLocale(query) : null;
    if (typed) locales.add(typed);
    locales.delete(sourceLocale);
    return [...locales].toSorted((left, right) =>
      formatLocaleDisplayName(intl, left).localeCompare(formatLocaleDisplayName(intl, right)),
    );
  }, [intl, query, sourceLocale, value]);

  return (
    <Field density="compact">
      <FieldLabel htmlFor={inputId}>
        <FormattedMessage {...messages.label} />
      </FieldLabel>
      <Combobox
        multiple
        items={options}
        value={value}
        query={query}
        disabled={disabled}
        itemToValue={(locale) => locale}
        itemToLabel={(locale) => formatLocaleOptionLabel(intl, locale)}
        onQueryChange={setQuery}
        onValueChange={(locales) => {
          onChange(locales);
          setQuery("");
        }}
      >
        <ComboboxChips maxHeight="small">
          <ComboboxValue>
            {value.map((locale) => (
              <ComboboxChip
                key={locale}
                value={locale}
                removeLabel={intl.formatMessage(messages.remove, {
                  locale: formatLocaleOptionLabel(intl, locale),
                })}
              >
                <Language locale={locale} show="name" />
              </ComboboxChip>
            ))}
          </ComboboxValue>
          <ComboboxChipsInput
            id={inputId}
            aria-invalid={Boolean(error)}
            placeholder={intl.formatMessage(messages.placeholder)}
          />
        </ComboboxChips>
        <ComboboxContent>
          <ComboboxEmpty>
            <FormattedMessage {...messages.noMatches} />
          </ComboboxEmpty>
          <ComboboxList<string>>
            {(locale) => (
              <ComboboxItem key={locale} value={locale}>
                <Language locale={locale} />
              </ComboboxItem>
            )}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
      {description ? <FieldDescription>{description}</FieldDescription> : null}
      <FieldError errors={error ? [{ message: error }] : undefined} />
    </Field>
  );
}
