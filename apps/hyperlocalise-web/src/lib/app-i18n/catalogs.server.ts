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
 * Server build of `#app-i18n/catalogs`: every translated catalog, for server components,
 * route handlers and the server render of client components.
 *
 * Browsers resolve `./catalogs.browser.ts` instead (see `imports` in package.json), so these
 * JSON files never reach a client bundle.
 */
import daDKMessages from "../../../lang/da-DK.json";
import deDEMessages from "../../../lang/de-DE.json";
import esESMessages from "../../../lang/es-ES.json";
import filPHMessages from "../../../lang/fil-PH.json";
import frFRMessages from "../../../lang/fr-FR.json";
import itITMessages from "../../../lang/it-IT.json";
import jaJPMessages from "../../../lang/ja-JP.json";
import koKRMessages from "../../../lang/ko-KR.json";
import nlNLMessages from "../../../lang/nl-NL.json";
import ptBRMessages from "../../../lang/pt-BR.json";
import thTHMessages from "../../../lang/th-TH.json";
import viVNMessages from "../../../lang/vi-VN.json";
import zhCNMessages from "../../../lang/zh-CN.json";

import type { AppContentLocale } from "./locales";

type SourceCatalogEntry = {
  defaultMessage: string;
  description?: string;
};

type LocaleCatalog = Record<string, string | SourceCatalogEntry>;

function toMessages(catalog: LocaleCatalog): Record<string, string> {
  const messages: Record<string, string> = {};

  for (const [id, value] of Object.entries(catalog)) {
    messages[id] = typeof value === "string" ? value : value.defaultMessage;
  }

  return messages;
}

const translatedCatalogs: Partial<Record<AppContentLocale, Record<string, string>>> = {
  "zh-CN": toMessages(zhCNMessages as LocaleCatalog),
  "da-DK": toMessages(daDKMessages as LocaleCatalog),
  "nl-NL": toMessages(nlNLMessages as LocaleCatalog),
  "fil-PH": toMessages(filPHMessages as LocaleCatalog),
  "fr-FR": toMessages(frFRMessages as LocaleCatalog),
  "de-DE": toMessages(deDEMessages as LocaleCatalog),
  "it-IT": toMessages(itITMessages as LocaleCatalog),
  "ja-JP": toMessages(jaJPMessages as LocaleCatalog),
  "ko-KR": toMessages(koKRMessages as LocaleCatalog),
  "pt-BR": toMessages(ptBRMessages as LocaleCatalog),
  "es-ES": toMessages(esESMessages as LocaleCatalog),
  "th-TH": toMessages(thTHMessages as LocaleCatalog),
  "vi-VN": toMessages(viVNMessages as LocaleCatalog),
};

export function getLocaleCatalog(locale: AppContentLocale): Record<string, string> | undefined {
  return translatedCatalogs[locale];
}

/** No-op on the server: every catalog is already loaded. */
export function registerLocaleCatalog(
  _locale: AppContentLocale,
  _messages: Record<string, string>,
): void {}
