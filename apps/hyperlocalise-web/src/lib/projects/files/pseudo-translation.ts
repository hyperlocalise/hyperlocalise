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
/** How pseudo-translated text looks. go-svc changes the text (`internal/i18n/pseudo`). */
export type PseudoTranslationOptions = {
  /** Extra length, as a percentage of the text's letters. */
  expansionPercent: number;
  /** Replace Latin letters with accented ones that stay readable. */
  accents: boolean;
  /** Put [ and ] around each string. */
  brackets: boolean;
};

export const DEFAULT_PSEUDO_TRANSLATION_OPTIONS: PseudoTranslationOptions = {
  expansionPercent: 35,
  accents: true,
  brackets: true,
};

export const MAX_PSEUDO_EXPANSION_PERCENT = 300;

/** The codes a pseudo-locale can have; it names folders in a zip. */
export const PSEUDO_LOCALE_PATTERN = /^[A-Za-z]{2,3}(?:[-_][A-Za-z0-9]{1,8})*$/;

/** The source language with region XA, such as `en-XA`, as the CLI and Android name it. */
export function defaultPseudoLocale(sourceLocale: string | null | undefined): string {
  const language = sourceLocale?.trim().split(/[-_]/)[0] || "en";
  return `${language.toLowerCase()}-XA`;
}

/**
 * The locale a pseudo-translation of the project is written as. Null when that is one of the
 * project's own languages, whose real translations it would pass for.
 */
export function resolvePseudoLocale(
  project: { sourceLocale: string | null; targetLocales: readonly string[] },
  requested?: string,
): string | null {
  const locale = requested?.trim() || defaultPseudoLocale(project.sourceLocale);
  const comparable = (code: string) => code.trim().replaceAll("_", "-").toLowerCase();
  const taken = [project.sourceLocale ?? "", ...project.targetLocales].map(comparable);
  return taken.includes(comparable(locale)) ? null : locale;
}
