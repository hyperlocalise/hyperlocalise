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
import { useMemo } from "react";
import { IntlProvider } from "react-intl";

import { getIntlShape, registerAppMessages } from "@/lib/app-i18n/intl";
import { DEFAULT_APP_LOCALE, type AppLocale } from "@/lib/app-i18n/locales";

type I18nProviderProps = {
  locale: AppLocale;
  /**
   * The active locale's catalog, from `getAppMessages(locale)` on the server. The browser
   * bundle carries no catalog, so without it client components render the source copy.
   */
  messages?: Record<string, string>;
  children: React.ReactNode;
};

export function I18nProvider({ locale, messages, children }: I18nProviderProps) {
  if (messages) {
    // Before children render, so `getIntlShape(locale)` in client components finds it.
    registerAppMessages(locale, messages);
  }

  const resolvedMessages = useMemo(
    () => messages ?? getIntlShape(locale).messages,
    [locale, messages],
  );

  return (
    <IntlProvider locale={locale} defaultLocale={DEFAULT_APP_LOCALE} messages={resolvedMessages}>
      {children}
    </IntlProvider>
  );
}
