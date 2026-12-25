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

export const contentEditorFindReplaceMessages = defineMessages({
  title: {
    defaultMessage: "Find and replace",
    id: "fYIUhSjcW5",
    description: "Title of the Content Editor find and replace dialog",
  },
  description: {
    defaultMessage: "Find text in {locale} strings and replace it in bulk.",
    id: "rARVaSKuVC",
    description:
      "Description of the Content Editor find and replace dialog. {locale} is the target language code.",
  },
  findLabel: {
    defaultMessage: "Find",
    id: "1Xig/t5GLG",
    description: "Label of the text field holding the text to find",
  },
  replaceLabel: {
    defaultMessage: "Replace with",
    id: "sAbSzXLYmj",
    description: "Label of the text field holding the replacement text",
  },
  findInLabel: {
    defaultMessage: "Look in",
    id: "R2ohPe759Q",
    description: "Label of the choice between finding in translations or in source text",
  },
  findInTarget: {
    defaultMessage: "Translations",
    id: "0UWpYTsxSa",
    description: "Find and replace option: find in the translated (target) text",
  },
  findInSource: {
    defaultMessage: "Source",
    id: "gub+RXuIJP",
    description: "Find and replace option: find in the source text, without replacing",
  },
  scopeLabel: {
    defaultMessage: "Search in",
    id: "ELSdrDpZU8",
    description: "Label of the find and replace scope picker",
  },
  scopeFile: {
    defaultMessage: "This file",
    id: "Fi7W+YIuDL",
    description: "Find and replace scope: the file open in the editor",
  },
  scopeAllFiles: {
    defaultMessage: "All files",
    id: "jH8sKv+iVw",
    description: "Find and replace scope: every file the queue can show",
  },
  scopeFiltered: {
    defaultMessage: "Current filtered view",
    id: "nr1MWNHc1i",
    description: "Find and replace scope: the strings the queue shows with its search and filters",
  },
  matchCase: {
    defaultMessage: "Match case",
    id: "15nM67jSFM",
    description: "Find and replace option: only match text with the same upper and lower case",
  },
  wholeWord: {
    defaultMessage: "Whole word",
    id: "pHo4oAUozU",
    description: "Find and replace option: only match whole words",
  },
  regex: {
    defaultMessage: "Regular expression",
    id: "srdWywiokl",
    description:
      "Find and replace option: treat the find text as a regular expression. $1 in the replacement inserts a group.",
  },
  find: {
    defaultMessage: "Find",
    id: "sEZQ6XElb1",
    description: "Button that lists the strings matching the find text",
  },
  summary: {
    defaultMessage: "{stringCount, plural, one {# string matches.} other {# strings match.}}",
    id: "iAKjlV0FUm",
    description: "Find and replace result summary",
  },
  replaceableSummary: {
    defaultMessage:
      "{count, plural, =0 {None can be replaced.} one {# string can be replaced.} other {# strings can be replaced.}}",
    id: "jkWnZX96/E",
    description: "How many matching strings a Replace all would change",
  },
  truncated: {
    defaultMessage:
      "Only the first matches are listed. Replace them, then find again, or narrow the scope.",
    id: "2Bisjo/k/2",
    description: "Shown when a find matched more strings than one preview lists",
  },
  noMatches: {
    defaultMessage: "No matches.",
    id: "vokhmKrrOG",
    description: "Shown when a find matched nothing",
  },
  sourceOnly: {
    defaultMessage: "Source text is only searched. Replace works on translations.",
    id: "S9RqvT0I7M",
    description: "Shown when finding in source text, where nothing is replaced",
  },
  cannotEdit: {
    defaultMessage: "You can find text here but not replace it.",
    id: "U3qCs3yein",
    description: "Shown when the person may not edit translations in this language",
  },
  matchPosition: {
    defaultMessage: "{current} of {total}",
    id: "DeiNKMZ0XU",
    description: "Position of the selected match while stepping through matches",
  },
  skipReasonLocked: {
    defaultMessage: "Locked",
    id: "9lRa2EbGin",
    description: "Badge on a match a replace leaves alone because the string is locked",
  },
  skipReasonHidden: {
    defaultMessage: "Hidden",
    id: "N/lavfUscj",
    description: "Badge on a match a replace leaves alone because the string is hidden",
  },
  skipReasonApproved: {
    defaultMessage: "Approved",
    id: "4pwixp2rBQ",
    description:
      "Badge on a match a replace leaves alone because the translation is approved and the person cannot approve",
  },
  skipReasonSourceReview: {
    defaultMessage: "Source to review",
    id: "qu16O/bGkr",
    description:
      "Badge on a match a replace leaves alone because the string's source text waits for approval",
  },
  skipReasonQa: {
    defaultMessage: "Fails QA",
    id: "nHTiBbgdUS",
    description:
      "Badge on a match a replace leaves alone because the new text would break a placeholder, tag or ICU message, or fail a Must fix check such as the character limit",
  },
  replace: {
    defaultMessage: "Replace",
    id: "o0p4MwAdQL",
    description: "Button that replaces the selected match and moves to the next",
  },
  skip: {
    defaultMessage: "Skip",
    id: "028340Gmw0",
    description: "Button that moves to the next match without replacing",
  },
  replaceAll: {
    defaultMessage: "Replace all ({count})",
    id: "9iOcViVbp8",
    description: "Button that replaces every replaceable match. {count} is the number of strings.",
  },
  confirm: {
    defaultMessage: "Replace",
    id: "2Md7ivMMzu",
    description: "Button that confirms Replace all",
  },
  cancel: {
    defaultMessage: "Cancel",
    id: "CN1y9QWC/4",
    description: "Button that cancels Replace all, or closes the dialog",
  },
  replaced: {
    defaultMessage:
      "{count, plural, =0 {Nothing was replaced.} one {Replaced in # string.} other {Replaced in # strings.}}",
    id: "vz2WOK4txc",
    description: "Toast after a replace. {count} is the number of strings changed.",
  },
  replacedSkipped: {
    defaultMessage: "{count, plural, one {# string was} other {# strings were}} left alone.",
    id: "gx5LrzOS/k",
    description: "Added to the toast after a replace when some strings were not changed",
  },
  undo: {
    defaultMessage: "Undo",
    id: "Q97vwo40TG",
    description: "Toast action that undoes a replace",
  },
  undone: {
    defaultMessage: "Replace undone.",
    id: "ge/dliglyb",
    description: "Toast after undoing a replace",
  },
  invalidPattern: {
    defaultMessage: "The regular expression is not valid.",
    id: "Qx7DPaZsF0",
    description: "Error when the find text is not a valid regular expression",
  },
  findFailed: {
    defaultMessage: "Couldn't find matches. Try again.",
    id: "GYepYikZS+",
    description: "Error when finding matches failed",
  },
  replaceFailed: {
    defaultMessage: "Couldn't replace the text. Try again.",
    id: "H2dy6mXqYO",
    description: "Error when a replace failed",
  },
  undoFailed: {
    defaultMessage: "Couldn't undo the replace.",
    id: "mbSTOS6R/F",
    description: "Error when undoing a replace failed",
  },
  leftAlone: {
    defaultMessage: "{count, plural, one {# string is} other {# strings are}} left alone.",
    id: "sPCflHyJu8",
    description:
      "Find and replace: how many matching strings a replace doesn't change. The reasons follow",
  },
  skipReasonCount: {
    defaultMessage: "{reason}: {count, number}",
    id: "Ba18sYdtIi",
    description:
      "Find and replace: how many strings are left alone for one reason, such as Locked: 3",
  },
  optionsLabel: {
    defaultMessage: "Options",
    id: "dZj1jJcpe0",
    description: "Label of the row with Match case, Whole word and Regular expression",
  },
  confirmReplaceAllTitle: {
    defaultMessage: "Replace in {count, plural, one {# string} other {# strings}}?",
    id: "I7iev16Fy0",
    description: "Question before Replace all changes the strings",
  },
  confirmReplaceAllDescription: {
    defaultMessage: "Approved strings stay approved. The others go back to needs review.",
    id: "x5tljdoxUR",
    description:
      "What Replace all does. Only people who can approve reach approved strings; for others they are left alone.",
  },
});
