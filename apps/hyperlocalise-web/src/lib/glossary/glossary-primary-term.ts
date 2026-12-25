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
export type GlossaryPrimaryTermCandidate = {
  id?: number | string;
  locale: string;
  text: string;
  status?: string | null;
};

/** The term a concept is known by: the preferred one in the source language, or the oldest. */
export function selectGlossaryPrimaryTerm<T extends GlossaryPrimaryTermCandidate>(
  terms: T[],
  sourceLocale: string,
): T | undefined {
  const sourceTerms = terms.filter((term) => term.locale === sourceLocale);
  return (
    sourceTerms.find(
      (term) => term.status?.trim().toLowerCase().replaceAll(" ", "_") === "preferred",
    ) ??
    [...sourceTerms].sort((left, right) => {
      const leftId = left.id == null ? Number.NaN : Number(left.id);
      const rightId = right.id == null ? Number.NaN : Number(right.id);
      if (Number.isFinite(leftId) && Number.isFinite(rightId)) return leftId - rightId;
      if (Number.isFinite(leftId)) return -1;
      if (Number.isFinite(rightId)) return 1;
      return String(left.id ?? "").localeCompare(String(right.id ?? ""));
    })[0]
  );
}
