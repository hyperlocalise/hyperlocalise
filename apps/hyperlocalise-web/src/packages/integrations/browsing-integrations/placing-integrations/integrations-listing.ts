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
/** What the page knows of a row, to put it where people look for it. */
export type ListedIntegration = {
  name: string;
  description: string;
  categoryId: string;
  categoryName: string;
  /** Someone connected it, even when it stopped working. */
  isInUse: boolean;
  needsAttention: boolean;
  isLoading: boolean;
  comingSoon: boolean;
};

export type Listing = {
  integrations: Readonly<Record<string, ListedIntegration>>;
  /** Every row loaded once. Until then nothing moves, so the page doesn't jump for each answer. */
  isSettled: boolean;
};

export const emptyListing: Listing = { integrations: {}, isSettled: false };

export type IntegrationPlace = "in-use" | "category" | "soon" | "hidden";

export function matchesSearch(
  { name, description, categoryName }: ListedIntegration,
  search: string,
) {
  const text = `${name} ${description} ${categoryName}`.toLocaleLowerCase();
  return search
    .toLocaleLowerCase()
    .split(/\s+/)
    .every((word) => text.includes(word));
}

export function placeOf(
  integration: ListedIntegration,
  isSettled: boolean,
  search: string,
): IntegrationPlace {
  if (!matchesSearch(integration, search)) return "hidden";
  if (integration.comingSoon) return "soon";
  return integration.isInUse && isSettled ? "in-use" : "category";
}

/** What stopped working comes first, then by name. */
export function compareInUse(first: ListedIntegration, second: ListedIntegration) {
  return (
    Number(second.needsAttention) - Number(first.needsAttention) ||
    first.name.localeCompare(second.name)
  );
}
