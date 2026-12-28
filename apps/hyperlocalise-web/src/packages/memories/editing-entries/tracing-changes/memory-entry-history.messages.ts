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
import { defineMessages } from "react-intl";

export const memoryEntryHistoryMessages = defineMessages({
  created: {
    defaultMessage: "{name} added the entry",
    id: "9nLLXgHmHS",
    description: "Row in the history of a translation memory entry",
  },
  updated: {
    defaultMessage: "{name} edited the entry",
    id: "VoTA3Fm54T",
    description: "Row in the history of a translation memory entry",
  },
  reviewed: {
    defaultMessage: "{name} reviewed the entry",
    id: "8tQolYOZUX",
    description: "Row in the history of a translation memory entry",
  },
  imported: {
    defaultMessage: "{name} imported the entry",
    id: "sAPSf6Mqzn",
    description: "Row in the history of a translation memory entry",
  },
  synced: {
    defaultMessage: "{name} synced the entry from its provider",
    id: "8owtu06Jtu",
    description: "Row in the history of a translation memory entry",
  },
  restored: {
    defaultMessage: "{name} restored version {version, number}",
    id: "8LQcDs1w7h",
    description:
      "Row in the history of a translation memory entry that got the texts of an earlier version back",
  },
  createdAutomatically: {
    defaultMessage: "The entry was added",
    id: "dwqbrtgWml",
    description: "Row in the history of a translation memory entry, when no person is known for it",
  },
  updatedAutomatically: {
    defaultMessage: "The entry was updated automatically",
    id: "qLHxS5NoF0",
    description:
      "Row in the history of a translation memory entry, such as after its translation was approved again",
  },
  reviewedAutomatically: {
    defaultMessage: "The entry was reviewed",
    id: "Wr0Ljb7Sic",
    description: "Row in the history of a translation memory entry, when no person is known for it",
  },
  importedAutomatically: {
    defaultMessage: "The entry was imported",
    id: "V2milSyIGy",
    description: "Row in the history of a translation memory entry, when no person is known for it",
  },
  syncedAutomatically: {
    defaultMessage: "The entry was synced from its provider",
    id: "q7W4+h/hbH",
    description: "Row in the history of a translation memory entry that a connected tool sent",
  },
  version: {
    defaultMessage: "Version {version, number}",
    id: "suzCekst25",
    description:
      "Under a row in the history of a translation memory entry: the number of the version it made",
  },
});
