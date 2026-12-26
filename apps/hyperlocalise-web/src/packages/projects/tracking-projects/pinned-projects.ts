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
/** The pinned projects by name, so they keep their places, and the others in the order they came. */
export function splitPinned<T extends { name: string; isPinned?: boolean }>(
  projects: readonly T[],
): { pinned: T[]; others: T[] } {
  return {
    pinned: projects
      .filter((project) => project.isPinned)
      .toSorted((left, right) => left.name.localeCompare(right.name)),
    others: projects.filter((project) => !project.isPinned),
  };
}
