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
import { Column } from "@/components/ui/layout/column";
import { useState } from "react";
import { CaretUpDownIcon, CheckCircleIcon, PlusCircleIcon } from "@phosphor-icons/react";
import { useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command";
import { Text } from "@/components/ui/typography";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { canonicalizeLocale, getLocaleLabel } from "@/lib/i18n/locales";

import { dictionaryLocalePickerMessages as messages } from "./dictionary-locale-picker.messages";

export type DictionaryLocaleCount = { locale: string; count: number };

function matches(locale: string, query: string): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  return (
    locale.toLowerCase().includes(needle) || getLocaleLabel(locale).toLowerCase().includes(needle)
  );
}

export function DictionaryLocalePicker({
  locale,
  localeCounts,
  projectLocales,
  onChange,
}: {
  locale: string;
  localeCounts: readonly DictionaryLocaleCount[];
  /** Locales of the projects this dictionary is assigned to. */
  projectLocales: readonly string[];
  onChange: (locale: string) => void;
}) {
  const intl = useIntl();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const counted = new Set(localeCounts.map((entry) => entry.locale));
  const otherLocales = [...new Set(projectLocales)]
    .filter((entry) => !counted.has(entry))
    .sort((a, b) => a.localeCompare(b));
  const currentCount = localeCounts.find((entry) => entry.locale === locale)?.count ?? 0;
  const typed = canonicalizeLocale(query.trim());
  const canAddTyped = Boolean(typed && !counted.has(typed) && !otherLocales.includes(typed));

  function select(next: string) {
    onChange(next);
    setOpen(false);
    setQuery("");
  }

  const visibleCounted = localeCounts.filter((entry) => matches(entry.locale, query));
  const visibleOther = otherLocales.filter((entry) => matches(entry, query));

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setQuery("");
      }}
    >
      <PopoverTrigger
        render={
          <Button
            type="button"
            variant="outline"
            align="between"
            className="h-10 gap-3 bg-background font-normal"
            aria-label={intl.formatMessage(messages.triggerLabel, { locale })}
          />
        }
      >
        <Text tagName="span" weight="semibold" size="inherit">
          {locale}
        </Text>
        <Text tagName="span" size="xsmall" tone="subtle">
          {intl.formatMessage(messages.triggerWords, {
            name: getLocaleLabel(locale),
            count: currentCount,
          })}
        </Text>
        <CaretUpDownIcon aria-hidden className="size-4 text-muted-foreground" />
      </PopoverTrigger>
      <PopoverContent align="start" padding="0" className="w-88" sideOffset={6}>
        <Command filter={false} query={query} onQueryChange={setQuery}>
          <CommandInput placeholder={intl.formatMessage(messages.search)} />
          <CommandList>
            {visibleCounted.length > 0 ? (
              <CommandGroup heading={intl.formatMessage(messages.inDictionary)}>
                {visibleCounted.map((entry) => (
                  <LocaleItem
                    key={entry.locale}
                    locale={entry.locale}
                    count={entry.count}
                    selected={entry.locale === locale}
                    onSelect={select}
                  />
                ))}
              </CommandGroup>
            ) : null}
            {visibleOther.length > 0 ? (
              <CommandGroup heading={intl.formatMessage(messages.inProjects)}>
                {visibleOther.map((entry) => (
                  <LocaleItem
                    key={entry}
                    locale={entry}
                    count={0}
                    selected={entry === locale}
                    onSelect={select}
                  />
                ))}
              </CommandGroup>
            ) : null}
            <CommandSeparator />
            <CommandGroup>
              <CommandItem
                value="add-locale"
                disabled={!canAddTyped}
                onSelect={() => typed && select(typed)}
                className="gap-2 text-primary"
              >
                <PlusCircleIcon aria-hidden className="size-4" />
                <Text tagName="span" weight="semibold" size="inherit">
                  {canAddTyped && typed
                    ? intl.formatMessage(messages.addTypedLocale, { locale: typed })
                    : intl.formatMessage(messages.addLocale)}
                </Text>
                {canAddTyped ? null : (
                  <Text tagName="span" size="xsmall" tone="subtle">
                    {intl.formatMessage(messages.addLocaleHint)}
                  </Text>
                )}
              </CommandItem>
            </CommandGroup>
          </CommandList>
          <CommandEmpty>{intl.formatMessage(messages.noMatch)}</CommandEmpty>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

function LocaleItem({
  locale,
  count,
  selected,
  onSelect,
}: {
  locale: string;
  count: number;
  selected: boolean;
  onSelect: (locale: string) => void;
}) {
  const intl = useIntl();
  return (
    <CommandItem value={locale} onSelect={() => onSelect(locale)} className="gap-3">
      <Column tagName="span" width="3.5rem" alignY="center" textWeight="semibold">
        {locale}
      </Column>
      <Text tagName="span" minWidth="0" flexSize="grow" lineClamp={1} size="inherit">
        {getLocaleLabel(locale)}
      </Text>
      <Text tagName="span" font="mono" size="xsmall" tone="subtle" numeric="tabular">
        {intl.formatNumber(count)}
      </Text>
      {selected ? (
        <CheckCircleIcon
          aria-label={intl.formatMessage(messages.selected)}
          className="size-4 text-primary"
        />
      ) : (
        <span aria-hidden className="size-4" />
      )}
    </CommandItem>
  );
}
