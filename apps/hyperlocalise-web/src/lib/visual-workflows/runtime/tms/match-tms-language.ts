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

type ParsedLanguage = { normalized: string; language: string; script: string; bare: boolean };

function parseLanguage(code: string): ParsedLanguage | null {
  try {
    const locale = new Intl.Locale(code.trim().replaceAll("_", "-"));
    return {
      normalized: locale.toString().toLowerCase(),
      language: locale.language,
      script: locale.maximize().script ?? "",
      bare: !locale.region,
    };
  } catch {
    return null;
  }
}

/**
 * The language in `available` that a code of another system means. TMSs write `fr-FR`, `fr_FR` or
 * `fr_fr` for what a project here may call `fr`. A code with a region matches one without only
 * when no other language fits and both are written in the same script, so `zh-TW` is never `zh`.
 */
export function matchTmsLanguage(code: string, available: readonly string[]): string | null {
  const wanted = parseLanguage(code);
  if (!wanted) return available.find((entry) => entry === code) ?? null;
  const candidates = available.flatMap((entry) => {
    const parsed = parseLanguage(entry);
    return parsed ? [{ entry, parsed }] : [];
  });
  const exact = candidates.find(({ parsed }) => parsed.normalized === wanted.normalized);
  if (exact) return exact.entry;
  const close = candidates.filter(
    ({ parsed }) =>
      parsed.language === wanted.language &&
      parsed.script === wanted.script &&
      (parsed.bare || wanted.bare),
  );
  return close.length === 1 ? close[0]!.entry : null;
}
