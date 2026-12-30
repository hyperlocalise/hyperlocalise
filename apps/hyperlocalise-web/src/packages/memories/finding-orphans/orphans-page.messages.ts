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

export const orphansPageMessages = defineMessages({
  title: {
    defaultMessage: "No longer in a project",
    id: "+3dNmOxPpi",
    description:
      "Title of the page with translation memory entries whose source text no project has any more",
  },
  description: {
    defaultMessage:
      "The text these entries came from is gone, but translators still get them as suggestions from {memory}.",
    id: "yxL+MQb64u",
    description: "Under the page title. The memory is its name",
  },
  projectDeleted: {
    defaultMessage: "Project deleted ({count, number})",
    id: "Ny7OSYuaSD",
    description: "View of entries whose project was deleted, with their number",
  },
  textRemoved: {
    defaultMessage: "Text removed ({count, number})",
    id: "gt0gqnGLme",
    description: "View of entries whose string was taken out of its file, with their number",
  },
  textChanged: {
    defaultMessage: "Text changed ({count, number})",
    id: "I0QDqbrzYX",
    description: "View of entries whose string has a new source text, with their number",
  },
  projectDeletedHint: {
    defaultMessage: "These came from a project that was deleted.",
    id: "Qb96vQdKXP",
    description: "Above the list of entries whose project was deleted",
  },
  textRemovedHint: {
    defaultMessage: "These strings are no longer in their files.",
    id: "2RtsBWESs4",
    description: "Above the list of entries whose string was taken out of its file",
  },
  textChangedHint: {
    defaultMessage:
      "These strings have new wording now. Keep an entry if its translation still helps with the new text.",
    id: "Ft47WGgu6A",
    description: "Above the list of entries whose string has a new source text",
  },
  views: {
    defaultMessage: "Why the text is gone",
    id: "klkW4TkLSv",
    description: "Names the group of views: project deleted, text removed and text changed",
  },
  textColumn: {
    defaultMessage: "Text",
    id: "ILmk0UP2km",
    description: "Column with the source text of an entry",
  },
  oldTextColumn: {
    defaultMessage: "Old text",
    id: "S4a6GGxzaX",
    description: "Column with the source text that a string had before",
  },
  newTextColumn: {
    defaultMessage: "New text",
    id: "5SLOsTb4IB",
    description: "Column with the source text that the string has now",
  },
  translationColumn: {
    defaultMessage: "Translation",
    id: "b2DQBdfcYj",
    description: "Column with the translation of an entry",
  },
  projectColumn: {
    defaultMessage: "Project",
    id: "9yB1ebcBET",
    description: "Column with the project that an entry came from",
  },
  languageColumn: {
    defaultMessage: "Language",
    id: "QQ+CURutiU",
    description: "Column with the target language of an entry",
  },
  suggestedColumn: {
    defaultMessage: "Last suggested",
    id: "ZdiTukFPjF",
    description: "Column that says when translators last got the entry as a suggestion",
  },
  neverSuggested: {
    defaultMessage: "Not suggested yet",
    id: "MlJMlB4vsv",
    description: "Read out where an entry was never suggested to a translator",
  },
  selectEntry: {
    defaultMessage: "Select {text}",
    id: "2B5MFVgvAb",
    description: "Names the checkbox of an entry. The text is its source text",
  },
  selectAll: {
    defaultMessage: "Select every entry shown",
    id: "8v7DCGsEoA",
    description: "Names the checkbox in the heading of the list",
  },
  export: {
    defaultMessage: "Export",
    id: "WdVh0InXWE",
    description: "Button that exports the selected entries",
  },
  delete: {
    defaultMessage: "Delete",
    id: "+lzUdt13q8",
    description: "Button that deletes the selected entries, after a question",
  },
  loading: {
    defaultMessage: "Looking for entries",
    id: "ytLt/gBcs0",
    description: "Read out while the page looks for entries whose text is gone",
  },
  loadFailed: {
    defaultMessage: "Couldn't load the entries",
    id: "TYNRMSQgqg",
    description: "Title when the entries whose text is gone did not load",
  },
  readOnlyTitle: {
    defaultMessage: "You can't delete entries of this translation memory",
    id: "fAP5Kt8J3O",
    description: "Title for people who may not delete entries",
  },
  readOnlyDescription: {
    defaultMessage: "Ask an admin of the workspace to clean it up.",
    id: "+KySFd0RXA",
    description: "Tells people who may not delete entries whom to ask",
  },
  noneTitle: {
    defaultMessage: "Every text is still in a project",
    id: "q4MAyyCiL5",
    description: "Title when no entry has lost its source text",
  },
  noneDescription: {
    defaultMessage: "Entries that were imported or added by hand are never listed here.",
    id: "5I0e+nCzD9",
    description: "Under the title when no entry has lost its source text",
  },
  openMemory: {
    defaultMessage: "Open translation memory",
    id: "djYu9cXjja",
    description: "Button that goes to the translation memory",
  },
});
