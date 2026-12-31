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
import { useMemo, useState } from "react";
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
import { Field, FieldLabel } from "@/components/ui/field";
import { Language } from "@/components/ui/language";
import {
  formatLocaleDisplayName,
  formatLocaleOptionLabel,
} from "@/lib/i18n/locale-display-names.messages";

import { memorySettingsMessages as messages } from "../memory-settings.messages";

/** Picks the languages a fallback rule helps. */
export function FallbackLocalesField({
  value,
  locales,
  invalid,
  onValueChange,
  onDone,
}: {
  value: string[];
  locales: string[];
  invalid: boolean;
  onValueChange: (locales: string[]) => void;
  /** The list closed, or a language was taken out without it. */
  onDone: () => void;
}) {
  const intl = useIntl();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const options = useMemo(() => [...new Set([...locales, ...value])], [locales, value]);
  return (
    <Field density="compact">
      <FieldLabel>
        <FormattedMessage {...messages.fallbackLocales} />
      </FieldLabel>
      <Combobox
        items={options}
        multiple
        value={value}
        onValueChange={(next) => {
          onValueChange(next);
          setQuery("");
          if (!open) onDone();
        }}
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) onDone();
        }}
        query={query}
        onQueryChange={setQuery}
        itemToValue={(locale) => locale}
        itemToLabel={(locale) => formatLocaleOptionLabel(intl, locale)}
      >
        <ComboboxChips aria-invalid={invalid}>
          <ComboboxValue>
            {value.map((locale) => (
              <ComboboxChip
                key={locale}
                value={locale}
                removeLabel={intl.formatMessage(messages.fallbackRemoveLocale, {
                  language: formatLocaleDisplayName(intl, locale),
                })}
              >
                <Language locale={locale} show="name" />
              </ComboboxChip>
            ))}
          </ComboboxValue>
          <ComboboxChipsInput
            aria-invalid={invalid}
            placeholder={
              value.length === 0 ? intl.formatMessage(messages.fallbackSearch) : undefined
            }
          />
        </ComboboxChips>
        <ComboboxContent>
          <ComboboxEmpty>
            <FormattedMessage {...messages.fallbackNoLocale} />
          </ComboboxEmpty>
          <ComboboxList>
            {(locale: string) => (
              <ComboboxItem key={locale} value={locale}>
                <Language locale={locale} />
              </ComboboxItem>
            )}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
    </Field>
  );
}
