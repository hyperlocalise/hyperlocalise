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
 * Pseudo-translations are source text changed to test layouts. The region of the pseudo-locale
 * says how: the four of our package `pseudolocalise`. go-svc changes the text
 * (`internal/i18n/pseudo`), as the CLI does.
 */
export const PSEUDO_LOCALE_REGIONS = ["XA", "XB", "XC", "XD"] as const;

export type PseudoLocaleRegion = (typeof PSEUDO_LOCALE_REGIONS)[number];

/** Accents, longer text and marks at both ends, which test the most at once. */
export const DEFAULT_PSEUDO_LOCALE_REGION: PseudoLocaleRegion = "XC";

/** A language with one of the regions, such as `en-XA`. */
export const PSEUDO_LOCALE_PATTERN = /^[a-z]{2,3}-X[A-D]$/;

/** The source language with a pseudo-locale's region, as the CLI names it. */
export function pseudoLocale(
  sourceLocale: string | null | undefined,
  region: PseudoLocaleRegion = DEFAULT_PSEUDO_LOCALE_REGION,
): string {
  const language = sourceLocale?.trim().split(/[-_]/)[0] || "en";
  return `${language.toLowerCase()}-${region}`;
}

/** Whether the project has this locale as a language, whose real translations it would pass for. */
export function isProjectLocale(
  project: { sourceLocale: string | null; targetLocales: readonly string[] },
  locale: string,
): boolean {
  const comparable = (code: string) => code.trim().replaceAll("_", "-").toLowerCase();
  return [project.sourceLocale ?? "", ...project.targetLocales]
    .map(comparable)
    .includes(comparable(locale));
}
