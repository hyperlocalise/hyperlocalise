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
import { defineMessages } from "react-intl";

export const dictionariesPageViewMessages = defineMessages({
  pageTitle: {
    defaultMessage: "Dictionaries",
    id: "iM7becse+M",
    description: "Dictionaries page heading",
  },
  dictionaryCount: {
    defaultMessage: "{count, plural, one {# dictionary} other {# dictionaries}}",
    id: "e3gMYEHqTG",
    description: "Status label showing how many dictionaries exist",
  },
  createDictionary: {
    defaultMessage: "Create dictionary",
    id: "RO+J5AxicZ",
    description: "Button to open the create dictionary dialog",
  },
  searchLabel: {
    defaultMessage: "Search",
    id: "MBAnxHf7Pt",
    description: "Label for the dictionaries search field",
  },
  searchPlaceholder: {
    defaultMessage: "Name or description…",
    id: "oVzysPDtoF",
    description: "Placeholder for the dictionaries search field",
  },
  emptyTitle: {
    defaultMessage: "No dictionaries yet",
    id: "oVyi1aG9vy",
    description: "Empty state title when the workspace has no dictionaries",
  },
  emptyDescription: {
    defaultMessage:
      "Dictionaries hold the words spellcheck accepts. Ask a workspace admin to add one.",
    id: "0Vf7yCHiNF",
    description: "Empty state description for people who can't create dictionaries",
  },
  noFilterMatches: {
    defaultMessage: "No dictionaries match your search.",
    id: "CCFKG/rZtI",
    description: "Empty search state for dictionaries",
  },
  noResultsHelp: {
    defaultMessage: "Try a different name or description.",
    id: "oLpo2EHGGO",
    description: "Instruction when no dictionaries match the search",
  },
  createDialogTitle: {
    defaultMessage: "Create dictionary",
    id: "c9KWRTrOE6",
    description: "Title of the create dictionary dialog",
  },
  createDialogDescription: {
    defaultMessage: "Name a new dictionary for the words that spellcheck accepts.",
    id: "6FeseDGFvh",
    description: "Read out by screen readers when the create dictionary dialog opens",
  },
  createDialogNote: {
    defaultMessage: "You can add words and projects next.",
    id: "N7CIXpMHFg",
    description: "Beside the button that creates a dictionary: what comes after it",
  },
  nameLabel: {
    defaultMessage: "Name",
    id: "qpxWkOMxRR",
    description: "Label for the dictionary name field",
  },
  namePlaceholder: {
    defaultMessage: "Dictionary name",
    id: "Q7F601z4u2",
    description: "Shown in the empty name field of the create dictionary dialog",
  },
  descriptionLabel: {
    defaultMessage: "Description",
    id: "MzwUrWzPVB",
    description: "Names the optional description field of the create dictionary dialog",
  },
  descriptionPlaceholder: {
    defaultMessage: "Add a description…",
    id: "TCbTHkRgzr",
    description: "Shown in the empty description field of the create dictionary dialog",
  },
  createFailed: {
    defaultMessage: "Couldn't create the dictionary.",
    id: "IlAmGwTjji",
    description: "Error when creating a spellcheck dictionary fails",
  },
});
