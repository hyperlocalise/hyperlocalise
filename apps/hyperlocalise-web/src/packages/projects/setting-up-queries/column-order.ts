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

/** Puts the columns of one group in a new order, in the places that the group already has. */
export function orderInGroup(columnIds: readonly string[], groupIds: readonly string[]) {
  const group = new Set(groupIds);
  let place = 0;
  return columnIds.map((id) => (group.has(id) ? groupIds[place++]! : id));
}
