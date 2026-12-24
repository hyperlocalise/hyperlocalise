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
import { z } from "zod";

/** Curated locales for fast project setup; any valid BCP-47 tag is still accepted. */
export const COMMON_LOCALES = [
  "en",
  "en-US",
  "en-GB",
  "en-AU",
  "en-IN",
  "es-ES",
  "es-MX",
  "es-419",
  "es-AR",
  "fr-FR",
  "fr-CA",
  "de-DE",
  "it-IT",
  "pt-BR",
  "pt-PT",
  "ca",
  "nl-NL",
  "sv-SE",
  "da-DK",
  "nb-NO",
  "fi-FI",
  "et-EE",
  "lv-LV",
  "lt-LT",
  "pl-PL",
  "cs-CZ",
  "sk-SK",
  "hu-HU",
  "ro-RO",
  "bg-BG",
  "hr-HR",
  "sr-RS",
  "sr-Latn-RS",
  "sl-SI",
  "tr-TR",
  "az",
  "el-GR",
  "ru-RU",
  "uk-UA",
  "ar-SA",
  "he-IL",
  "fa-IR",
  "hi-IN",
  "bn-BD",
  "ta-IN",
  "te-IN",
  "id-ID",
  "ms-MY",
  "vi-VN",
  "th-TH",
  "fil-PH",
  "sw-KE",
  "ja-JP",
  "ko-KR",
  "zh-CN",
  "zh-TW",
  "zh-HK",
] as const;

export type CommonLocale = (typeof COMMON_LOCALES)[number];

export const maxProjectTargetLocales = 50;

const RTL_LANGUAGE_PREFIXES = new Set(["ar", "fa", "he", "ur", "ps", "sd", "yi"]);

type LabelFormatters = { language: Intl.DisplayNames; region: Intl.DisplayNames };

const labelFormatters = new Map<string, LabelFormatters | null>();

function labelFormattersFor(displayLocale: string): LabelFormatters | null {
  const cached = labelFormatters.get(displayLocale);
  if (cached !== undefined) {
    return cached;
  }
  let formatters: LabelFormatters | null = null;
  try {
    formatters = {
      language: new Intl.DisplayNames([displayLocale], {
        type: "language",
        languageDisplay: "standard",
      }),
      region: new Intl.DisplayNames([displayLocale], { type: "region" }),
    };
  } catch {
    // Without names, a label falls back to the code.
  }
  labelFormatters.set(displayLocale, formatters);
  return formatters;
}

/**
 * Canonicalizes a user or provider locale tag when the runtime accepts it.
 * Returns null for empty or invalid input.
 */
export function canonicalizeLocale(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) {
    return null;
  }

  if (typeof Intl === "undefined" || typeof Intl.getCanonicalLocales !== "function") {
    return trimmed;
  }

  try {
    const [canonical] = Intl.getCanonicalLocales(trimmed);
    return canonical ?? null;
  } catch {
    return null;
  }
}

export function isValidLocaleInput(input: string): boolean {
  return canonicalizeLocale(input) !== null;
}

const REGIONAL_INDICATOR_A = 0x1f1e6;

/** Languages of one country, although most people there speak another one too. */
const HOME_REGIONS: Record<string, string> = {
  be: "BY",
  ga: "IE",
  kk: "KZ",
  ky: "KG",
  lb: "LU",
  no: "NO",
};

/** Made-up regions for test languages, such as `en-XA`. They have no flag. */
const REGIONS_WITHOUT_FLAG = new Set(["XA", "XB", "XC", "ZZ"]);

/**
 * The country a language without a region belongs to, or null when no single country fits: Catalan
 * is not Spain, and Arabic and Traditional Chinese are at home in several places.
 */
function homeRegion(language: string): string | null {
  const parsed = new Intl.Locale(language);
  if (parsed.language === "ar" || (parsed.language === "zh" && parsed.script === "Hant")) {
    return null;
  }
  const home = HOME_REGIONS[parsed.language];
  if (home) {
    return home;
  }
  const region = parsed.maximize().region;
  if (!region) {
    return null;
  }
  const mainLanguage = new Intl.Locale(`und-${region}`).maximize().language;
  return mainLanguage === parsed.language ? region : null;
}

/**
 * Returns a flag emoji for a BCP-47 locale. Uses an explicit region when present, otherwise the
 * country the language belongs to (`vi` → VN). Null when there is no such country, as for `ar`,
 * `ca` and `es-419`. In the app, show it with `Language` from `components/ui/language`.
 */
export function getLocaleFlagEmoji(locale: string): string | null {
  const canonical = canonicalizeLocale(locale);
  if (!canonical) {
    return null;
  }

  try {
    const region = new Intl.Locale(canonical).region ?? homeRegion(canonical);
    if (!region || !/^[A-Z]{2}$/.test(region) || REGIONS_WITHOUT_FLAG.has(region)) {
      return null;
    }

    return String.fromCodePoint(
      REGIONAL_INDICATOR_A + region.charCodeAt(0) - 65,
      REGIONAL_INDICATOR_A + region.charCodeAt(1) - 65,
    );
  } catch {
    return null;
  }
}

/** The language part of a locale in capitals, such as "AR", for a tile where a flag would be. */
export function localeBadgeCode(locale: string) {
  const canonical = canonicalizeLocale(locale) ?? locale.trim();
  const language = canonical.split("-")[0] ?? canonical;
  return language.slice(0, 3).toUpperCase();
}

/**
 * A language's name, in English unless `displayLocale` says otherwise. In the app, use
 * `formatLocaleDisplayName`, which follows the app's language.
 */
