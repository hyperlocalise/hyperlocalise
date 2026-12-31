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
import type { MemoryEntry } from "../describing-entries/memory-entry";

/** One translation of a text, and the entry that stands for every entry with that translation. */
export type DifferingTranslation = {
  entry: MemoryEntry & { externalKey: string | null };
  /** The same translation can stand under several keys. */
  entryCount: number;
  /** How often any of them was suggested. */
  suggestedCount: number;
  createdByName: string | null;
};

/** A text with more than one translation in a language. Approved ones come first. */
export type DifferingText = {
  id: string;
  sourceLocale: string;
  targetLocale: string;
  sourceText: string;
  /** Changes with any of its entries, so nobody decides on what they did not see. */
  revision: string;
  translations: DifferingTranslation[];
};

export type DifferingSummary = {
  texts: number;
  /** The texts with one approved translation, where only drafts differ from it. */
  draftTexts: number;
  drafts: number;
  /** Every target language that has such a text, also while one of them is chosen. */
  languages: { targetLocale: string; texts: number }[];
};

/** What an undo sends back. The time is null when nothing was archived. */
export type ArchiveResult = { archived: number; archivedAt: string | null };

export type ChooseTranslationsActions = {
  /** Archives the entries with another translation. Without an entry to keep, all are kept. */
  onDecide: (decision: {
    id: string;
    revision: string;
    keepEntryId: string | null;
  }) => Promise<ArchiveResult>;
  /** Takes a decision back, and answers with the text as it is now. */
  onUndo: (decision: { id?: string; archivedAt: string | null }) => Promise<DifferingText | null>;
  /** Archives every draft that differs from the one approved translation of its text. */
  onArchiveDrafts: () => Promise<ArchiveResult>;
  /** Loads the texts again, and rejects when that fails. */
  onReload: () => Promise<void>;
};

export const KEEP_ALL = "all";

/** The entry to keep, or `KEEP_ALL`. */
export type Choice = string;

/** Whether some of the translations look the same, because only spaces tell them apart. */
export function differsInSpaces(text: DifferingText): boolean {
  const seen = text.translations.map(({ entry }) => entry.targetText.replace(/\s+/gu, " ").trim());
  return new Set(seen).size < seen.length;
}

const isApproved = ({ entry }: DifferingTranslation) => entry.reviewStatus === "approved";

export const approvedCount = (text: DifferingText) => text.translations.filter(isApproved).length;

/**
 * The only approved translation. With two there is no suggestion, because one text can need two
 * translations: a German "Open" is a button or a state.
 */
export function suggestedChoice(text: DifferingText): Choice | null {
  const approved = text.translations.filter(isApproved);
  return approved.length === 1 ? approved[0]!.entry.id : null;
}

/** How many entries a choice archives. */
export function archivedBy(text: DifferingText, choice: Choice | undefined): number {
  if (!choice || choice === KEEP_ALL) return 0;
  return text.translations
    .filter(({ entry }) => entry.id !== choice)
    .reduce((sum, { entryCount }) => sum + entryCount, 0);
}
