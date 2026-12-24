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
/** Another translation of a string, kept to compare before one is picked. Never delivered. */
export interface CatAlternative {
  id: string;
  text: string;
  createdAt: string;
  author: { displayName: string; userId: string | null };
  /** The person's own, or any in a language they approve. */
  canDelete: boolean;
}

export interface CatAlternativesQuery {
  sourcePath: string;
  targetLocale: string;
}

export interface CatAlternativesResponse {
  alternatives: CatAlternative[];
}

export interface CatAlternativeResponse {
  alternative: CatAlternative;
}
