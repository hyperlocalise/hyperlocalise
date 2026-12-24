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
import type { OtaManifestSnapshot } from "@/lib/database/schema/ota";

/** Most mapping rules one distribution can have. */
export const OTA_MAX_LOCALE_ALIASES = 200;
export const OTA_MAX_DISPLAY_NAME_LENGTH = 80;

const LOCALE_ALIAS_PATTERN = /^[A-Za-z0-9]{1,8}(?:[-_][A-Za-z0-9]{1,8}){0,7}$/;

/** How the SDKs compare locales: ignoring case and `_` against `-`. */
export function normalizeOtaLocale(locale: string): string {
  return locale.trim().replaceAll("_", "-").toLowerCase();
}

const TRADITIONAL_CHINESE_REGIONS = new Set(["tw", "hk", "mo"]);

function localeParts(locale: string) {
  const tag = normalizeOtaLocale(locale);
  const [first = "", ...rest] = tag.split("-");
  // Norwegian Bokmål is written as both `nb` and `no`.
  const language = first === "nb" ? "no" : first;
  const region = rest.find((part) => /^(?:[a-z]{2}|\d{3})$/.test(part)) ?? "";
  let script = rest.find((part) => /^[a-z]{4}$/.test(part)) ?? "";
  if (!script && language === "zh") {
    script = TRADITIONAL_CHINESE_REGIONS.has(region) ? "hant" : "hans";
  }
  return { tag, language, script, region };
}

/**
 * Every locale a release carries, in the manifest's order, turned off or not. `languages` alone
 * lists only what apps may load; `content` still lists the files of the others.
 */
export function releaseLocales(manifest: {
  languages: readonly string[];
  content?: OtaManifestSnapshot["content"];
}): string[] {
  return [...new Set([...manifest.languages, ...Object.keys(manifest.content ?? {})])];
}

/** The manifest with `disabled` locales left out of what apps may load. Their files stay listed. */
export function withEnabledLocales(
  manifest: OtaManifestSnapshot,
  disabled: readonly string[],
): OtaManifestSnapshot {
  return disabled.length === 0
    ? manifest
    : {
        ...manifest,
        languages: manifest.languages.filter((locale) => !disabled.includes(locale)),
      };
}

/**
 * Turns one locale on or off in a published manifest. A locale that comes back takes its place in
 * `order` again, since the SDKs fall back to the first locale of the same language.
 */
export function setManifestLocaleEnabled(
  manifest: OtaManifestSnapshot,
  locale: string,
  enabled: boolean,
  order: readonly string[],
): OtaManifestSnapshot {
  const languages = manifest.languages.filter((value) => value !== locale);
  if (enabled) {
    const position = order.indexOf(locale);
    const next =
      position < 0 ? -1 : languages.findIndex((value) => order.indexOf(value) > position);
    languages.splice(next < 0 ? languages.length : next, 0, locale);
  }
  return { ...manifest, languages };
}

/**
 * The manifest's `language_mapping`: app locale to a locale of the release. Project export codes
 * come first, and the distribution's own rules replace any that name the same app locale. The
 * SDKs look the app locale up as written, so each rule is listed with `-` and with `_`.
 */
export function buildOtaLanguageMapping(input: {
  locales: readonly string[];
  /** Locale → the code the project exports it as. */
  exportCodes?: Readonly<Record<string, string>>;
  /** App locale → locale. */
  aliases?: Readonly<Record<string, string>>;
}): Record<string, string> {
  const mapping = new Map<string, string>();
  for (const [locale, code] of Object.entries(input.exportCodes ?? {})) {
    if (input.locales.includes(locale) && code !== locale) {
      mapping.set(code, locale);
    }
  }
  for (const [alias, target] of Object.entries(input.aliases ?? {})) {
    if (!input.locales.includes(target)) {
      continue;
    }
    const wanted = normalizeOtaLocale(alias);
    for (const code of mapping.keys()) {
      if (normalizeOtaLocale(code) === wanted) {
        mapping.set(code, target);
      }
    }
    for (const spelling of [alias, alias.replaceAll("_", "-"), alias.replaceAll("-", "_")]) {
      mapping.set(spelling, target);
    }
  }
  return Object.fromEntries(mapping);
}

