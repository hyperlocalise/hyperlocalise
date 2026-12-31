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
import { FormattedMessage, useIntl } from "react-intl";

import { Language } from "@/components/ui/language";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";

import { memoryLanguageFilterMessages as messages } from "./memory-language-filter.messages";

const ALL = "all";

/** Narrows a list to one target language, with how much there is in each. */
export function MemoryLanguageFilter({
  languages,
  value,
  onChange,
}: {
  languages: readonly { targetLocale: string; count: number }[];
  value: string | null;
  onChange: (locale: string | null) => void;
}) {
  const intl = useIntl();
  const items = [
    { value: ALL, label: intl.formatMessage(messages.allLanguages), count: undefined },
    ...languages.map(({ targetLocale, count }) => ({
      value: targetLocale,
      label: formatLocaleDisplayName(intl, targetLocale),
      count,
    })),
  ];
  return (
    <Select
      value={value ?? ALL}
      items={items}
      onValueChange={(next) => {
        if (typeof next === "string") onChange(next === ALL ? null : next);
      }}
    >
      <SelectTrigger aria-label={intl.formatMessage(messages.language)}>
        <SelectValue>
          {value ? <Language locale={value} /> : <FormattedMessage {...messages.allLanguages} />}
        </SelectValue>
      </SelectTrigger>
      <SelectContent align="end">
        <SelectGroup>
          {items.map((item) => (
            <SelectItem
              key={item.value}
              value={item.value}
              label={item.label}
              trailing={item.count === undefined ? undefined : intl.formatNumber(item.count)}
            >
              {item.value === ALL ? item.label : <Language locale={item.value} />}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  );
}
