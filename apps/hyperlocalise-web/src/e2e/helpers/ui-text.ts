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
import { createIntl, type MessageDescriptor } from "react-intl";

import { optionalMarkMessages } from "@/components/ui/optional-mark.messages";
import { getAppMessages } from "@/lib/app-i18n/intl";
import { DEFAULT_APP_LOCALE, type AppLocale } from "@/lib/app-i18n/locales";
import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";

type MessageValues = Record<string, string | number | ((chunks: string[]) => string)>;

const WILDCARD = "\u0000";

/**
 * The text the app shows for one of its messages, so a test follows a label when it is reworded.
 * Fails when a value or a translation is missing.
 */
export function uiText(
  message: MessageDescriptor,
  values?: MessageValues,
  locale: AppLocale = DEFAULT_APP_LOCALE,
): string {
  return createIntl({
    locale,
    defaultLocale: DEFAULT_APP_LOCALE,
    messages: getAppMessages(locale),
    onError: (error) => {
      throw error;
    },
  }).formatMessage(message, values);
}

/** The whole name of a field that is marked Optional. */
export function optionalName(message: MessageDescriptor) {
  return `${uiText(message)} ${uiText(optionalMarkMessages.optional)}`;
}

/** A language's name as the app shows it, such as "French (France)". */
/** Matches a name that starts with this text, such as a heading that also names its menu. */
export function uiPrefix(text: string) {
  return new RegExp(`^${escapeRegExp(text)}`);
}

export function languageNameText(locale: string): string {
  return formatLocaleDisplayName({ formatMessage: (message) => uiText(message) }, locale);
}

/** What a checkbox, radio button or option for a language is called: its name, then its code. */
export function languageOptionText(locale: string): string {
  return `${languageNameText(locale)} ${locale}`;
}

/**
 * Matches text that contains a message, for one with values the test does not know: any
 * `{value}` left out matches anything. Plurals need their count.
 */
export function uiPattern(
  message: MessageDescriptor,
  values: MessageValues = {},
  locale: AppLocale = DEFAULT_APP_LOCALE,
): RegExp {
  const unknown: MessageValues = {};
  for (const [, name] of String(message.defaultMessage).matchAll(/\{(\w+)\}/g)) {
    if (name && !(name in values)) {
      unknown[name] = WILDCARD;
    }
  }
  const parts = uiText(message, { ...unknown, ...values }, locale).split(WILDCARD);
  return new RegExp(parts.map(escapeRegExp).join(".*"));
}

export function escapeRegExp(text: string) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
