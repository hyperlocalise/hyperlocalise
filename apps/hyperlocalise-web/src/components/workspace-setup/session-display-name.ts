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

/** Name of the signed-in person for the setup footer, or their email when they have none. */
export function sessionDisplayName(user: {
  firstName?: string | null;
  lastName?: string | null;
  email?: string | null;
}): string | undefined {
  return [user.firstName, user.lastName].filter(Boolean).join(" ") || user.email || undefined;
}
