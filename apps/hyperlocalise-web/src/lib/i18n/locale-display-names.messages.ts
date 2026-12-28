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
import { defineMessages, type MessageDescriptor } from "react-intl";

import { COMMON_LOCALES, canonicalizeLocale, getLocaleLabel, type CommonLocale } from "./locales";

function localeMessageKey(locale: CommonLocale): string {
  return locale.replaceAll("-", "_");
}

export const commonLocaleDisplayNameMessages = defineMessages({
  en: {
    defaultMessage: "English",
    id: "8qtlRUPEdv",
    description: "Display name for BCP-47 locale en",
  },
  en_US: {
    defaultMessage: "English (United States)",
    id: "9yja2gkowg",
    description: "Display name for BCP-47 locale en-US",
  },
  en_GB: {
    defaultMessage: "English (United Kingdom)",
    id: "tVauVn/Okc",
    description: "Display name for BCP-47 locale en-GB",
  },
  en_AU: {
    defaultMessage: "English (Australia)",
    id: "NqAGQvs7qB",
    description: "Display name for BCP-47 locale en-AU",
  },
  en_IN: {
    defaultMessage: "English (India)",
    id: "XQOIgvLSGN",
    description: "Display name for BCP-47 locale en-IN",
  },
  es_ES: {
    defaultMessage: "Spanish (Spain)",
    id: "BUUxfUaq94",
    description: "Display name for BCP-47 locale es-ES",
  },
  es_MX: {
    defaultMessage: "Spanish (Mexico)",
    id: "cdYuP66GRZ",
    description: "Display name for BCP-47 locale es-MX",
  },
  es_419: {
    defaultMessage: "Spanish (Latin America)",
    id: "yKk8PSmKHK",
    description: "Display name for BCP-47 locale es-419",
  },
  es_AR: {
    defaultMessage: "Spanish (Argentina)",
    id: "/v8UgBZCqG",
    description: "Display name for BCP-47 locale es-AR",
  },
  fr_FR: {
    defaultMessage: "French (France)",
    id: "DJGr6J4yAS",
    description: "Display name for BCP-47 locale fr-FR",
  },
  fr_CA: {
    defaultMessage: "French (Canada)",
    id: "ZxL7hC2wPP",
    description: "Display name for BCP-47 locale fr-CA",
  },
  de_DE: {
    defaultMessage: "German (Germany)",
    id: "9WGORyVfVo",
    description: "Display name for BCP-47 locale de-DE",
  },
  it_IT: {
    defaultMessage: "Italian (Italy)",
    id: "yIwRFz93s7",
    description: "Display name for BCP-47 locale it-IT",
  },
  pt_BR: {
    defaultMessage: "Portuguese (Brazil)",
    id: "0MjCwM2JVC",
    description: "Display name for BCP-47 locale pt-BR",
  },
  pt_PT: {
    defaultMessage: "Portuguese (Portugal)",
    id: "o+CbdMbr62",
    description: "Display name for BCP-47 locale pt-PT",
  },
  ca: {
    defaultMessage: "Catalan",
    id: "wbhm/ZyVep",
    description: "Display name for BCP-47 locale ca",
  },
  nl_NL: {
    defaultMessage: "Dutch (Netherlands)",
    id: "0KX3L72Boe",
    description: "Display name for BCP-47 locale nl-NL",
  },
  sv_SE: {
    defaultMessage: "Swedish (Sweden)",
    id: "dCGRsZA2+G",
    description: "Display name for BCP-47 locale sv-SE",
  },
  da_DK: {
    defaultMessage: "Danish (Denmark)",
    id: "IRhB9WkxFD",
    description: "Display name for BCP-47 locale da-DK",
  },
  nb_NO: {
    defaultMessage: "Norwegian Bokmål (Norway)",
    id: "2Gq43ufxii",
    description: "Display name for BCP-47 locale nb-NO",
  },
  fi_FI: {
    defaultMessage: "Finnish (Finland)",
    id: "FRwUYE4HKC",
    description: "Display name for BCP-47 locale fi-FI",
  },
  et_EE: {
    defaultMessage: "Estonian (Estonia)",
    id: "lWqdPAf9O3",
    description: "Display name for BCP-47 locale et-EE",
  },
  lv_LV: {
    defaultMessage: "Latvian (Latvia)",
    id: "4PgG+jQsQ1",
    description: "Display name for BCP-47 locale lv-LV",
  },
  lt_LT: {
    defaultMessage: "Lithuanian (Lithuania)",
    id: "01h1uQbfnG",
    description: "Display name for BCP-47 locale lt-LT",
  },
  pl_PL: {
    defaultMessage: "Polish (Poland)",
    id: "qtTx0ZhgLU",
    description: "Display name for BCP-47 locale pl-PL",
  },
  cs_CZ: {
    defaultMessage: "Czech (Czechia)",
    id: "qyAeUOVpZe",
    description: "Display name for BCP-47 locale cs-CZ",
  },
  sk_SK: {
    defaultMessage: "Slovak (Slovakia)",
    id: "i/PLTVmwnR",
    description: "Display name for BCP-47 locale sk-SK",
  },
  hu_HU: {
    defaultMessage: "Hungarian (Hungary)",
    id: "+ngHznLyUe",
    description: "Display name for BCP-47 locale hu-HU",
  },
  ro_RO: {
    defaultMessage: "Romanian (Romania)",
    id: "NrJMjFZ+Df",
    description: "Display name for BCP-47 locale ro-RO",
  },
  bg_BG: {
    defaultMessage: "Bulgarian (Bulgaria)",
    id: "5WXl2l94r6",
    description: "Display name for BCP-47 locale bg-BG",
  },
  hr_HR: {
    defaultMessage: "Croatian (Croatia)",
    id: "Ir6FWIBr4f",
    description: "Display name for BCP-47 locale hr-HR",
  },
  sr_RS: {
    defaultMessage: "Serbian (Serbia)",
    id: "zfLBIPzAZB",
    description: "Display name for BCP-47 locale sr-RS",
  },
  sr_Latn_RS: {
    defaultMessage: "Serbian (Latin, Serbia)",
    id: "+X9VN/bErR",
    description: "Display name for BCP-47 locale sr-Latn-RS",
  },
  sl_SI: {
    defaultMessage: "Slovenian (Slovenia)",
    id: "elEa6Kxxr8",
    description: "Display name for BCP-47 locale sl-SI",
  },
  tr_TR: {
    defaultMessage: "Turkish (Türkiye)",
    id: "PSqr8lzpHo",
    description: "Display name for BCP-47 locale tr-TR",
  },
  az: {
    defaultMessage: "Azerbaijani",
    id: "aq+Hkv5Fr8",
    description: "Display name for BCP-47 locale az",
  },
  el_GR: {
    defaultMessage: "Greek (Greece)",
    id: "tuvZlDHxtM",
    description: "Display name for BCP-47 locale el-GR",
  },
  ru_RU: {
    defaultMessage: "Russian (Russia)",
    id: "r6Ldwc5qHk",
    description: "Display name for BCP-47 locale ru-RU",
  },
  uk_UA: {
    defaultMessage: "Ukrainian (Ukraine)",
    id: "ddPY0So4Vu",
    description: "Display name for BCP-47 locale uk-UA",
  },
  ar_SA: {
    defaultMessage: "Arabic (Saudi Arabia)",
    id: "5cCuwKVimM",
    description: "Display name for BCP-47 locale ar-SA",
  },
  he_IL: {
    defaultMessage: "Hebrew (Israel)",
    id: "iUgXrXTD7Q",
    description: "Display name for BCP-47 locale he-IL",
  },
  fa_IR: {
    defaultMessage: "Persian (Iran)",
    id: "Hmzt+zT6qT",
    description: "Display name for BCP-47 locale fa-IR",
  },
  hi_IN: {
    defaultMessage: "Hindi (India)",
    id: "8QnsMQk5Mf",
    description: "Display name for BCP-47 locale hi-IN",
  },
  bn_BD: {
    defaultMessage: "Bangla (Bangladesh)",
    id: "qABPUMMqNa",
    description: "Display name for BCP-47 locale bn-BD",
  },
  ta_IN: {
    defaultMessage: "Tamil (India)",
    id: "lzutVw6/0N",
    description: "Display name for BCP-47 locale ta-IN",
  },
  te_IN: {
    defaultMessage: "Telugu (India)",
    id: "PzoFjrsB6Y",
    description: "Display name for BCP-47 locale te-IN",
  },
  id_ID: {
    defaultMessage: "Indonesian (Indonesia)",
    id: "OMX/+8Bbcv",
    description: "Display name for BCP-47 locale id-ID",
  },
  ms_MY: {
    defaultMessage: "Malay (Malaysia)",
    id: "a5J/Q0J1lX",
    description: "Display name for BCP-47 locale ms-MY",
  },
  vi_VN: {
    defaultMessage: "Vietnamese (Vietnam)",
    id: "WPbNdWbmRX",
    description: "Display name for BCP-47 locale vi-VN",
  },
  th_TH: {
    defaultMessage: "Thai (Thailand)",
    id: "o0UaTUXfqZ",
    description: "Display name for BCP-47 locale th-TH",
  },
  fil_PH: {
    defaultMessage: "Filipino (Philippines)",
    id: "+1iajv5nbm",
    description: "Display name for BCP-47 locale fil-PH",
  },
  sw_KE: {
    defaultMessage: "Swahili (Kenya)",
    id: "IUeTPifAim",
    description: "Display name for BCP-47 locale sw-KE",
  },
  ja_JP: {
    defaultMessage: "Japanese (Japan)",
    id: "GZgOkkX0hj",
    description: "Display name for BCP-47 locale ja-JP",
  },
  ko_KR: {
    defaultMessage: "Korean (South Korea)",
    id: "9YNv5fx63k",
    description: "Display name for BCP-47 locale ko-KR",
  },
  zh_CN: {
    defaultMessage: "Chinese (China)",
    id: "wvaLTvlaJ6",
    description: "Display name for BCP-47 locale zh-CN",
  },
  zh_TW: {
    defaultMessage: "Chinese (Taiwan)",
    id: "8n5eYbhjGv",
    description: "Display name for BCP-47 locale zh-TW",
  },
  zh_HK: {
    defaultMessage: "Chinese (Hong Kong SAR China)",
    id: "x/9TtAEs9e",
    description: "Display name for BCP-47 locale zh-HK",
  },
});

