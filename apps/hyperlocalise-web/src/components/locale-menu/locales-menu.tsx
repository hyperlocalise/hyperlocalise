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

import { NameSummary } from "@/components/ui/name-summary";
import { PropertyMenu, type PropertyMenuOption } from "@/components/ui/property-menu";
import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";
import { COMMON_LOCALES } from "@/lib/i18n/locales";

import { localeMenuMessages as messages } from "./locale-menu.messages";
import { typedLocale } from "./typed-locale";

/** Pick the locales to translate into, by name or code. The list stays open for more. */
export function LocalesMenu({
  name,
  placeholder,
  value,
  sourceLocale,
  onValueChange,
  disabled,
}: {
  /** What the locales are for, such as "Target locales". */
  name: string;
  /** Says what to do while none is chosen, such as "Add target locales". */
  placeholder: string;
  value: readonly string[];
  /** Not offered, as nothing is translated into its own locale. */
  sourceLocale: string;
  onValueChange: (locales: string[]) => void;
  disabled?: boolean;
}) {
  const intl = useIntl();
  const isSource = (locale: string) => locale.toLowerCase() === sourceLocale.toLowerCase();
  const isChosen = (locale: string) =>
    value.some((chosen) => chosen.toLowerCase() === locale.toLowerCase());
  const codes = [
    // A locale that the workspace writes in its own way, such as fr-fr, keeps its spelling.
    ...new Set([...value, ...COMMON_LOCALES.filter((locale) => !isChosen(locale))]),
  ].filter((locale) => !isSource(locale));

  const options = codes
    .map((locale): PropertyMenuOption => {
      const checked = isChosen(locale);
      return {
        value: locale,
        label: formatLocaleDisplayName(intl, locale),
        keywords: [locale],
        detail: locale,
        checked,
        onSelect: () =>
          onValueChange(checked ? value.filter((chosen) => chosen !== locale) : [...value, locale]),
      };
    })
    .toSorted((a, b) => a.label.localeCompare(b.label, intl.locale));

  function otherLocale(query: string): PropertyMenuOption | null {
    const locale = typedLocale(query, [...codes, sourceLocale]);
    if (!locale) return null;
    return {
      value: `other:${locale}`,
      label: intl.formatMessage(messages.addCode, { locale }),
      keywords: [query],
      onSelect: () => onValueChange([...value, locale]),
    };
  }

  return (
    <PropertyMenu
      multiple
      name={name}
      icon={<TranslateIcon />}
      empty={value.length === 0}
      value={
        value.length > 0 ? (
          <NameSummary names={value.map((locale) => formatLocaleDisplayName(intl, locale))} />
        ) : (
          placeholder
        )
      }
      disabled={disabled}
      searchPlaceholder={intl.formatMessage(messages.searchOrCode)}
      optionFromSearch={otherLocale}
      groups={[{ id: "locales", options }]}
    />
  );
}
