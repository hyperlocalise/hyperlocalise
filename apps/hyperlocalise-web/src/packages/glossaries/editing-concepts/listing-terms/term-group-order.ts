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
export type TermGroup<T> = {
  locale: string;
  terms: T[];
};

export function compareTermGroupLocale(
  leftLocale: string,
  rightLocale: string,
  sourceLocale: string,
): number {
  if (leftLocale === sourceLocale) return rightLocale === sourceLocale ? 0 : -1;
  if (rightLocale === sourceLocale) return 1;
  return leftLocale.localeCompare(rightLocale);
}

export function sortTermGroups<T>(groups: TermGroup<T>[], sourceLocale: string): TermGroup<T>[] {
  return groups
    .toSorted((left, right) => compareTermGroupLocale(left.locale, right.locale, sourceLocale))
    .map((group) => ({
      ...group,
      terms: [...group.terms],
    }));
}
