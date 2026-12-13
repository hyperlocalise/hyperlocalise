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

/** Most locales a project's code mapping can hold. */
export const MAX_LOCALE_CODE_MAPPING_ENTRIES = 200;

/** Path-safe characters, never `.` alone and never `..`, so a code cannot climb out of a folder. */
const EXPORT_LOCALE_CODE_PATTERN = /^(?!\.$)(?!.*\.\.)[A-Za-z0-9_+.-]{1,64}$/;

/**
 * A project's export codes by project locale, such as `{ "pt-BR": "pt_BR" }`. Downloads,
 * builds, the CLI and OTA name files and folders by the mapped code.
 */
export const localeCodeMappingSchema = z
  .record(z.string().trim().min(1).max(64), z.string().trim().regex(EXPORT_LOCALE_CODE_PATTERN))
  .refine((value) => Object.keys(value).length <= MAX_LOCALE_CODE_MAPPING_ENTRIES, {
    message: `At most ${MAX_LOCALE_CODE_MAPPING_ENTRIES} locales can be mapped.`,
  })
  .refine(
    (value) => {
      const codes = Object.values(value).map(canonicalKey);
      return new Set(codes).size === codes.length;
    },
    { message: "Two locales cannot share an export code." },
  );

export type LocaleCodeMapping = z.infer<typeof localeCodeMappingSchema>;

/** Reads a stored mapping, dropping anything that is not a valid entry. */
export function normalizeLocaleCodeMapping(value: unknown): LocaleCodeMapping {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return {};
  }
  const mapping: LocaleCodeMapping = {};
  for (const [locale, code] of Object.entries(value as Record<string, unknown>)) {
    if (locale.trim() && typeof code === "string" && EXPORT_LOCALE_CODE_PATTERN.test(code.trim())) {
      mapping[locale.trim()] = code.trim();
    }
  }
  return mapping;
}

/** The code a locale is exported as: its mapped code, else the locale itself. */
export function exportLocaleCode(
  locale: string,
  mapping: LocaleCodeMapping | null | undefined,
): string {
  const mapped = mapping?.[locale];
  if (mapped) {
    return mapped;
  }
  // A mapping written with another spelling (`pt_br`) still applies.
  const wanted = canonicalKey(locale);
  for (const [key, code] of Object.entries(mapping ?? {})) {
    if (canonicalKey(key) === wanted) {
      return code;
    }
  }
  return locale;
}

function canonicalKey(locale: string) {
  return locale.trim().replace(/_/g, "-").toLowerCase();
}

function subtags(locale: string): string[] {
  return locale
    .trim()
    .split(/[-_]/)
    .filter((part) => part.length > 0);
}

/** `en` → `en`, `pt-BR` → `pt-rBR`, `zh-Hans` → `b+zh+Hans`, `es-419` → `b+es+419`. */
export function androidLocaleCode(locale: string): string {
  const parts = subtags(locale);
  if (parts.length === 0) {
    return locale;
  }
  const language = parts[0]!.toLowerCase();
  if (parts.length === 1) {
    return language;
  }
  if (parts.length === 2 && /^[A-Za-z]{2}$/.test(parts[1]!)) {
    return `${language}-r${parts[1]!.toUpperCase()}`;
  }
  return ["b", language, ...parts.slice(1)].join("+");
}

const IOS_CHINESE_CODES: Readonly<Record<string, string>> = {
  "zh-cn": "zh-Hans",
  "zh-sg": "zh-Hans",
  "zh-tw": "zh-Hant",
  "zh-hk": "zh-Hant-HK",
  "zh-mo": "zh-Hant-MO",
};

/** The `.lproj` name Apple platforms use: BCP-47, Chinese by script (`zh-CN` → `zh-Hans`). */
export function iosLocaleCode(locale: string): string {
  const hyphenated = subtags(locale).join("-");
  return IOS_CHINESE_CODES[hyphenated.toLowerCase()] ?? hyphenated;
}

/** The language alone: `pt-BR` → `pt`. */
export function twoLetterLocaleCode(locale: string): string {
  return (subtags(locale)[0] ?? locale).toLowerCase();
}

/** `pt-BR` → `pt_BR`. */
export function underscoreLocaleCode(locale: string): string {
  return subtags(locale).join("_");
}

/** The default layout of a build archive: one folder per locale. */
export const DEFAULT_BUILD_PATH_TEMPLATE = "{{target}}/{{sourcePath}}";

/**
 * Resolves a path template for one file in one locale. Tokens: `{{target}}` and `[locale]`
 * (the mapped code), `{{androidCode}}`, `{{iosCode}}`, `{{twoLetterCode}}`,
 * `{{underscoreLocale}}` (from the project locale), `{{sourcePath}}`, `{{sourceDir}}`,
 * `{{sourceName}}` and `{{sourceExt}}`.
 */
export function resolveExportPathTemplate(input: {
  template: string;
  sourcePath: string;
  locale: string;
  mapping?: LocaleCodeMapping | null;
}): string {
  const sourcePath = input.sourcePath.replace(/\\/g, "/").replace(/^\/+/, "");
  const slash = sourcePath.lastIndexOf("/");
  const sourceDir = slash >= 0 ? sourcePath.slice(0, slash) : "";
  const fileName = slash >= 0 ? sourcePath.slice(slash + 1) : sourcePath;
  const dot = fileName.lastIndexOf(".");
  const sourceName = dot > 0 ? fileName.slice(0, dot) : fileName;
  const sourceExt = dot > 0 ? fileName.slice(dot) : "";
  const target = exportLocaleCode(input.locale, input.mapping);

  const tokens: Record<string, string> = {
    "{{target}}": target,
    "[locale]": target,
    "{{androidCode}}": androidLocaleCode(input.locale),
    "{{iosCode}}": iosLocaleCode(input.locale),
    "{{twoLetterCode}}": twoLetterLocaleCode(input.locale),
    "{{underscoreLocale}}": underscoreLocaleCode(input.locale),
    "{{sourcePath}}": sourcePath,
    "{{sourceDir}}": sourceDir,
    "{{sourceName}}": sourceName,
    "{{sourceExt}}": sourceExt,
  };
  let resolved = input.template;
  for (const [token, value] of Object.entries(tokens)) {
    resolved = resolved.split(token).join(value);
  }
  // No empty segments, no leading slash, and nothing that climbs out of the archive.
  return resolved
    .replace(/\\/g, "/")
    .split("/")
    .filter((segment) => segment.length > 0 && segment !== "." && segment !== "..")
    .join("/");
}
