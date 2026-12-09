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
import { createIntl, createIntlCache, type IntlShape } from "@formatjs/intl";

import { getLocaleCatalog, registerLocaleCatalog } from "#app-i18n/catalogs";

import {
  DEFAULT_APP_LOCALE,
  normalizeAppContentLocale,
  normalizeAppLocale,
  type AppContentLocale,
} from "./locales";

const cache = createIntlCache();

function getMessagesForLocale(locale: AppContentLocale): Record<string, string> {
  // Source locale uses defaultMessage from descriptors; no en-US catalog needed.
  if (locale === DEFAULT_APP_LOCALE) {
    return {};
  }

  return getLocaleCatalog(locale) ?? {};
}

function normalizeIntlLocale(locale: string): AppContentLocale {
  return normalizeAppLocale(locale) ?? normalizeAppContentLocale(locale) ?? DEFAULT_APP_LOCALE;
}

/**
 * Messages for one locale. Server code calls this to hand the active catalog to
 * `I18nProvider`, so the browser downloads one locale instead of all of them.
 */
export function getAppMessages(locale: string = DEFAULT_APP_LOCALE): Record<string, string> {
  return getMessagesForLocale(normalizeIntlLocale(locale));
}

/** Makes `messages` available to `getIntlShape(locale)` in the browser. */
export function registerAppMessages(locale: string, messages: Record<string, string>): void {
  const normalizedLocale = normalizeIntlLocale(locale);
  if (normalizedLocale !== DEFAULT_APP_LOCALE) {
    registerLocaleCatalog(normalizedLocale, messages);
  }
}

export function getIntlShape(locale: string = DEFAULT_APP_LOCALE): IntlShape {
  const normalizedLocale = normalizeIntlLocale(locale);

  return createIntl(
    {
      locale: normalizedLocale,
      messages: getMessagesForLocale(normalizedLocale),
    },
    cache,
  );
}