export function sameLanguageMapping(
  left: Readonly<Record<string, string>>,
  right: Readonly<Record<string, string>>,
): boolean {
  const keys = Object.keys(left);
  return keys.length === Object.keys(right).length && keys.every((key) => left[key] === right[key]);
}

export type OtaLocaleAliasError =
  | { code: "invalid_alias" }
  | { code: "invalid_alias_target" }
  /** The SDKs already match these two. */
  | { code: "alias_matches_target" }
  | { code: "duplicate_alias"; alias: string }
  | { code: "too_many_aliases" };

/** Why a rule cannot be saved, or null. `aliases` leaves out the rule being replaced. */
export function checkOtaLocaleAlias(input: {
  alias: string;
  target: string;
  locales: readonly string[];
  aliases: Readonly<Record<string, string>>;
}): OtaLocaleAliasError | null {
  if (!LOCALE_ALIAS_PATTERN.test(input.alias)) {
    return { code: "invalid_alias" };
  }
  const wanted = normalizeOtaLocale(input.alias);
  const existing = Object.keys(input.aliases);
  const duplicate = existing.find((alias) => normalizeOtaLocale(alias) === wanted);
  if (duplicate !== undefined) {
    return { code: "duplicate_alias", alias: duplicate };
  }
  if (!input.locales.includes(input.target)) {
    return { code: "invalid_alias_target" };
  }
  if (wanted === normalizeOtaLocale(input.target)) {
    return { code: "alias_matches_target" };
  }
  return existing.length >= OTA_MAX_LOCALE_ALIASES ? { code: "too_many_aliases" } : null;
}

export type OtaLocaleResolution = {
  /** The rule that names the requested locale, and whether apps may load its target. */
  mapping: { target: string; isEnabled: boolean } | null;
  /** What decided the result; `bundled` is the app's own strings. */
  step: "mapping" | "exact" | "language" | "bundled";
  locale: string | null;
};

/**
 * Which locale an app gets for `requested`, and why. Follows `resolveLocale` in
 * `apps/ota-js/src/locale.ts` step by step; change both together.
 */
export function resolveOtaLocale(
  manifest: Pick<OtaManifestSnapshot, "languages" | "language_mapping">,
  requested: string,
): OtaLocaleResolution {
  const { languages } = manifest;
  const target = Object.hasOwn(manifest.language_mapping, requested)
    ? manifest.language_mapping[requested]
    : undefined;
  const mapping = target ? { target, isEnabled: languages.includes(target) } : null;
  if (mapping?.isEnabled) {
    return { mapping, step: "mapping", locale: mapping.target };
  }

  const wanted = localeParts(requested);
  const candidates = languages.map((locale) => ({ locale, ...localeParts(locale) }));
  const exact = candidates.find((candidate) => candidate.tag === wanted.tag);
  if (exact) {
    return { mapping, step: "exact", locale: exact.locale };
  }

  const sameLanguage = candidates.filter((candidate) => candidate.language === wanted.language);
  const sameScript = sameLanguage.filter((candidate) => candidate.script === wanted.script);
  const closest = sameScript.length > 0 ? sameScript : sameLanguage;
  const locale = (
    closest.find((candidate) => wanted.region !== "" && candidate.region === wanted.region) ??
    closest.find((candidate) => !candidate.tag.includes("-")) ??
    closest.find((candidate) => candidate.region === candidate.language) ??
    closest[0]
  )?.locale;
  return locale
    ? { mapping, step: "language", locale }
    : { mapping, step: "bundled", locale: null };
}
