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
"use client";

import { defineMessages } from "react-intl";

export const addMemoryEntryDialogMessages = defineMessages({
  addEntryDialogTitle: {
    defaultMessage: "Add entry",
    id: "Y9WqHw/9nv",
    description: "Title for the dialog that adds a translation memory entry",
  },
  addEntryDialogDescription: {
    defaultMessage: "Save an aligned source and target example to this memory.",
    id: "F9qtJj6l6D",
    description: "Description for the dialog that adds a translation memory entry",
  },
  addEntry: {
    defaultMessage: "Add entry",
    id: "Zb2NG5FzSq",
    description: "Button to add a new translation memory entry",
  },
  saveEntryFailed: {
    defaultMessage: "Couldn't save the entry",
    id: "Wi6SeT45At",
    description: "Fallback error when saving a translation memory entry fails",
  },
  sourceLocaleLabel: {
    defaultMessage: "Source language",
    id: "/glttlVH4T",
    description: "Label for the source locale field on a translation memory entry form",
  },
  targetLocaleLabel: {
    defaultMessage: "Target language",
    id: "LwCjnCFf/K",
    description: "Label for the target locale field on a translation memory entry form",
  },
  sourceTextLabel: {
    defaultMessage: "Source text",
    id: "O3OXLAres/",
    description: "Label for the source text field on a translation memory entry form",
  },
  targetTextLabel: {
    defaultMessage: "Target text",
    id: "pFVKHpG8Q4",
    description: "Label for the target text field on a translation memory entry form",
  },
  sourceLocaleHint: {
    defaultMessage: "Set from the entries this memory already has.",
    id: "Z7zaH/LyGB",
    description:
      "Explains where the preselected source locale of a new translation memory entry comes from",
  },
  sourceLocaleProjectHint: {
    defaultMessage: "Set from a project that uses this memory.",
    id: "bS9cCepglY",
    description:
      "Explains that the source locale of a new translation memory entry comes from an attached project",
  },
  keyLabel: {
    defaultMessage: "Key",
    id: "aOMLeLVG4M",
    description: "Label of the optional string key field of a new translation memory entry",
  },
  keyHint: {
    defaultMessage:
      "Optional. A string with the same source text and key gets this entry as its best match.",
    id: "Z+/iFLgg9o",
    description: "Explains what the optional key of a new translation memory entry does",
  },
  sourceLocalePlaceholder: {
    defaultMessage: "Choose the source language",
    id: "KINvtAIJ7C",
    description: "Shown in the Add entry dialog while the source text has no locale",
  },
  targetLocalePlaceholder: {
    defaultMessage: "Choose the target language",
    id: "94HPYbDku0",
    description: "Shown in the Add entry dialog while the translation has no locale",
  },
  sourceLocaleRequired: {
    defaultMessage: "Choose the source language.",
    id: "A8d7hjNEVU",
    description: "Error when an entry is added to a translation memory without a source language",
  },
  targetLocaleRequired: {
    defaultMessage: "Choose the target language.",
    id: "y5JWJWwD42",
    description: "Error when an entry is added to a translation memory without a target language",
  },
  sourceTextRequired: {
    defaultMessage: "Enter the source text.",
    id: "PKreNWC50I",
    description: "Error when an entry is added to a translation memory without a source text",
  },
  targetTextRequired: {
    defaultMessage: "Enter the translation.",
    id: "OmopkQxOvn",
    description: "Error when an entry is added to a translation memory without a translation",
  },
});
