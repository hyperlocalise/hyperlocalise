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

export const qaCustomChecksMessages = defineMessages({
  add: {
    defaultMessage: "Add a custom check",
    id: "UOyEjH7xCp",
    description: "Button that opens the form for a new custom QA check",
  },
  limit: {
    defaultMessage: "A project can have {max} custom checks.",
    id: "BuNlqpzwym",
    description: "Shown when the project reached the number of custom QA checks",
  },
  edit: {
    defaultMessage: "Edit {name}",
    id: "6aWmAeTHoY",
    description: "Accessible name of the button that edits a custom QA check",
  },
  remove: {
    defaultMessage: "Delete {name}",
    id: "XkwSO6sUN4",
    description: "Accessible name of the button that deletes a custom QA check",
  },
  summaryForbidden: {
    defaultMessage: "Must not contain “{text}”.",
    id: "QgOWdSitnD",
    description:
      "What a custom QA check looks for: text or an expression a translation must not have",
  },
  summaryRequired: {
    defaultMessage: "Must contain “{text}”.",
    id: "KBkEWkq2Ro",
    description: "What a custom QA check looks for: text or an expression a translation must have",
  },
  summarySource: {
    defaultMessage: "Only when the source contains “{text}”.",
    id: "gwDCKFTW0S",
    description: "Follows what a custom QA check looks for: the source text it is limited to",
  },
  formAdd: {
    defaultMessage: "New custom check",
    id: "7dpgaz2xVD",
    description: "Accessible name of the form that adds a custom QA check",
  },
  formEdit: {
    defaultMessage: "Edit custom check",
    id: "f7xoaY7lyp",
    description: "Accessible name of the form that edits a custom QA check",
  },
  name: {
    defaultMessage: "Name",
    id: "o7fEq6GRlr",
    description: "Label of the name of a custom QA check",
  },
  namePlaceholder: {
    defaultMessage: "No competitor names",
    id: "800egciQu8",
    description: "Example name of a custom QA check",
  },
  kind: {
    defaultMessage: "Translation",
    id: "RRMSjONaNm",
    description: "Label before Must contain or Must not contain, in the form for a custom check",
  },
  kindForbidden: {
    defaultMessage: "Must not contain",
    id: "+r8+AVIJ5E",
    description: "Custom QA check: the translation must not have this text",
  },
  kindRequired: {
    defaultMessage: "Must contain",
    id: "JNN80ADSIU",
    description: "Custom QA check: the translation must have this text",
  },
  patternText: {
    defaultMessage: "Text",
    id: "o35f/1wSye",
    description: "Label of the text a custom QA check looks for",
  },
  patternExpression: {
    defaultMessage: "Expression",
    id: "DGelUdqLYD",
    description: "Label of the regular expression a custom QA check looks for",
  },
  expression: {
    defaultMessage: "Regular expression",
    id: "gWnLBH7vXB",
    description: "Option and badge of a custom QA check that uses a regular expression",
  },
  matchCase: {
    defaultMessage: "Match case",
    id: "YHQ+TQk6d/",
    description: "Option of a custom QA check that tells upper and lower case apart",
  },
  source: {
    defaultMessage: "Source contains",
    id: "oNzs6C+kNJ",
    description:
      "Label for the text that a source string must have for a custom check to run. It can stay empty",
  },
  sourceHelp: {
    defaultMessage: "Leave empty to check every string.",
    id: "1BwnQ8dnVz",
    description: "Help under the source text that limits a custom QA check",
  },
  languages: {
    defaultMessage: "Languages",
    id: "gx5f2qcOwa",
    description: "Label of the languages a custom QA check runs for",
  },
  message: {
    defaultMessage: "Message",
    id: "Hw7tmz6kR4",
    description:
      "Label for what translators read when a custom check finds something. It can stay empty",
  },
  messagePlaceholder: {
    defaultMessage: "Use our product name instead.",
    id: "6tnJqDIVIN",
    description: "Example message of a custom QA check",
  },
  errorExpression: {
    defaultMessage:
      "This is not a valid regular expression. Lookahead, lookbehind and backreferences are not supported.",
    id: "XsPJ5InFmN",
    description: "Error of an expression in a custom QA check",
  },
  errorMatchesEmpty: {
    defaultMessage: "This expression matches empty text, so every translation would fail.",
    id: "725/IjtUDI",
    description: "Error of an expression in a custom QA check",
  },
  cancel: {
    defaultMessage: "Cancel",
    id: "QMJ9G2gnBh",
    description: "Closes the custom QA check form without changes",
  },
  applyAdd: {
    defaultMessage: "Add check",
    id: "o9Pn/kSDmh",
    description: "Adds the custom QA check to the unsaved settings",
  },
  applyEdit: {
    defaultMessage: "Update check",
    id: "h9Q+8IbVJO",
    description: "Updates the custom QA check in the unsaved settings",
  },
  allLanguages: {
    defaultMessage: "Every language",
    id: "5ikejDyWZX",
    description: "A custom check runs for every language, as none is chosen",
  },
});
