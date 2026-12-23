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
"use client";

import { useId, useMemo, useState } from "react";
import { PlusIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl, type IntlShape } from "react-intl";

import { Button } from "@/components/ui/button";
import {
  Combobox,
  ComboboxChip,
  ComboboxChips,
  ComboboxChipsInput,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxValue,
} from "@/components/ui/combobox";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { InputGroupAddon } from "@/components/ui/input-group";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";
import {
  canonicalizeLocale,
  COMMON_LOCALES,
  getLocaleFlagEmoji,
  isValidLocaleInput,
} from "@/lib/i18n/locales";

import { workspaceSetupMessages as messages } from "./workspace-setup.messages";

export type SetupLocaleOption = {
  code: string;
  label: string;
  flag: string | null;
  /** Name and code together, so either one finds the language. */
  searchValue: string;
  /** A typed code that is not in the list yet. */
  custom?: boolean;
};

export function toSetupLocaleOption(intl: IntlShape, code: string): SetupLocaleOption {
  const label = formatLocaleDisplayName(intl, code);
  return {
    code,
    label,
    flag: getLocaleFlagEmoji(code),
    searchValue: `${label} ${code}`.toLocaleLowerCase(),
  };
}

function sortByLabel(options: SetupLocaleOption[]) {
  return options.toSorted((a, b) => a.label.localeCompare(b.label));
}

function matchesQuery({ value: option }: { value: SetupLocaleOption }, query: string) {
  const needle = query.trim().toLocaleLowerCase();
  return option.custom || needle === "" || option.searchValue.includes(needle);
}

/** A flag that names its language for assistive tech through the text beside it. */
export function LocaleFlag({ flag, className }: { flag: string | null; className?: string }) {
  return (
    <span aria-hidden="true" className={className ?? "inline-flex w-4 justify-center leading-none"}>
      {flag ?? "🌐"}
    </span>
  );
}

function LocaleOptionRow({ option }: { option: SetupLocaleOption }) {
  return (
    <Box tagName="span" display="flex" minWidth="0" flexSize="grow" alignY="center" spacing="1.25u">
      <LocaleFlag flag={option.flag} />
      <Text tagName="span" size="small" lineClamp={1} minWidth="0" flexSize="grow">
        {option.label}
      </Text>
      <Text tagName="span" size="xsmall" tone="subtlest" font="mono">
        {option.code}
      </Text>
    </Box>
  );
}

export function SetupSourceLocaleField({
  value,
  onChange,
  disabled,
}: {
  value: string;
  onChange: (locale: string) => void;
  disabled?: boolean;
}) {
  const intl = useIntl();
  const fieldId = useId();
  const options = useMemo(() => {
    const codes = new Set<string>(COMMON_LOCALES);
    codes.add(value);
    return sortByLabel([...codes].map((code) => toSetupLocaleOption(intl, code)));
  }, [intl, value]);
  const selected = options.find((option) => option.code === value) ?? null;

  return (
    <Field density="compact">
      <FieldLabel htmlFor={fieldId}>
        <FormattedMessage {...messages.sourceLanguageLabel} />
      </FieldLabel>
      <Combobox
        items={options}
        value={selected}
        onValueChange={(next) => {
          if (next) onChange(next.code);
        }}
        itemToValue={(option) => option.code}
        itemToLabel={(option) => option.label}
        filter={matchesQuery}
        disabled={disabled}
      >
        <ComboboxInput
          id={fieldId}
          triggerLabel={intl.formatMessage(messages.sourceLanguageLabel)}
          className="w-full"
          placeholder={intl.formatMessage(messages.sourceLanguageSearch)}
          disabled={disabled}
        >
          <InputGroupAddon align="inline-start">
            <LocaleFlag flag={selected?.flag ?? null} />
          </InputGroupAddon>
        </ComboboxInput>
        <ComboboxContent>
          <ComboboxEmpty>
            <FormattedMessage {...messages.noMatchingLanguages} />
          </ComboboxEmpty>
          <ComboboxList>
            {(option: SetupLocaleOption) => (
              <ComboboxItem key={option.code} value={option}>
                <LocaleOptionRow option={option} />
              </ComboboxItem>
            )}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
    </Field>
  );
}

