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
/**
 * Browser build of `#app-i18n/catalogs`. It bundles no catalog: `I18nProvider` registers the
 * active locale's messages, which the server passes down, before its children render.
 */
import type { AppContentLocale } from "./locales";

const registeredCatalogs: Partial<Record<AppContentLocale, Record<string, string>>> = {};

export function getLocaleCatalog(locale: AppContentLocale): Record<string, string> | undefined {
  return registeredCatalogs[locale];
}

export function registerLocaleCatalog(
  locale: AppContentLocale,
  messages: Record<string, string>,
): void {
  registeredCatalogs[locale] = messages;
}
