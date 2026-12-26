"use client";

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
import { createContext, use, type ReactNode } from "react";

export type AttachedSpellcheckDictionary = {
  id: string;
  name: string;
  status: string;
  priority: number;
};

export type AddSpellcheckWordOptions = {
  /** Defaults to the project's first active dictionary. */
  dictionaryId?: string;
  /** Also add the word to every other locale the dictionary has words in. */
  allLocales?: boolean;
};

export type SpellcheckDictionaryContextValue = {
  acceptedWords: string[];
  /** The entries of `acceptedWords` accepted only as written. */
  caseSensitiveWords: string[];
  /** The project's active dictionaries, in priority order. */
  dictionaries: AttachedSpellcheckDictionary[];
  defaultDictionaryId: string | null;
  /** The locale words are added to. */
  locale: string;
  canAddWords: boolean;
  addWord: (word: string, options?: AddSpellcheckWordOptions) => Promise<void>;
  isAdding: boolean;
};

const SpellcheckDictionaryContext = createContext<SpellcheckDictionaryContextValue>({
  acceptedWords: [],
  caseSensitiveWords: [],
  dictionaries: [],
  defaultDictionaryId: null,
  locale: "",
  canAddWords: false,
  addWord: async () => undefined,
  isAdding: false,
});

export function useSpellcheckDictionaryContext() {
  return use(SpellcheckDictionaryContext);
}

export function SpellcheckDictionaryProvider({
  value,
  children,
}: {
  value: SpellcheckDictionaryContextValue;
  children: ReactNode;
}) {
  return (
    <SpellcheckDictionaryContext.Provider value={value}>
      {children}
    </SpellcheckDictionaryContext.Provider>
  );
}
