"use client";

/*
 * Copyright (c) 2026 Hyperlocalise Pty Ltd
 *
 * Use of this software is governed by the Business Source License 1.1
 * included in this application's LICENSE file.
 *
 * Change Date: Four years after publication of the applicable version.
 *
 * On the Change Date, in accordance with the Business Source License 1.1,
 * use of this software will be governed by the GNU General Public License
 * Version 2.0 or later.
 */
import { defineMessages } from "react-intl";

export const copyNotesMessages = defineMessages({
  copiesWithDifferentNotes: {
    id: "1iRIvoloD1",
    defaultMessage:
      "The {count, plural, one {# copy} other {# copies}} merged into this row have different context notes.",
    description: "Context section hint on a merged row whose copies carry different context notes",
  },
  copiesSharingNote: {
    id: "ZidFx+XmFO",
    defaultMessage: "Used by {count, plural, one {# copy} other {# copies}}",
    description: "Context section label above the copies a merged row stands for",
  },
  noContextNote: {
    id: "mU1vUaeGue",
    defaultMessage: "No context note",
    description: "Placeholder for merged-row copies that have no context note",
  },
  copyLimit: {
    id: "RNVxsRVHIl",
    defaultMessage: "{count, plural, one {# char} other {# chars}} max",
    description: "Character limit of one copy of a merged row",
  },
  copiesLoadFailed: {
    id: "IKZ4wa0nf3",
    defaultMessage: "Couldn't load the context notes of the other copies.",
    description: "Error when the copies of a merged row cannot be loaded in the Context section",
  },
  copiesAria: {
    id: "G+0lih5Z5u",
    defaultMessage: "Copies of this string",
    description: "Accessible label for the list of copies a merged row stands for",
  },
});
