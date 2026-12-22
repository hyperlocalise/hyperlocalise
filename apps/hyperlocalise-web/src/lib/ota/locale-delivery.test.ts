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
import { describe, expect, it } from "vite-plus/test";

import { resolveLocale } from "../../../../ota-js/src/locale";

import {
  buildOtaLanguageMapping,
  checkOtaLocaleAlias,
  releaseLocales,
  resolveOtaLocale,
  setManifestLocaleEnabled,
} from "./locale-delivery";

const LOCALES = ["fr-FR", "es-ES", "pt-BR", "ja-JP"];

function manifest(languages: string[], language_mapping: Record<string, string> = {}) {
  return {
    schema_version: 1 as const,
    format: "json" as const,
    files: ["/messages.json"],
    languages,
    language_mapping,
    timestamp: 1,
    content: Object.fromEntries(
      LOCALES.map((locale) => [locale, [`/content/${locale}/messages.json`]]),
    ),
  };
}

describe("buildOtaLanguageMapping", () => {
  it("puts the distribution's rules before project export codes", () => {
    expect(
      buildOtaLanguageMapping({
        locales: LOCALES,
        exportCodes: { "es-ES": "es_419", "fr-FR": "fr", "de-DE": "de" },
        aliases: { "es-419": "pt-BR" },
      }),
    ).toEqual({ es_419: "pt-BR", "es-419": "pt-BR", fr: "fr-FR" });
  });

  it("leaves out a rule whose locale is not in the release", () => {
    expect(buildOtaLanguageMapping({ locales: LOCALES, aliases: { "de-AT": "de-DE" } })).toEqual(
      {},
    );
  });
});

describe("setManifestLocaleEnabled", () => {
  it("keeps the files of a locale that is off and puts it back in its place", () => {
    const off = setManifestLocaleEnabled(manifest(LOCALES), "es-ES", false, LOCALES);
    expect(off.languages).toEqual(["fr-FR", "pt-BR", "ja-JP"]);
    expect(off.content).toEqual(manifest(LOCALES).content);
    expect(releaseLocales(off).sort()).toEqual([...LOCALES].sort());
    expect(setManifestLocaleEnabled(off, "es-ES", true, LOCALES).languages).toEqual(LOCALES);
  });
});

describe("checkOtaLocaleAlias", () => {
  const check = (alias: string, target = "fr-FR") =>
    checkOtaLocaleAlias({ alias, target, locales: LOCALES, aliases: { "fr-CA": "fr-FR" } });

  it("finds a duplicate that differs only in case or separator", () => {
    expect(check("FR_ca")).toEqual({ code: "duplicate_alias", alias: "fr-CA" });
  });

  it("rejects bad codes, unknown targets and rules that change nothing", () => {
    expect(check("not a locale")).toEqual({ code: "invalid_alias" });
    expect(check("de-AT", "de-DE")).toEqual({ code: "invalid_alias_target" });
    expect(check("fr_fr")).toEqual({ code: "alias_matches_target" });
    expect(check("wo")).toBeNull();
  });
});

describe("resolveOtaLocale", () => {
  it("skips a rule whose locale is off", () => {
    const mapping = { "ja-Latn": "ja-JP", ain: "ja-JP" };
    expect(resolveOtaLocale(manifest(LOCALES, mapping), "ain")).toEqual({
      mapping: { target: "ja-JP", isEnabled: true },
      step: "mapping",
      locale: "ja-JP",
    });
    const off = manifest(["fr-FR", "es-ES"], mapping);
    expect(resolveOtaLocale(off, "ain")).toEqual({
      mapping: { target: "ja-JP", isEnabled: false },
      step: "bundled",
      locale: null,
    });
  });

  it("agrees with the JavaScript SDK", () => {
    const manifests = [
      manifest(LOCALES),
      manifest(["fr-CA", "fr-FR", "fr"]),
      manifest(["fr-CA", "fr-FR"], { "fr-BE": "fr-CA", wo: "de-DE" }),
      manifest(["es-MX", "es-AR"], { "es-419": "es-AR", es_419: "es-AR" }),
      manifest(["ja-JP"], { ain: "ja-JP" }),
    ];
    const requests = ["fr", "fr_ca", "fr-BE", "FR-be", "es", "es_419", "wo", "ain", "ja", "de-DE"];
    for (const candidate of manifests) {
      for (const request of requests) {
        expect(resolveOtaLocale(candidate, request).locale ?? undefined).toBe(
          resolveLocale(candidate, request),
        );
      }
    }
  });
});
