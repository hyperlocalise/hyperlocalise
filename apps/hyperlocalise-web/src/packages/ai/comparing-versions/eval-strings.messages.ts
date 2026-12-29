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

export const evalStringsMessages = defineMessages({
  title: {
    defaultMessage: "Strings",
    id: "ucB1SfALvR",
    description: "Section with the strings of an eval",
  },
  filter: {
    defaultMessage: "Which strings to show",
    id: "i4d/to1tWj",
    description: "Names the buttons that narrow the list of strings",
  },
  all: { defaultMessage: "All", id: "tLtws7VYPQ", description: "Shows every string of an eval" },
  candidate: {
    defaultMessage: "New is better",
    id: "baTlIULXEO",
    description: "Shows the strings the new version won, and marks one",
  },
  baseline: {
    defaultMessage: "Current is better",
    id: "l0p/tlHuOa",
    description: "Shows the strings the current version won, and marks one",
  },
  tie: {
    defaultMessage: "Equal",
    id: "sTJktQqm1R",
    description: "Shows the strings without a winner, and marks one",
  },
  none: {
    defaultMessage: "Not compared",
    id: "R8bQS1QSF1",
    description: "Shows the strings that couldn't be compared, and marks one",
  },
  loadFailed: {
    defaultMessage: "Couldn't load the strings",
    id: "pXzAUBH145",
    description: "Shown when the strings of an eval didn't load",
  },
  empty: {
    defaultMessage: "No strings here",
    id: "BtTvWF1ih2",
    description: "Shown when the chosen filter has no strings",
  },
  more: {
    defaultMessage: "Show more",
    id: "jbGcKdDMQl",
    description: "Button that loads more strings",
  },
  export: {
    defaultMessage: "Export as CSV",
    id: "IuwlR7G31G",
    description: "Button that saves every string of an eval as a file for spreadsheets",
  },
  exportFailed: {
    defaultMessage: "Couldn't export the strings",
    id: "r3b9SypkZK",
    description: "Shown when the file with the strings of an eval wasn't made. The reason follows",
  },
  source: {
    defaultMessage: "Source",
    id: "IEWkhHjHde",
    description: "Label of the source text of a string",
  },
  reference: {
    defaultMessage: "Approved translation",
    id: "LiUd1QvtAk",
    description: "Label of the translation that people approved",
  },
  referenceFromAI: {
    defaultMessage: "AI draft, approved without changes. The AI judge didn't see it.",
    id: "SHuKXcET5Y",
    description:
      "Under an approved translation that an AI wrote and nobody changed. The judge doesn't see it, because it would favor the model that wrote it",
  },
  current: {
    defaultMessage: "Current version",
    id: "j4ZBLO+/10",
    description: "Label of a translation",
  },
  new: { defaultMessage: "New version", id: "5XdIV8g3WA", description: "Label of a translation" },
  broken: {
    defaultMessage: "Broken",
    id: "XEv7egBzAj",
    description: "Marks a translation that lost a placeholder, a tag or a glossary term",
  },
  verdict: {
    defaultMessage: "{kind}: {reason}",
    id: "s0627bB47g",
    description:
      "Under the translation that lost: what the AI judge found wrong with it, such as Terminology, and one sentence that says why",
  },
  noTranslation: {
    defaultMessage: "No translation",
    id: "NvxdqNn5t7",
    description: "Instead of a translation that the model didn't give",
  },
  byChecks: {
    defaultMessage: "Decided by our checks",
    id: "DZdBc5g8R0",
    description: "One translation was broken, so no AI judge was asked",
  },
  identical: {
    defaultMessage: "Both are identical",
    id: "LozYkw6cCn",
    description: "Why a string has no winner",
  },
});
