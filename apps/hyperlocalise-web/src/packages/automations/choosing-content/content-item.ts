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

/** Something in a connected service that can be translated, such as an email or a folder. */
export type ContentItem = {
  id: string;
  name: string;
  /** Where it is, such as its folder, when names can be the same. */
  detail?: string;
};

/** Content the app loads from a connected service. */
export type LoadedContent<T> =
  | { status: "loading" }
  | { status: "failed" }
  | { status: "ready"; content: T };

/**
 * What the service lists, then the selected items it no longer lists, shown by their id, so that
 * they can still be seen and cleared.
 */
export function withSelectedItems(
  listed: ContentItem[],
  selectedIds: string[],
  skipIds: ReadonlySet<string> = new Set(),
): ContentItem[] {
  const listedIds = new Set(listed.map((item) => item.id));
  return [
    ...listed,
    ...selectedIds
      .filter((id) => !listedIds.has(id) && !skipIds.has(id))
      .map((id) => ({ id, name: id })),
  ];
}