export function SetupTargetLocalesField({
  value,
  sourceLocale,
  suggestions,
  onChange,
  disabled,
  error,
}: {
  value: string[];
  sourceLocale: string;
  /** Codes offered as one-click chips under the field. */
  suggestions: string[];
  onChange: (locales: string[]) => void;
  disabled?: boolean;
  error?: string;
}) {
  const intl = useIntl();
  const fieldId = useId();
  const [query, setQuery] = useState("");
  const sourceKey = sourceLocale.toLowerCase();

  const selectedOptions = useMemo(
    () => value.map((code) => toSetupLocaleOption(intl, code)),
    [intl, value],
  );
  const options = useMemo(() => {
    const codes = new Set<string>([...COMMON_LOCALES, ...value]);
    const listed = sortByLabel(
      [...codes]
        .filter((code) => code.toLowerCase() !== sourceKey)
        .map((code) => toSetupLocaleOption(intl, code)),
    );
    // A code typed in full that isn't listed can still be added.
    const typed = isValidLocaleInput(query) ? canonicalizeLocale(query) : null;
    if (
      typed &&
      typed.toLowerCase() !== sourceKey &&
      !listed.some((option) => option.code.toLowerCase() === typed.toLowerCase())
    ) {
      return [{ ...toSetupLocaleOption(intl, typed), custom: true }, ...listed];
    }
    return listed;
  }, [intl, query, sourceKey, value]);

  return (
    <Field density="compact">
      <FieldLabel htmlFor={fieldId}>
        <FormattedMessage {...messages.targetLanguagesLabel} />
      </FieldLabel>
      <Combobox
        items={options}
        multiple
        value={selectedOptions}
        onValueChange={(next) => {
          onChange(next.map((option) => option.code));
          setQuery("");
        }}
        query={query}
        onQueryChange={setQuery}
        itemToValue={(option) => option.code}
        itemToLabel={(option) => option.label}
        filter={matchesQuery}
        disabled={disabled}
      >
        <ComboboxChips className="min-h-10 w-full" aria-invalid={Boolean(error)}>
          <ComboboxValue>
            {selectedOptions.map((option) => (
              <Tooltip key={option.code}>
                <TooltipTrigger
                  render={
                    <ComboboxChip
                      data-slot="combobox-chip"
                      value={option}
                      className="h-6 gap-1.5 ps-2"
                      removeLabel={intl.formatMessage(messages.removeLanguage, {
                        language: option.label,
                      })}
                    />
                  }
                >
                  <LocaleFlag flag={option.flag} />
                  {option.label}
                </TooltipTrigger>
                <TooltipContent>{option.code}</TooltipContent>
              </Tooltip>
            ))}
          </ComboboxValue>
          <ComboboxChipsInput
            id={fieldId}
            disabled={disabled}
            aria-invalid={Boolean(error)}
            placeholder={
              selectedOptions.length === 0
                ? intl.formatMessage(messages.targetLanguagesSearch)
                : undefined
            }
          />
        </ComboboxChips>
        <ComboboxContent>
          <ComboboxEmpty>
            <FormattedMessage {...messages.noMatchingLanguages} />
          </ComboboxEmpty>
          <ComboboxList>
            {(option: SetupLocaleOption) => (
              <ComboboxItem key={option.code} value={option}>
                {option.custom ? (
                  <Row tagName="span" spacing="1.25u" alignY="center" width="auto">
                    <PlusIcon aria-hidden className="size-4" />
                    <Text tagName="span" size="small">
                      <FormattedMessage
                        {...messages.addLocaleCode}
                        values={{ code: option.code }}
                      />
                    </Text>
                  </Row>
                ) : (
                  <LocaleOptionRow option={option} />
                )}
              </ComboboxItem>
            )}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
      <FieldError>{error}</FieldError>
      {suggestions.length > 0 ? (
        <Row spacing="0.75u" alignY="center" wrap="wrap" constrainChildren={false} width="auto">
          <Text tagName="span" size="xsmall" tone="subtle" weight="medium" className="me-1">
            <FormattedMessage {...messages.popularNext} />
          </Text>
          {suggestions.map((code) => {
            const option = toSetupLocaleOption(intl, code);
            return (
              <Button
                key={code}
                type="button"
                variant="outline"
                size="xs"
                shape="pill"
                disabled={disabled}
                aria-label={intl.formatMessage(messages.addLocale, { language: option.label })}
                onClick={() => onChange([...value, code])}
              >
                <LocaleFlag flag={option.flag} />
                {option.label}
              </Button>
            );
          })}
        </Row>
      ) : null}
    </Field>
  );
}
