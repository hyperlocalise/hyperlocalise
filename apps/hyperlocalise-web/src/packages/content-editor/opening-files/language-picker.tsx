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

import { Language, LanguageFlag } from "@/components/ui/language";
import { Column } from "@/components/ui/layout/column";
import { Row } from "@/components/ui/layout/row";
import { Meter } from "@/components/ui/meter";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
} from "@/components/ui/select";
import { Text } from "@/components/ui/typography";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import {
  formatLocaleDisplayName,
  formatLocaleOptionLabel,
} from "@/lib/i18n/locale-display-names.messages";
import { formatPercentDone } from "@/lib/primitives/percent-done";

import { languagePickerMessages } from "./language-picker.messages";

/** How much of the project is translated and approved in a language, both from 0 to 100. */
export type LanguageProgress = { translated: number; approved: number };

function LanguageDetail({ locale, progress }: { locale: string; progress?: LanguageProgress }) {
  const intl = useIntl();
  const code = (
    <Text tagName="span" font="mono" size="inherit" tone="inherit">
      {/* oxlint-disable-next-line hyperlocalise/require-language-cue -- Its flag and name start the row. */}
      {locale}
    </Text>
  );
  if (!progress) return code;

  const approved = Math.min(progress.approved, progress.translated);
  const translated = formatPercentDone(intl, progress.translated);
  return (
    <Row tagName="span" alignY="center" spacing="1.5u" constrainChildren={false}>
      {code}
      <Row tagName="span" aria-hidden alignY="center" spacing="1u" constrainChildren={false}>
        <Column tagName="span" width="3rem" alignY="center">
          <Meter
            size="small"
            animated={false}
            segments={[
              { value: approved, tone: "positive" },
              { value: progress.translated - approved, tone: "warning" },
            ]}
          />
        </Column>
        <Column tagName="span" width="2rem">
          <Row tagName="span" spacing="0" alignX="end">
            <Text tagName="span" size="inherit" tone="inherit" numeric="tabular">
              {translated}
            </Text>
          </Row>
        </Column>
      </Row>
      <VisuallyHidden>
        <FormattedMessage
          {...languagePickerMessages.progress}
          values={{ translated, approved: formatPercentDone(intl, progress.approved) }}
        />
      </VisuallyHidden>
    </Row>
  );
}

/** The language to translate into, and the way to another one when there are several. */
export function ContentEditorLocaleSelect({
  targetLocales,
  selectedTargetLocale,
  onTargetLocaleChange,
  progress,
}: {
  targetLocales: string[];
  selectedTargetLocale: string;
  onTargetLocaleChange: (targetLocale: string) => void;
  /** By language. Leave it out where it isn't known. */
  progress?: ReadonlyMap<string, LanguageProgress>;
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

  const label = intl.formatMessage(languagePickerMessages.targetLocaleAriaLabel);

  if (selectedOption && targetLocales.length === 1) {
    return (
      <Text
        tagName="div"
        role="group"
        aria-label={label}
        minWidth="0"
        size="small"
        weight="medium"
        tone="content"
      >
        <Language locale={selectedOption.locale} />
      </Text>
    );
  }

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
    >
      <SelectTrigger size="sm" variant="ghost" width="fit" aria-label={label}>
        <Text tagName="span" minWidth="0" size="small" weight="medium" tone="content">
          {selectedTargetLocale ? (
            <Language locale={selectedTargetLocale} />
          ) : (
            <FormattedMessage {...languagePickerMessages.localePlaceholder} />
          )}
        </Text>
      </SelectTrigger>
      <SelectContent
        width="contentLarge"
        align="start"
        searchPlaceholder={intl.formatMessage(languagePickerMessages.searchLocales)}
        empty={<FormattedMessage {...languagePickerMessages.noMatchingLocales} />}
      >
        <SelectGroup>
          {progress ? (
            <SelectLabel>
              <FormattedMessage {...languagePickerMessages.progressLabel} />
            </SelectLabel>
          ) : null}
          {options.map((option) => (
            <SelectItem
              key={option.locale}
              value={option.locale}
              label={option.label}
              leading={<LanguageFlag locale={option.locale} />}
              trailing={
                <LanguageDetail locale={option.locale} progress={progress?.get(option.locale)} />
              }
            >
              {option.label}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  );
}

type ContentEditorLocaleOption = {
  locale: string;
  label: string;
  searchValue: string;
};
