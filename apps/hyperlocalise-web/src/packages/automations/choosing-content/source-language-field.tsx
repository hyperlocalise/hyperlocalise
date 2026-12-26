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
import { FormattedMessage, useIntl } from "react-intl";

import { Label } from "@/components/ui/label";
import { Language } from "@/components/ui/language";
import { Rows } from "@/components/ui/layout/rows";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Text } from "@/components/ui/typography";
import { formatLocaleOptionLabel } from "@/lib/i18n/locale-display-names.messages";

import { choosingContentMessages as messages } from "./choosing-content.messages";

/** Each language once, in the given order, without the empty ones. */
export function uniqueLocales(values: Array<string | null | undefined>): string[] {
  const locales = values.map((value) => value?.trim()).filter((locale) => locale !== undefined);
  return [...new Set(locales)].filter((locale) => locale !== "");
}

/** Chooses the language the content in the service is written in. */
export function SourceLanguageField({
  id,
  value,
  locales,
  error,
  unavailable,
  onChange,
}: {
  id: string;
  /** Empty while none is chosen. */
  value: string;
  locales: string[];
  error?: string;
  /** Says why there is nothing to choose yet, in place of the field. */
  unavailable?: ReactNode;
  onChange: (locale: string) => void;
}) {
  const intl = useIntl();

  return (
    <Rows spacing="1u">
      <Label htmlFor={id}>
        <FormattedMessage {...messages.sourceLocale} />
      </Label>
      {unavailable ? (
        <Text size="small" tone="subtle">
          {unavailable}
        </Text>
      ) : (
        <Select
          value={value}
          onValueChange={(locale) => {
            if (typeof locale === "string") {
              onChange(locale);
            }
          }}
        >
          <SelectTrigger id={id} width="full">
            <SelectValue>
              {value
                ? formatLocaleOptionLabel(intl, value)
                : intl.formatMessage(messages.chooseSourceLocale)}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            {locales.map((locale) => (
              <SelectItem key={locale} value={locale} label={formatLocaleOptionLabel(intl, locale)}>
                <Language locale={locale} />
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
      {error && !unavailable ? (
        <Text size="small" tone="critical">
          {error}
        </Text>
      ) : null}
    </Rows>
  );
}
