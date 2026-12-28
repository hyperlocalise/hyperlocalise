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
import { TranslateIcon } from "@phosphor-icons/react";
import { useIntl } from "react-intl";

import { LanguageFlag } from "@/components/ui/language";
import { NameSummary } from "@/components/ui/name-summary";
import { PropertyMenu, type PropertyMenuOption } from "@/components/ui/property-menu";
import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";
import { COMMON_LOCALES } from "@/lib/i18n/locales";

import { localeMenuMessages as messages } from "./locale-menu.messages";
import { typedLocale } from "./typed-locale";

/**
 * Pick the locales to translate into, by name or code. The list stays open for more. With `locales`
 * it offers only those, such as the target locales of a project.
 */
export function LocalesMenu({
  name,
  placeholder,
  value,
  sourceLocale,
  locales,
  onValueChange,
  onOpenChange,
  emptyMessage,
  action,
  showCaret,
  disabled,
}: {
  /** What the locales are for, such as "Target locales". */
  name: string;
  /** Says what to do while none is chosen, such as "Add target locales". */
  placeholder: string;
  value: readonly string[];
  /** Not offered, as nothing is translated into its own locale. Left out where it is a choice too. */
  sourceLocale?: string;
  /** The only ones to choose from. Any locale, also a typed code, when left out. */
  locales?: readonly string[];
  onValueChange: (locales: string[]) => void;
  /** For a setting that saves by itself, once people are done choosing. */
  onOpenChange?: (open: boolean) => void;
  /** Says why there is no locale to choose. */
  emptyMessage?: string;
  /** Stands in place of the chosen locales where they are listed beside it, such as "Change". */
  action?: string;
  /** For a value in an `OptionRow`. */
  showCaret?: boolean;
  disabled?: boolean;
}) {
  const intl = useIntl();
  const isSource = (locale: string) => locale.toLowerCase() === sourceLocale?.toLowerCase();
  const isChosen = (locale: string) =>
    value.some((chosen) => chosen.toLowerCase() === locale.toLowerCase());
  const codes = [
    // A locale that the workspace writes in its own way, such as fr-fr, keeps its spelling.
    ...new Set([...value, ...(locales ?? COMMON_LOCALES).filter((locale) => !isChosen(locale))]),
  ].filter((locale) => !isSource(locale));

  const options = codes
    .map((locale): PropertyMenuOption => {
      const checked = isChosen(locale);
      return {
        value: locale,
        label: formatLocaleDisplayName(intl, locale),
        icon: <LanguageFlag locale={locale} />,
        keywords: [locale],
        detail: locale,
        checked,
        onSelect: () =>
          onValueChange(checked ? value.filter((chosen) => chosen !== locale) : [...value, locale]),
      };
    })
    .toSorted((a, b) => a.label.localeCompare(b.label, intl.locale));

  function otherLocale(query: string): PropertyMenuOption | null {
    const locale = typedLocale(query, sourceLocale ? [...codes, sourceLocale] : codes);
    if (!locale) return null;
    return {
      value: `other:${locale}`,
      label: intl.formatMessage(messages.addCode, { locale }),
      icon: <LanguageFlag locale={locale} />,
      keywords: [query],
      onSelect: () => onValueChange([...value, locale]),
    };
  }

  const allChosen = locales !== undefined && codes.length > 1 && codes.every(isChosen);

  return (
    <PropertyMenu
      multiple
      showCaret={showCaret}
      name={name}
      icon={<TranslateIcon />}
      empty={value.length === 0}
      value={
        action ? (
          action
        ) : allChosen ? (
          intl.formatMessage(messages.all, { count: codes.length })
        ) : value.length > 0 ? (
          <NameSummary
            names={value.map((locale) => formatLocaleDisplayName(intl, locale))}
            icons={value.map((locale) => (
              <LanguageFlag key={locale} locale={locale} />
            ))}
          />
        ) : (
          placeholder
        )
      }
      disabled={disabled}
      onOpenChange={onOpenChange}
      searchPlaceholder={intl.formatMessage(locales ? messages.search : messages.searchOrCode)}
      optionFromSearch={locales ? undefined : otherLocale}
      onSelectAll={locales && !allChosen ? () => onValueChange(codes) : undefined}
      onClear={locales && value.length > 0 ? () => onValueChange([]) : undefined}
      emptyMessage={emptyMessage}
      groups={[{ id: "locales", options }]}
    />
  );
}