export function getLocaleLabel(locale: string, displayLocale = "en"): string {
  const canonical = canonicalizeLocale(locale) ?? locale;
  const formatters = labelFormattersFor(displayLocale);

  try {
    const parsed = new Intl.Locale(canonical);
    // Traditional and Simplified Chinese are both "Chinese" without their script.
    if (parsed.script) {
      return formatters?.language.of(canonical) ?? canonical;
    }

    const languageLabel = formatters?.language.of(parsed.language) ?? parsed.language;
    const region = parsed.region;

    if (region) {
      const regionLabel = formatters?.region.of(region) ?? region;
      return `${languageLabel} (${regionLabel})`;
    }

    return languageLabel;
  } catch {
    return canonical;
  }
}

export function isRtlLocale(locale: string): boolean {
  const canonical = canonicalizeLocale(locale);
  if (!canonical) {
    return false;
  }

  try {
    const parsed = new Intl.Locale(canonical);
    if (parsed.getTextInfo) {
      return parsed.getTextInfo().direction === "rtl";
    }
  } catch {
    // Fall through to language-prefix heuristic.
  }

  const language = canonical.split("-")[0]?.toLowerCase();
  return language ? RTL_LANGUAGE_PREFIXES.has(language) : false;
}

/** The `dir` for content written in a locale. */
export function localeDirection(locale: string): "ltr" | "rtl" {
  return isRtlLocale(locale) ? "rtl" : "ltr";
}

export function normalizeTargetLocales(
  locales: string[],
  options?: { max?: number },
): string[] | null {
  const max = options?.max ?? maxProjectTargetLocales;
  const normalized: string[] = [];
  const seen = new Set<string>();

  for (const raw of locales) {
    const canonical = canonicalizeLocale(raw);
    if (!canonical) {
      return null;
    }

    const key = canonical.toLowerCase();
    if (seen.has(key)) {
      continue;
    }

    seen.add(key);
    normalized.push(canonical);

    if (normalized.length > max) {
      return null;
    }
  }

  return normalized;
}

export function normalizeProjectLocales(input: {
  sourceLocale: string;
  targetLocales: string[];
  maxTargets?: number;
}):
  | { sourceLocale: string; targetLocales: string[] }
  | { error: "invalid_source_locale" | "invalid_target_locales" | "source_in_targets" } {
  const sourceLocale = canonicalizeLocale(input.sourceLocale);
  if (!sourceLocale) {
    return { error: "invalid_source_locale" };
  }

  const targetLocales = normalizeTargetLocales(input.targetLocales, {
    max: input.maxTargets ?? maxProjectTargetLocales,
  });
  if (!targetLocales || targetLocales.length === 0) {
    return { error: "invalid_target_locales" };
  }

  if (targetLocales.some((locale) => locale.toLowerCase() === sourceLocale.toLowerCase())) {
    return { error: "source_in_targets" };
  }

  return { sourceLocale, targetLocales };
}

export type ProjectLocalePatchError =
  | "invalid_source_locale"
  | "invalid_target_locales"
  | "source_in_targets";

/**
 * Normalizes a partial project locale PATCH without fabricating empty fallbacks.
 * Cross-field checks run only when both source and targets are configured after merge.
 */
export function normalizeProjectLocalePatch(input: {
  existingSourceLocale: string | null;
  existingTargetLocales: string[];
  sourceLocale?: string;
  targetLocales?: string[];
  maxTargets?: number;
}): { sourceLocale?: string; targetLocales?: string[] } | { error: ProjectLocalePatchError } {
  const patchingSource = input.sourceLocale !== undefined;
  const patchingTargets = input.targetLocales !== undefined;

  if (patchingSource && patchingTargets) {
    const full = normalizeProjectLocales({
      sourceLocale: input.sourceLocale!,
      targetLocales: input.targetLocales!,
      maxTargets: input.maxTargets,
    });
    if ("error" in full) {
      return { error: full.error };
    }
    return {
      sourceLocale: full.sourceLocale,
      targetLocales: full.targetLocales,
    };
  }

  let resolvedSource = input.existingSourceLocale;
  let resolvedTargets = input.existingTargetLocales;
  const updates: { sourceLocale?: string; targetLocales?: string[] } = {};

  if (patchingSource) {
    const canonical = canonicalizeLocale(input.sourceLocale!);
    if (!canonical) {
      return { error: "invalid_source_locale" };
    }
    resolvedSource = canonical;
    updates.sourceLocale = canonical;
  }

  if (patchingTargets) {
    const normalized = normalizeTargetLocales(input.targetLocales!, {
      max: input.maxTargets ?? maxProjectTargetLocales,
    });
    if (!normalized || normalized.length === 0) {
      return { error: "invalid_target_locales" };
    }
    resolvedTargets = normalized;
    updates.targetLocales = normalized;
  }

  if (resolvedSource && resolvedTargets.length > 0) {
    if (resolvedTargets.some((locale) => locale.toLowerCase() === resolvedSource!.toLowerCase())) {
      return { error: "source_in_targets" };
    }
  }

  return updates;
}

export const localeInputSchema = z
  .string()
  .trim()
  .min(1)
  .max(50)
  .refine((value) => isValidLocaleInput(value), {
    message: "invalid locale format (e.g. en, en-US, fr-FR, zh-Hant-TW)",
  })
  .transform((value) => canonicalizeLocale(value) as string);

export const projectTargetLocalesSchema = z
  .array(localeInputSchema)
  .min(1, "at least one target locale is required")
  .max(maxProjectTargetLocales)
  .transform((locales) => normalizeTargetLocales(locales) as string[]);