const commonLocaleMessageByCode = Object.fromEntries(
  COMMON_LOCALES.map((locale) => [
    locale,
    commonLocaleDisplayNameMessages[
      localeMessageKey(locale) as keyof typeof commonLocaleDisplayNameMessages
    ],
  ]),
) as Record<CommonLocale, MessageDescriptor>;

export function getCommonLocaleDisplayNameMessage(locale: string): MessageDescriptor | undefined {
  const canonical = canonicalizeLocale(locale) ?? locale;
  return commonLocaleMessageByCode[canonical as CommonLocale];
}

type LocaleNameIntl = {
  /** The app's language, for names that have no message. English when left out. */
  locale?: string;
  formatMessage: (descriptor: MessageDescriptor) => string;
};

/** Localised display name for a BCP-47 tag; falls back to Intl.DisplayNames for unknown tags. */
export function formatLocaleDisplayName(intl: LocaleNameIntl, locale: string): string {
  const message = getCommonLocaleDisplayNameMessage(locale);
  if (message) {
    return intl.formatMessage(message);
  }
  return getLocaleLabel(locale, intl.locale);
}

/** Display name with locale code, e.g. "French (France) (fr-FR)". */
export function formatLocaleOptionLabel(intl: LocaleNameIntl, locale: string): string {
  return `${formatLocaleDisplayName(intl, locale)} (${canonicalizeLocale(locale) ?? locale})`;
}

/**
 * Names in one sentence, such as "French (France) and German (Germany)". For text that has to be a
 * string, such as an accessible name. Anywhere else, show `LanguageList`.
 */
export function formatLocaleNameList(
  intl: LocaleNameIntl & { formatList: (values: string[]) => string },
  locales: readonly string[],
): string {
  return intl.formatList(locales.map((locale) => formatLocaleDisplayName(intl, locale)));
}
