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

import { resolveSourcePath } from "@/lib/i18n/i18n-pathresolver";

const SUPPORTED_LOCALISATION_EXTENSIONS = [".json", ".jsonc", ".arb"] as const;

/** `{{target}}`, `{{localeDir}}` and the CLI's other tokens, and `[locale]`. */
const LOCALE_TOKEN = /\{\{\w+\}\}|\[locale\]/g;

/** Paths and globs of files. Those read from a config hold no locale tokens. */
export type I18nBucketFilePatterns = {
  sourcePatterns: string[];
  targetPatterns: string[];
};

type BucketFileEntry = {
  from?: string;
  to?: string;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/** A pattern of the files of every locale. */
function localeTokensToGlob(pattern: string): string {
  return pattern.replace(LOCALE_TOKEN, "*");
}

function collectBucketFilePatterns(
  buckets: unknown,
  sourceLocale: string | null,
): I18nBucketFilePatterns {
  const sourcePatterns = new Set<string>();
  const targetPatterns = new Set<string>();

  if (!isRecord(buckets)) {
    return { sourcePatterns: [], targetPatterns: [] };
  }

  for (const bucket of Object.values(buckets)) {
    if (!isRecord(bucket)) {
      continue;
    }

    const files = bucket.files;
    if (!Array.isArray(files)) {
      continue;
    }

    for (const file of files) {
      if (!isRecord(file)) {
        continue;
      }

      const entry = file as BucketFileEntry;
      if (typeof entry.from === "string" && entry.from.trim().length > 0) {
        const pattern = entry.from.trim();
        sourcePatterns.add(sourceLocale ? resolveSourcePath(pattern, sourceLocale) : pattern);
      }
      if (typeof entry.to === "string" && entry.to.trim().length > 0) {
        targetPatterns.add(localeTokensToGlob(entry.to.trim()));
      }
    }
  }

  return {
    sourcePatterns: [...sourcePatterns],
    targetPatterns: [...targetPatterns],
  };
}

export function extractI18nBucketFilePatternsFromConfigJson(
  configJson: Record<string, unknown>,
): I18nBucketFilePatterns {
  const source = isRecord(configJson.locales) ? configJson.locales.source : null;
  const sourceLocale = typeof source === "string" ? source.trim() : "";
  return collectBucketFilePatterns(configJson.buckets, sourceLocale || null);
}

function globPatternToRegExp(pattern: string): RegExp {
  let regexSource = "^";

  for (let index = 0; index < pattern.length; index++) {
    const character = pattern[index];

    if (character === "*" && pattern[index + 1] === "*") {
      regexSource += ".*";
      index += 1;
      continue;
    }

    if (character === "*") {
      regexSource += "[^/]*";
      continue;
    }

    if (character === "?") {
      regexSource += "[^/]";
      continue;
    }

    if (/[.+^${}()|[\]\\]/.test(character)) {
      regexSource += `\\${character}`;
      continue;
    }

    regexSource += character;
  }

  regexSource += "$";
  return new RegExp(regexSource);
}

export function pathMatchesPattern(path: string, pattern: string): boolean {
  const normalizedPath = path.replaceAll("\\", "/");
  const normalizedPattern = pattern.replaceAll("\\", "/");
  return globPatternToRegExp(normalizedPattern).test(normalizedPath);
}

export function pathMatchesLocalisationPatterns(
  path: string,
  patterns: I18nBucketFilePatterns,
): boolean {
  const normalizedPath = path.replaceAll("\\", "/");
  const extension = normalizedPath.slice(normalizedPath.lastIndexOf(".")).toLowerCase();

  if (
    !SUPPORTED_LOCALISATION_EXTENSIONS.includes(
      extension as (typeof SUPPORTED_LOCALISATION_EXTENSIONS)[number],
    )
  ) {
    return false;
  }

  const allPatterns = [...patterns.sourcePatterns, ...patterns.targetPatterns];
  if (allPatterns.length === 0) {
    return SUPPORTED_LOCALISATION_EXTENSIONS.some((suffix) => normalizedPath.endsWith(suffix));
  }

  return allPatterns.some(
    (pattern) =>
      pathMatchesPattern(normalizedPath, pattern) ||
      pathMatchesPattern(normalizedPath, localeTokensToGlob(pattern)),
  );
}

export function filterPathsToSourceScope(
  paths: string[],
  patterns: I18nBucketFilePatterns,
): string[] {
  return filterPathsToLocalisationScope(paths, {
    sourcePatterns: patterns.sourcePatterns,
    targetPatterns: [],
  });
}

export function filterPathsToLocalisationScope(
  paths: string[],
  patterns: I18nBucketFilePatterns,
): string[] {
  const unique = new Set<string>();

  for (const path of paths) {
    const trimmed = path.trim();
    if (!trimmed) {
      continue;
    }
    if (pathMatchesLocalisationPatterns(trimmed, patterns)) {
      unique.add(trimmed.replaceAll("\\", "/"));
    }
  }

  return [...unique].sort();
}

export function mergeI18nBucketFilePatterns(
  left: I18nBucketFilePatterns,
  right: I18nBucketFilePatterns,
): I18nBucketFilePatterns {
  return {
    sourcePatterns: [...new Set([...left.sourcePatterns, ...right.sourcePatterns])],
    targetPatterns: [...new Set([...left.targetPatterns, ...right.targetPatterns])],
  };
}
