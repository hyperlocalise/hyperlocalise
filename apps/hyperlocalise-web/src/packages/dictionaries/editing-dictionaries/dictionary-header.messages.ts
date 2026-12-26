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

export const dictionaryHeaderMessages = defineMessages({
  backToDictionaries: {
    defaultMessage: "Dictionaries",
    id: "BfRP/nBJGO",
    description: "Back link from dictionary detail to the list page",
  },
  descriptionFallback: {
    defaultMessage:
      "Words listed here are skipped by spellcheck in the projects that use this dictionary.",
    id: "vQbuGXT3Ma",
    description: "Fallback description when a dictionary has no description",
  },
  moreActions: {
    defaultMessage: "More actions",
    id: "RhmlCVOrxz",
    description: "Accessible label for the dictionary detail overflow menu",
  },
  editDetails: {
    defaultMessage: "Rename and edit description",
    id: "EfbRxA6A+J",
    description: "More menu: edit the dictionary name and description",
  },
  duplicate: {
    defaultMessage: "Duplicate",
    id: "BxkrpO2PDA",
    description: "More menu: copy the dictionary with its words",
  },
  exportAll: {
    defaultMessage: "Export all languages (.csv)",
    id: "bnj6+kf6rn",
    description: "More menu: download every locale's words",
  },
  activity: {
    defaultMessage: "Activity",
    id: "JA4aHy/SWy",
    description: "More menu: open the dictionary's activity",
  },
  archive: {
    defaultMessage: "Archive",
    id: "8Ozc4bYhlg",
    description: "More menu: archive the dictionary",
  },
  restore: {
    defaultMessage: "Restore",
    id: "5GNP/DDQBq",
    description: "More menu: make an archived dictionary active again",
  },
  deleteDictionary: {
    defaultMessage: "Delete dictionary",
    id: "iDirbS65Em",
    description: "Button to delete the current dictionary",
  },
  headerWordCount: {
    defaultMessage: "{count, plural, one {# word} other {# words}}",
    id: "Ovc+wyCNou",
    description: "Total words in a dictionary, under its name",
  },
  headerLocaleCount: {
    defaultMessage: "{count, plural, one {# language} other {# languages}}",
    id: "VFVG4lt0sN",
    description: "Number of locales with words, under the dictionary name",
  },
  moreLocales: {
    defaultMessage: "+{count} more",
    id: "ezDOv6N55F",
    description: "Chip for locales not shown in the dictionary header",
  },
  viewOnly: {
    defaultMessage: "Ask an admin or localization manager to change this dictionary.",
    id: "0qn/gFmUB1",
    description:
      "Follows 'View only.' under the name of a dictionary, for people who can't change it",
  },
});
