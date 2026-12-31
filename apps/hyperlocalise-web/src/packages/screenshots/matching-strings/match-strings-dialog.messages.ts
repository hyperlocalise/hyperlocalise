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

export const matchStringsDialogMessages = defineMessages({
  matchConfirm: {
    defaultMessage: "Start matching",
    id: "gEjfKYZ9P1",
    description: "Button that starts automatic string matching",
  },
  matchDialogDescription: {
    defaultMessage:
      "Hyperlocalise reads the text in each screenshot and binds the strings it finds. Strings you bound by hand stay as they are.",
    id: "Bnn3m11gOc",
    description: "Explains automatic string matching in the match dialog",
  },
  matchDialogTitle: {
    defaultMessage:
      "{count, plural, one {Match strings to # screenshot} other {Match strings to # screenshots}}",
    id: "nrTpn0g8tq",
    description: "Title of the dialog that starts automatic string matching",
  },
  matchUploadConfirm: {
    defaultMessage: "Use these strings",
    id: "/UxIWxVrwO",
    description: "Button that saves the match scope used after upload",
  },
  matchUploadDialogTitle: {
    defaultMessage: "Match strings after upload",
    id: "3xS+saJzxh",
    description: "Title of the dialog that picks which strings to match after upload",
  },
  scopeFileLabel: {
    defaultMessage: "File",
    id: "4q8F+MoJPP",
    description: "Label of the file whose strings are looked for on screenshots",
  },
  scopeFileSearch: {
    defaultMessage: "Search files…",
    id: "2rJ7pRQlYS",
    description: "Placeholder of the search in the list of files when matching screenshots",
  },
  scopeFileRequired: {
    defaultMessage: "Choose a file.",
    id: "spJ3y7kNcy",
    description: "Error when no file is chosen for matching strings to screenshots",
  },
  scopeKeysRequired: {
    defaultMessage: "Choose at least one string below.",
    id: "v7xvkbcrBQ",
    description: "Error when no string is picked for matching strings to screenshots",
  },
  scopeFile: {
    defaultMessage: "Strings in one file",
    id: "PI+KFQONtz",
    description: "Match scope option: one source file",
  },
  scopeFilePlaceholder: {
    defaultMessage: "Choose a file",
    id: "wIXElICHBQ",
    description: "Placeholder of the file picker in the match dialog",
  },
  scopeKeys: {
    defaultMessage: "Strings I choose",
    id: "4RvZHbdx6i",
    description: "Match scope option: chosen strings",
  },
  scopeKeysLimit: {
    defaultMessage: "Choose up to {max} strings.",
    id: "blVYVgZfcs",
    description: "Limit on how many strings can be picked for one match",
  },
  scopeKeysNoResults: {
    defaultMessage: "No strings found",
    id: "JjXCaDq8Xg",
    description: "Shown when the string search in the match dialog finds nothing",
  },
  scopeKeysPicked: {
    defaultMessage: "{count, plural, one {# string chosen} other {# strings chosen}}",
    id: "hyUw4kiZaO",
    description: "How many strings are picked for matching",
  },
  scopeKeysSearch: {
    defaultMessage: "Search strings by text or key",
    id: "7PrhRLqKaK",
    description: "Placeholder of the string search in the match dialog",
  },
  scopeLabel: {
    defaultMessage: "Look for",
    id: "4YV86+LAtx",
    description: "Label of the match scope options",
  },
  scopeProject: {
    defaultMessage: "Every string in the project",
    id: "4AW9sLxPKq",
    description: "Match scope option: the whole project",
  },
});
