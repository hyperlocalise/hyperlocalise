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
import { useIntl } from "react-intl";

import { LanguageFlag } from "@/components/ui/language";
import { PropertyMenu, type PropertyMenuOption } from "@/components/ui/property-menu";
import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";

import { localeMenuMessages as messages } from "./locale-menu.messages";
import { typedLocale } from "./typed-locale";

/** Pick a locale by its name or code, as a value in a dialog or a list of fields. */
export function LocaleMenu({
  name,
  value,
  locales,
  onValueChange,
  all,
  placeholder = "",
  allowOther = false,
  icon,
  showCaret,
  disabled,
}: {
  /** What the locale is for, such as "Source locale". */
  name: string;
  /** Null is `all`, or nothing yet. */
  value: string | null;
  /** Codes, in any order. The one that is chosen is added when it is missing. */
  locales: readonly string[];
  onValueChange: (locale: string) => void;
  /** A first row that stands for every locale. */
  all?: { label: string; onSelect: () => void };
  /** Says what to do while `value` is null and there is no `all`. */
  placeholder?: string;
  /** Offers a code that is typed and not in the list. */
  allowOther?: boolean;
  /** Stands where the flag goes, for `all` and while nothing is chosen. */
  icon?: ReactNode;
  showCaret?: boolean;
  disabled?: boolean;
}) {
  const intl = useIntl();
  const codes = [...new Set(value ? [...locales, value] : locales)];
  const options = codes
    .map((locale): PropertyMenuOption => ({
      value: locale,
      label: formatLocaleDisplayName(intl, locale),
      keywords: [locale],
      icon: <LanguageFlag locale={locale} />,
      detail: locale,
      checked: locale === value,
      onSelect: () => onValueChange(locale),
    }))
    .toSorted((a, b) => a.label.localeCompare(b.label, intl.locale));

  function otherLocale(query: string): PropertyMenuOption | null {
    const locale = typedLocale(query, codes);
    if (!locale) return null;
    return {
      value: `other:${locale}`,
      label: intl.formatMessage(messages.useCode, { locale }),
      icon: <LanguageFlag locale={locale} />,
      // An old code changes, such as iw to he. Otherwise the name has what was typed.
      keywords: locale.toLowerCase() === query.toLowerCase() ? undefined : [query],
      onSelect: () => onValueChange(locale),
    };
  }

  return (
    <PropertyMenu
      name={name}
      value={value ? formatLocaleDisplayName(intl, value) : (all?.label ?? placeholder)}
      empty={!value && !all}
      icon={value ? <LanguageFlag locale={value} /> : icon}
      showCaret={showCaret}
      disabled={disabled}
      searchPlaceholder={intl.formatMessage(allowOther ? messages.searchOrCode : messages.search)}
      optionFromSearch={allowOther ? otherLocale : undefined}
      firstNumber={all ? 0 : 1}
      groups={[
        {
          id: "all",
          options: all
            ? [
                {
                  value: "all",
                  label: all.label,
                  icon,
                  checked: value === null,
                  onSelect: all.onSelect,
                },
              ]
            : [],
        },
        { id: "locales", options },
      ]}
    />
  );
}
