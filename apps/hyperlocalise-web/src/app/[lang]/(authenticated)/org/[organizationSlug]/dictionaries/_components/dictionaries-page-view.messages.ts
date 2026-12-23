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
    defaultMessage: "Give this dictionary a name. Add words and assign projects after creating it.",
    id: "JYpwXoDXBA",
    description: "Description of the create dictionary dialog",
  },
  nameLabel: {
    defaultMessage: "Name",
    id: "qpxWkOMxRR",
    description: "Label for the dictionary name field",
  },
  namePlaceholder: {
    defaultMessage: "Brand names",
    id: "EXWlp7uxHf",
    description: "Placeholder for the dictionary name field",
  },
  descriptionLabel: {
    defaultMessage: "Description (optional)",
    id: "vgaISm4iof",
    description: "Label for the optional dictionary description field",
  },
  descriptionPlaceholder: {
    defaultMessage: "Where this dictionary will be used",
    id: "M60v7d8P2H",
    description: "Placeholder for the dictionary description field",
  },
  cancel: {
    defaultMessage: "Cancel",
    id: "XYM25HOnOc",
    description: "Cancel button in the create dictionary dialog",
  },
});
