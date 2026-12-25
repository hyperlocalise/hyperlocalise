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
/** A place in the source text where a word or phrase was found. */
export type GlossaryTermExample = {
  before: string;
  match: string;
  after: string;
  projectName: string;
  sourcePath: string | null;
};

/** A word or phrase that comes up often in the source text and is not in the glossary. */
export type GlossaryTermCandidate = {
  term: string;
  occurrences: number;
  examples: readonly GlossaryTermExample[];
};

export type GlossaryTermSearchResult = {
  candidates: readonly GlossaryTermCandidate[];
  /** All words found, of which `candidates` may be the first ones. */
  total: number;
  ignoredCount: number;
  scannedStrings: number;
  /** The projects hold more text than one search reads. */
  truncated: boolean;
};

export type GlossaryIgnoredTerm = { term: string; ignoredAt: string; ignoredBy: string | null };

/** What to search. Without a project, every linked project. */
export type GlossaryTermSearch = {
  projectId: string | null;
  sourcePath: string | null;
  minOccurrences: number;
  maxWords: number;
};

export const DEFAULT_GLOSSARY_TERM_SEARCH: GlossaryTermSearch = {
  projectId: null,
  sourcePath: null,
  minOccurrences: 3,
  maxWords: 4,
};

/** One of the lists on this page, which the app loads. */
export type LoadedPart<Data> = {
  data: Data | undefined;
  /** What went wrong, or null. */
  error: string | null;
  loading: boolean;
  onRetry: () => void;
};
