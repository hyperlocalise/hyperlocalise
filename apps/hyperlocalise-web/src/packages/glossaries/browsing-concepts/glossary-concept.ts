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
/** A row of the concept list. */
export type GlossaryConceptSummary = {
  id: string;
  primaryTerm: string;
  definition: string;
  reviewStatus: string;
  termCount: number;
  updatedAt: string;
  terms: { id: string; locale: string; term: string; status: string; forbidden: boolean }[];
};

export type GlossaryTableLanguage = { locale: string; name: string };

/** Someone who wrote a concept, to filter by. */
export type GlossaryConceptAuthor = {
  userId: string;
  displayName: string;
  avatarUrl?: string | null;
};
