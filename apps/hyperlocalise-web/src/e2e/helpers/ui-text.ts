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

import { getAppMessages } from "@/lib/app-i18n/intl";
import { DEFAULT_APP_LOCALE, type AppLocale } from "@/lib/app-i18n/locales";

type MessageValues = Record<string, string | number>;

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

function escapeRegExp(text: string) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
