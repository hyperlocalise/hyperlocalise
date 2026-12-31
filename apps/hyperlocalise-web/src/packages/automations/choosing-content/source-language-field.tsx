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
import type { ReactNode } from "react";
import { useIntl } from "react-intl";

import { LanguageFlag } from "@/components/ui/language";
import { OptionRow, OptionSelect } from "@/components/ui/option-row";
import { formatLocaleOptionLabel } from "@/lib/i18n/locale-display-names.messages";

import { choosingContentMessages as messages } from "./choosing-content.messages";
import { OptionNote } from "./option-note";

/** Each language once, in the given order, without the empty ones. */
export function uniqueLocales(values: Array<string | null | undefined>): string[] {
  const locales = values.map((value) => value?.trim()).filter((locale) => locale !== undefined);
  return [...new Set(locales)].filter((locale) => locale !== "");
}

/** Chooses the language the content in the service is written in. */
export function SourceLanguageField({
  value,
  locales,
  nameOf,
  hint,
  error,
  unavailable,
  disabled,
  onChange,
}: {
  /** Empty while none is chosen. */
  value: string;
  locales: readonly string[];
  /** The service's own name for a language, where it has one. */
  nameOf?: (locale: string) => string;
  hint?: ReactNode;
  error?: string;
  /** Says why there is nothing to choose yet, in place of the value. */
  unavailable?: ReactNode;
  disabled?: boolean;
  onChange: (locale: string) => void;
}) {
  const intl = useIntl();
  const label = intl.formatMessage(messages.sourceLocale);
  return (
    <OptionRow label={label} help={hint} error={unavailable ? null : error}>
      {unavailable ? (
        <OptionNote>{unavailable}</OptionNote>
      ) : (
        <OptionSelect
          label={label}
          value={value}
          placeholder={intl.formatMessage(messages.chooseSourceLocale)}
          options={locales.map((locale) => ({
            value: locale,
            label: nameOf?.(locale) ?? formatLocaleOptionLabel(intl, locale),
            icon: <LanguageFlag locale={locale} />,
          }))}
          disabled={disabled || locales.length === 0}
          onValueChange={onChange}
        />
      )}
    </OptionRow>
  );
}
