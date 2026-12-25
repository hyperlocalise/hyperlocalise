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
import { useId, useState } from "react";
import { isComposing } from "@ui-sdk/core";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { canonicalizeLocale } from "@/lib/i18n/locales";
import { Row } from "@/components/ui/layout/row";

import { IssueLocalePicker } from "@/packages/queries/tracking-queries/issue-locale-picker";
import { memoryEntryLocaleFieldMessages as messages } from "./memory-entry-locale-field.messages";

export function MemoryEntryLocaleField({
  label,
  value,
  locales,
  onValueChange,
}: {
  label: string;
  value: string;
  locales: readonly string[];
  onValueChange: (locale: string) => void;
}) {
  const intl = useIntl();
  const customId = useId();
  const [showCustomInput, setShowCustomInput] = useState(false);
  const [customLocale, setCustomLocale] = useState("");
  const [customError, setCustomError] = useState<string | undefined>();

  const applyCustomLocale = () => {
    const canonical = canonicalizeLocale(customLocale);
    if (!canonical) {
      setCustomError(intl.formatMessage(messages.invalidCustomLocale));
      return;
    }

    onValueChange(canonical);
    setCustomLocale("");
    setCustomError(undefined);
    setShowCustomInput(false);
  };

  return (
    <Field density="compact">
      <FieldLabel>{label}</FieldLabel>
      <IssueLocalePicker
        value={value}
        locales={[...locales]}
        onValueChange={(locale) => {
          if (locale) {
            onValueChange(locale);
          }
        }}
        aria-label={label}
      />
      {showCustomInput ? (
        <Field density="compact">
          <Row spacing="1u" width="auto">
            <Input
              id={customId}
              value={customLocale}
              onChange={(event) => {
                setCustomLocale(event.target.value);
                setCustomError(undefined);
              }}
              onKeyDown={(event) => {
                if (isComposing(event)) return;
                if (event.key === "Enter") {
                  event.preventDefault();
                  applyCustomLocale();
                }
                if (event.key === "Escape") {
                  setShowCustomInput(false);
                  setCustomLocale("");
                  setCustomError(undefined);
                }
              }}
              placeholder={intl.formatMessage(messages.customLocalePlaceholder)}
              aria-label={intl.formatMessage(messages.customLocalePlaceholder)}
            />
            <Button
              type="button"
              variant="outline"
              size="sm"

              onClick={applyCustomLocale}
            >
              <FormattedMessage {...messages.applyCustomLocale} />
            </Button>
          </Row>
          <FieldError errors={customError ? [{ message: customError }] : undefined} />
        </Field>
      ) : (
        <Button
          type="button"
          variant="quiet"
          size="compact"
          align="start"
          flushStart
          onClick={() => setShowCustomInput(true)}
        >
          <FormattedMessage {...messages.useCustomLocale} />
        </Button>
      )}
    </Field>
  );
}
