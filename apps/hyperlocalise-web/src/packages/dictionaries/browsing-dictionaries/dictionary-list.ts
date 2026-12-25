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
import type { ReactNode } from "react";

/** One dictionary in the list. */
export type DictionaryListRow = {
  id: string;
  name: string;
  description: string;
  status: "draft" | "active" | "archived";
  wordsVersion: number;
  wordCount: number;
  createdAt: string;
  updatedAt: string;
  /** Locales with words, most words first. */
  locales?: string[];
  /** Projects using the dictionary that the viewer can see. */
  projects?: { projectId: string; projectName: string }[];
};

/** What people fill in to make a dictionary. */
export type DictionaryCreateForm = {
  name: string;
  description: string;
};

export function filterDictionaryListRows(
  dictionaries: readonly DictionaryListRow[],
  searchQuery: string,
): DictionaryListRow[] {
  const query = searchQuery.trim().toLocaleLowerCase("en");
  if (!query) {
    return [...dictionaries];
  }

  return dictionaries.filter((dictionary) => {
    return (
      dictionary.name.toLocaleLowerCase("en").includes(query) ||
      dictionary.description.toLocaleLowerCase("en").includes(query)
    );
  });
}

/** The app makes the link, because it knows its addresses. */
export type DictionaryLinkRenderer = (props: {
  dictionaryId: string;
  children: ReactNode;
}) => ReactNode;
