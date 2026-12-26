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
import { useMemo } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { LanguageFlag } from "@/components/ui/language";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { Text } from "@/components/ui/typography";
import {
  formatLocaleDisplayName,
  formatLocaleOptionLabel,
} from "@/lib/i18n/locale-display-names.messages";

import { languagePickerMessages } from "./language-picker.messages";

function LocaleIcon({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="2"
      className={className}
    >
      <circle cx="12" cy="12" r="10" />
      <path d="M2 12h20" />
      <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
    </svg>
  );
}

/** Picks the language to translate into. */
export function ContentEditorLocaleSelect({
  targetLocales,
  selectedTargetLocale,
  onTargetLocaleChange,
}: {
  targetLocales: string[];
  selectedTargetLocale: string;
  onTargetLocaleChange: (targetLocale: string) => void;
}) {
  const intl = useIntl();
  const options = useMemo<ContentEditorLocaleOption[]>(
    () =>
      targetLocales.map((locale) => ({
        locale,
        label: formatLocaleDisplayName(intl, locale),
        searchValue: formatLocaleOptionLabel(intl, locale),
      })),
    [intl, targetLocales],
  );
  const selectedOption = options.find((option) => option.locale === selectedTargetLocale) ?? null;

  return (
    <Select
      value={selectedOption?.locale ?? null}
      onValueChange={(next) => {
        if (next) {
          onTargetLocaleChange(next);
        }
      }}
      items={options.map((option) => ({
        value: option.locale,
        label: option.label,
        keywords: [option.searchValue],
      }))}
      disabled={targetLocales.length <= 1}
    >
      <SelectTrigger
        size="sm"
        leading={
          selectedTargetLocale ? (
            <LanguageFlag locale={selectedTargetLocale} />
          ) : (
            <LocaleIcon className="size-4 shrink-0 text-muted-foreground" />
          )
        }
        width="2xs"
        font="mono"
        textSize="xsmall"
        aria-label={intl.formatMessage(languagePickerMessages.targetLocaleAriaLabel)}
      >
        <Text tagName="span" flexSize="grow" lineClamp={1} alignment="start" size="inherit">
          {/* oxlint-disable-next-line hyperlocalise/require-language-cue -- Its flag is in `leading`. */}
          {selectedTargetLocale || intl.formatMessage(languagePickerMessages.localePlaceholder)}
        </Text>
      </SelectTrigger>
      <SelectContent
        width="content"
        align="start"
        searchPlaceholder={intl.formatMessage(languagePickerMessages.searchLocales)}
        empty={<FormattedMessage {...languagePickerMessages.noMatchingLocales} />}
      >
        {options.map((option) => (
          <SelectItem
            key={option.locale}
            value={option.locale}
            label={option.label}
            leading={<LanguageFlag locale={option.locale} />}
            trailing={intl.formatMessage(languagePickerMessages.localeCode, {
              locale: option.locale,
            })}
          >
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

type ContentEditorLocaleOption = {
  locale: string;
  label: string;
  searchValue: string;
};
