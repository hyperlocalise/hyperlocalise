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
/** A concept as it was right after one of its changes. */
export type GlossaryConceptVersion = {
  /** Null when the concept did not exist, as right after it was deleted. */
  concept: {
    primaryTerm: string;
    subject: string;
    definition: string;
    translatable: boolean;
    note: string;
    url: string | null;
    figure?: string | null;
  } | null;
  terms: {
    id: string;
    locale: string;
    term: string;
    status: string;
    forbidden: boolean;
    reviewStatus: string;
    partOfSpeech?: string | null;
    gender?: string | null;
    termType?: string | null;
    description: string;
    note?: string;
    url?: string | null;
    lemma?: string | null;
    pronunciation?: string | null;
    caseSensitive: boolean;
    includeWordForms?: boolean | null;
  }[];
};
