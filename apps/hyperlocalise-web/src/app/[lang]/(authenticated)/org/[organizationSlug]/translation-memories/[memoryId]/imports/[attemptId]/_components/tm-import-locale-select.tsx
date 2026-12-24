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
import { useState } from "react";
import { isComposing } from "@ui-sdk/core";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { Field, FieldError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Text } from "@/components/ui/typography";
import {
  formatLocaleDisplayName,
  formatLocaleOptionLabel,
} from "@/lib/i18n/locale-display-names.messages";
import { canonicalizeLocale } from "@/lib/i18n/locales";

import { tmImportReviewMessages as messages } from "./tm-import-review.messages";

const SKIP = "__skip__";
const OTHER = "__other__";

/** Where one language of an import file is saved: a locale, or null to skip it. */
export function TmImportLocaleSelect({
  label,
  value,
  locales,
  disabled,
  onValueChange,
}: {
  label: string;
  value: string | null;
  locales: string[];
  disabled?: boolean;
  onValueChange: (locale: string | null) => void;
}) {
  const intl = useIntl();
  const [typing, setTyping] = useState(false);
  const [typed, setTyped] = useState("");
  const [invalid, setInvalid] = useState(false);
  const options = value && !locales.includes(value) ? [value, ...locales] : locales;

  const applyTyped = () => {
    const locale = canonicalizeLocale(typed);
    if (!locale) {
      setInvalid(true);
      return;
    }
    onValueChange(locale);
    setTyping(false);
    setTyped("");
  };

  return (
    <Rows spacing="1u">
      <Select
        value={typing ? OTHER : (value ?? SKIP)}
        disabled={disabled}
        onValueChange={(next) => {
          setTyping(next === OTHER);
          setInvalid(false);
          if (next && next !== OTHER) onValueChange(next === SKIP ? null : next);
        }}
      >
        <SelectTrigger aria-label={label} width="full" size="sm">
          <SelectValue>
            {typing ? (
              intl.formatMessage(messages.otherLocale)
            ) : value === null ? (
              <Text tagName="span" size="inherit" tone="subtle">
                <FormattedMessage {...messages.skipLocale} />
              </Text>
            ) : (
              <Text tagName="span" lineClamp={1} size="inherit">
                {formatLocaleDisplayName(intl, value)}
              </Text>
            )}
          </SelectValue>
        </SelectTrigger>
        <SelectContent align="start" alignItemWithTrigger={false} width="content">
          <SelectItem value={SKIP} label={intl.formatMessage(messages.skipLocale)}>
            <FormattedMessage {...messages.skipLocale} />
          </SelectItem>
          <SelectItem value={OTHER} label={intl.formatMessage(messages.otherLocale)}>
            <FormattedMessage {...messages.otherLocale} />
          </SelectItem>
          {options.map((locale) => (
            <SelectItem key={locale} value={locale} label={formatLocaleOptionLabel(intl, locale)}>
              <Text tagName="span" lineClamp={1} size="inherit">
                {formatLocaleDisplayName(intl, locale)}
              </Text>
              <Text tagName="span" font="mono" tone="subtle" size="inherit">
                {locale}
              </Text>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {typing ? (
        <Field density="compact">
          <Row spacing="1u" width="auto">
            <Input
              autoFocus
              value={typed}
              aria-invalid={invalid || undefined}
              aria-label={intl.formatMessage(messages.otherLocaleLabel)}
              onChange={(event) => {
                setTyped(event.target.value);
                setInvalid(false);
              }}
              onKeyDown={(event) => {
                if (isComposing(event) || event.key !== "Enter") return;
                event.preventDefault();
                applyTyped();
              }}
            />
            <Button type="button" variant="outline" size="sm" onClick={applyTyped}>
              <FormattedMessage {...messages.useLocale} />
            </Button>
          </Row>
          <FieldError
            errors={invalid ? [{ message: intl.formatMessage(messages.invalidLocale) }] : undefined}
          />
        </Field>
      ) : null}
    </Rows>
  );
}
