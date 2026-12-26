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
import type { UxAuditMarket } from "@/packages/ux-audits/checking-markets/ux-audit";

/** Every inhabited country and territory with its own ISO 3166-1 code. */
const COUNTRIES = (
  "AD AE AF AG AI AL AM AO AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT " +
  "BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH " +
  "ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GT GU GW GY HK HN HR HT HU " +
  "ID IE IL IM IN IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT " +
  "LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI " +
  "NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE " +
  "SG SH SI SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG " +
  "US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW"
).split(" ");

/** Countries where websites speak more than the most likely language, or another one first. */
const LANGUAGES: Record<string, readonly string[]> = {
  AE: ["ar", "en"],
  BE: ["nl", "fr"],
  CA: ["en", "fr"],
  CH: ["de", "fr", "it"],
  HK: ["zh", "en"],
  IN: ["en", "hi"],
  KE: ["en", "sw"],
  LU: ["fr", "de"],
  MO: ["zh", "pt"],
  MY: ["ms", "en"],
  PH: ["en", "fil"],
  PK: ["ur", "en"],
  SG: ["en", "zh"],
};

function languagesOf(country: string): readonly string[] {
  return LANGUAGES[country] ?? [new Intl.Locale(`und-${country}`).maximize().language];
}

/** The language a visitor from the country asks for, such as `ja-JP`. */
export function uxAuditLocaleOf(country: string) {
  return `${languagesOf(country)[0]}-${country}`;
}

/** A country as a market, named in the reader's language. */
export function uxAuditMarketOf(country: string, names: Intl.DisplayNames): UxAuditMarket {
  return { id: country, name: names.of(country) ?? country, languages: languagesOf(country) };
}

/** Every market people can choose, in the order of their own language. */
export function uxAuditMarkets(readerLocale: string): UxAuditMarket[] {
  const names = new Intl.DisplayNames([readerLocale], { type: "region" });
  return COUNTRIES.map((country) => uxAuditMarketOf(country, names)).toSorted((a, b) =>
    a.name.localeCompare(b.name, readerLocale),
  );
}
