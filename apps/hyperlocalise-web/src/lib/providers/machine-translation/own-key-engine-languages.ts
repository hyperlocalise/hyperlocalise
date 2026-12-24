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
import type { OwnKeyMachineTranslationProvider } from "@/lib/providers/shared/model-preferences";

/*
 * The codes DeepL and Google Translate use for a locale. Keep them the same as
 * `internal/mt/deepl.go` and `internal/mt/google.go`, which translate files: a string and a file
 * must come back in the same variant.
 */

/** The languages an engine lists for a key, in its own codes. */
export type EngineLanguages = { sources: readonly string[]; targets: readonly string[] };

/** DeepL's targets for one region or script of a language. */
const DEEPL_TARGET_VARIANTS: ReadonlySet<string> = new Set([
  "EN-US",
  "EN-GB",
  "PT-BR",
  "PT-PT",
  "DE-DE",
  "DE-CH",
  "FR-FR",
  "FR-CA",
  "ES-419",
  "ZH-HANS",
  "ZH-HANT",
]);

/**
 * Google's codes for one region or script. Its plain code is the usual variant: `pt` is Brazilian
 * and `fr` is the French of France. See https://cloud.google.com/translate/docs/languages.
 */
const GOOGLE_VARIANTS: ReadonlySet<string> = new Set([
  "pt-PT",
  "fr-CA",
  "pa-Arab",
  "ms-Arab",
  "mni-Mtei",
]);

/** Codes in use that name the same language as one Google lists. */
const GOOGLE_LANGUAGE_ALIASES: Record<string, string> = { nb: "no" };

function parseLocale(locale: string): Intl.Locale | null {
  try {
    return new Intl.Locale(locale.replaceAll("_", "-"));
  } catch {
    return null;
  }
}

function deeplCode(locale: Intl.Locale, side: "source" | "target"): string {
  const language = locale.language.toUpperCase();
  if (side === "source") return language;
  for (const part of [locale.script, locale.region]) {
    const variant = part && `${language}-${part.toUpperCase()}`;
    if (variant && DEEPL_TARGET_VARIANTS.has(variant)) return variant;
  }
  // DeepL has Traditional Chinese by script only, so a region says which script is meant.
  if (language === "ZH" && locale.maximize().script === "Hant") return "ZH-HANT";
  return language;
}

function googleCode(locale: Intl.Locale): string {
  const { language, script, region } = locale;
  if (language === "zh") return locale.maximize().script === "Hant" ? "zh-TW" : "zh-CN";
  for (const part of [script, region]) {
    const variant = part && `${language}-${part}`;
    if (variant && GOOGLE_VARIANTS.has(variant)) return variant;
  }
  return GOOGLE_LANGUAGE_ALIASES[language] ?? language;
}

/**
 * Whether CLIs up to 1.20 ask an engine for another variant of a target language than the locale
 * names: `pt-PT` came back as Brazilian Portuguese, and `zh-TW` in Simplified Chinese.
 */
export function olderCliMixesUpVariant(
  provider: OwnKeyMachineTranslationProvider,
  locale: string,
): boolean {
  const parsed = parseLocale(locale);
  if (!parsed) return false;
  if (provider === "google_translate") return GOOGLE_VARIANTS.has(googleCode(parsed));
  return !parsed.script && deeplCode(parsed, "target") === "ZH-HANT";
}

/**
 * The code to send an engine for a locale, or null when it does not translate it. Without the
 * list, the engine decides on each request.
 */
export function engineLanguageFor(
  provider: OwnKeyMachineTranslationProvider,
  locale: string,
  side: "source" | "target",
  listed: EngineLanguages | null,
): string | null {
  const parsed = parseLocale(locale);
  if (!parsed) return null;
  const code = provider === "deepl" ? deeplCode(parsed, side) : googleCode(parsed);
  if (!listed) return code;
  const wanted = code.toLowerCase();
  const known = (side === "source" ? listed.sources : listed.targets).some((item) => {
    const candidate = item.toLowerCase();
    if (candidate === wanted) return true;
    // DeepL takes `EN` and `EN-US`, `FR` and `FR-FR`, whichever of the two it lists.
    return (
      provider === "deepl" &&
      (candidate.startsWith(`${wanted}-`) || wanted.startsWith(`${candidate}-`))
    );
  });
  return known ? code : null;
}
