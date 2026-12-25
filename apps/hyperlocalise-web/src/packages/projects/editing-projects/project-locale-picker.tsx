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
import { type ReactNode, useEffect, useId, useMemo, useState } from "react";
import { isComposing } from "@ui-sdk/core";
import { PlusIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Language } from "@/components/ui/language";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import {
  formatLocaleDisplayName,
  formatLocaleOptionLabel,
} from "@/lib/i18n/locale-display-names.messages";
import { canonicalizeLocale, COMMON_LOCALES, isValidLocaleInput } from "@/lib/i18n/locales";

import { projectLocalePickerMessages } from "./project-locale-picker.messages";

function sortLocaleCodes(locales: string[]) {
  return [...locales].toSorted((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));
}

function sortLocalesByDisplayName(
  locales: string[],
  intl: Parameters<typeof formatLocaleDisplayName>[0],
) {
  return [...locales].toSorted((a, b) =>
    formatLocaleDisplayName(intl, a).localeCompare(formatLocaleDisplayName(intl, b)),
  );
}

export function ProjectSourceLocalePicker({
  value,
  onChange,
  disabled,
  error,
  description,
}: {
  value: string;
  onChange: (locale: string) => void;
  disabled?: boolean;
  error?: string;
  /** Help text under the picker, for example why it is disabled. */
  description?: ReactNode;
}) {
  const fieldId = useId();
  const intl = useIntl();

  const options = useMemo(() => {
    const merged = new Set<string>(COMMON_LOCALES);
    if (value) {
      merged.add(value);
    }
    return [...merged].toSorted((a, b) =>
      formatLocaleDisplayName(intl, a).localeCompare(formatLocaleDisplayName(intl, b)),
    );
  }, [intl, value]);

  return (
    <Field density="compact">
      <FieldLabel htmlFor={fieldId}>
        <FormattedMessage {...projectLocalePickerMessages.sourceLocaleLabel} />
      </FieldLabel>
      <Select
        value={value || null}
        onValueChange={(next) => {
          if (next) {
            onChange(next);
          }
        }}
        disabled={disabled}
      >
        <SelectTrigger id={fieldId} width="full">
          <SelectValue
            placeholder={intl.formatMessage(projectLocalePickerMessages.selectLocalePlaceholder)}
          />
        </SelectTrigger>
        <SelectContent align="start" alignItemWithTrigger={false} width="content">
          {options.map((locale) => (
            <SelectItem key={locale} value={locale} label={formatLocaleOptionLabel(intl, locale)}>
              <Text tagName="span" lineClamp={1} size="inherit">
                <Language locale={locale} />
              </Text>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {description ? <FieldDescription>{description}</FieldDescription> : null}
      <FieldError errors={error ? [{ message: error }] : undefined} />
    </Field>
  );
}

export function ProjectTargetLocalesPicker({
  value,
  onChange,
  sourceLocale,
  additionalLocales,
  labelMessage,
  disabled,
  error,
}: {
  value: string[];
  onChange: (locales: string[]) => void;
  sourceLocale: string;
  /** Extra locale codes shown as quick-select pills (for example from workspace projects). */
  additionalLocales?: string[];
  /** Overrides the default “Target locales” field label. */
  labelMessage?: MessageDescriptor;
  disabled?: boolean;
  error?: string;
}) {
  const fieldId = useId();
  const customId = useId();
  const intl = useIntl();
  const [showCustomInput, setShowCustomInput] = useState(false);
  const [customLocale, setCustomLocale] = useState("");
  const [customError, setCustomError] = useState<string | undefined>();

  useEffect(() => {
    if (showCustomInput) {
      document.getElementById(customId)?.focus();
    }
  }, [customId, showCustomInput]);

  const selected = useMemo(() => new Set(value.map((locale) => locale.toLowerCase())), [value]);
  const sourceKey = sourceLocale.trim().toLowerCase();
  const commonLocaleKeys = useMemo(
    () => new Set(COMMON_LOCALES.map((locale) => locale.toLowerCase())),
    [],
  );
  const quickSelectLocales = useMemo(() => {
    const merged = new Set<string>(COMMON_LOCALES);
    for (const locale of additionalLocales ?? []) {
      merged.add(locale);
    }
    return sortLocalesByDisplayName(
      [...merged].filter((locale) => locale.toLowerCase() !== sourceKey),
      intl,
    );
  }, [additionalLocales, intl, sourceKey]);
  const extraSelectedLocales = useMemo(
    () =>
      sortLocalesByDisplayName(
        value.filter((locale) => !commonLocaleKeys.has(locale.toLowerCase())),
        intl,
      ),
    [commonLocaleKeys, intl, value],
  );

  useEffect(() => {
    if (!sourceKey) {
      return;
    }

    const nextTargets = value.filter((locale) => locale.toLowerCase() !== sourceKey);
    if (nextTargets.length !== value.length) {
      onChange(nextTargets);
    }
  }, [onChange, sourceKey, value]);

  function toggleLocale(locale: string) {
    const key = locale.toLowerCase();
    if (key === sourceKey) {
      return;
    }

    if (selected.has(key)) {
      onChange(value.filter((entry) => entry.toLowerCase() !== key));
      return;
    }

    onChange(sortLocaleCodes([...value, locale]));
  }

  function applyCustomLocale() {
    if (!isValidLocaleInput(customLocale)) {
      setCustomError(intl.formatMessage(projectLocalePickerMessages.invalidCustomLocale));
      return;
    }

    const canonical = canonicalizeLocale(customLocale) as string;
    if (canonical.toLowerCase() === sourceKey) {
      setCustomError(intl.formatMessage(projectLocalePickerMessages.targetMatchesSource));
      return;
    }

    // Typing a language only adds it. One that is chosen already stays chosen.
    if (!selected.has(canonical.toLowerCase())) {
      toggleLocale(canonical);
    }
    setCustomLocale("");
    setCustomError(undefined);
    setShowCustomInput(false);
  }

  return (
    <Field density="compact">
      <FieldLabel id={fieldId}>
        {labelMessage ? (
          <FormattedMessage {...labelMessage} />
        ) : (
          <FormattedMessage {...projectLocalePickerMessages.targetLocalesLabel} />
        )}
      </FieldLabel>
      <Row
        spacing="1u"
        wrap="wrap"
        constrainChildren={false}
        width="auto"
        role="group"
        aria-labelledby={fieldId}
      >
        {quickSelectLocales.map((locale) => {
          const isSelected = selected.has(locale.toLowerCase());

          return (
            <Tooltip key={locale}>
              <TooltipTrigger
                render={
                  <Button
                    type="button"
                    size="compact"
                    variant={isSelected ? "default" : "outline"}
                    disabled={disabled}
                    onClick={() => toggleLocale(locale)}
                    aria-pressed={isSelected}
                  />
                }
              >
                <Language locale={locale} show="name" />
                <VisuallyHidden>{`(${locale})`}</VisuallyHidden>
              </TooltipTrigger>
              <TooltipContent>
                <Language locale={locale} />
              </TooltipContent>
            </Tooltip>
          );
        })}
        {extraSelectedLocales
          .filter((locale) => locale.toLowerCase() !== sourceKey)
          .map((locale) => (
            <Tooltip key={locale}>
              <TooltipTrigger
                render={
                  <Button
                    type="button"
                    size="compact"
                    variant="default"
                    disabled={disabled}
                    onClick={() => toggleLocale(locale)}
                    aria-pressed
                  />
                }
              >
                <Language locale={locale} show="name" />
                <VisuallyHidden>{`(${locale})`}</VisuallyHidden>
              </TooltipTrigger>
              <TooltipContent>
                <Language locale={locale} />
              </TooltipContent>
            </Tooltip>
          ))}
      </Row>
      {showCustomInput ? (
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
            disabled={disabled}
            placeholder={intl.formatMessage(
              projectLocalePickerMessages.otherTargetLocalePlaceholder,
            )}
          />
          <Button
            type="button"
            variant="outline"
            size="sm"

            disabled={disabled}
            onClick={applyCustomLocale}
          >
            <FormattedMessage {...projectLocalePickerMessages.add} />
          </Button>
        </Row>
      ) : (
        <Button
          type="button"
          variant="outline"
          size="icon-compact"

          disabled={disabled}
          aria-label={intl.formatMessage(projectLocalePickerMessages.addOtherTargetLocale)}
          onClick={() => setShowCustomInput(true)}
        >
          <PlusIcon />
        </Button>
      )}
      {/* The typed language's own error comes first: `error` is left from the last save. */}
      <FieldError errors={customError || error ? [{ message: customError ?? error }] : undefined} />
    </Field>
  );
}
