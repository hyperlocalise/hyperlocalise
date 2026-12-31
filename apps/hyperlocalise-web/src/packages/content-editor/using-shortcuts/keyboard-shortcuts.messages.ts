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

export const contentEditorShortcutsDialogMessages = defineMessages({
  title: {
    defaultMessage: "Keyboard shortcuts",
    id: "fmHJLMYbQV",
    description: "Title of the Content Editor keyboard shortcuts dialog",
  },
  description: {
    defaultMessage: "Shortcuts work while you edit a string.",
    id: "ZJeMLihOyK",
    description: "Description of the Content Editor keyboard shortcuts dialog",
  },
  alternateShortcut: {
    defaultMessage: "or",
    id: "fC5ypafpDV",
    description: "Separator between two key combinations that trigger the same shortcut",
  },
  approve: {
    defaultMessage: "Approve string",
    id: "qAQXdmfmq+",
    description: "Keyboard shortcuts dialog row for approving the current string",
  },
  previous: {
    defaultMessage: "Previous string",
    id: "AtXAhlt1Vc",
    description: "Keyboard shortcuts dialog row for moving to the previous string",
  },
  next: {
    defaultMessage: "Next string",
    id: "CxBkPTcIQP",
    description: "Keyboard shortcuts dialog row for moving to the next string",
  },
  findContext: {
    defaultMessage: "Find context",
    id: "d3L1baYy7c",
    description: "Keyboard shortcuts dialog row for looking up repository context",
  },
  findReplace: {
    defaultMessage: "Find and replace",
    id: "MkJXHfyEIX",
    description: "Keyboard shortcuts dialog row for opening find and replace",
  },
  searchTranslationMemory: {
    defaultMessage: "Search translations for the selected text",
    id: "wMw+IKUiyZ",
    description:
      "Keyboard shortcuts dialog row for searching the translation memory, glossaries and translated strings for the selected words",
  },

  openShortcuts: {
    defaultMessage: "Show keyboard shortcuts",
    id: "/TFjPTBnks",
    description: "Keyboard shortcuts dialog row for opening this dialog",
  },
  exitSelection: {
    defaultMessage: "Exit bulk selection",
    id: "+XceZn1/ER",
    description: "Keyboard shortcuts dialog row for leaving bulk selection mode",
  },
  showHintBar: {
    defaultMessage: "Show shortcut hints below the editor",
    id: "wSzothE8ek",
    description: "Toggle in the shortcuts dialog for the editor shortcut hint strip",
  },
  holdToReveal: {
    defaultMessage: "Hold {key} to see shortcuts next to buttons.",
    id: "omy5y6OpyC",
    description:
      "Tip in the shortcuts dialog. {key} is the Command key on Mac or Ctrl elsewhere, held down to reveal shortcut badges",
  },
  groupEditing: {
    defaultMessage: "Editing",
    id: "EX5VTr5svf",
    description: "Keyboard shortcuts dialog section for actions on the current translation",
  },
  groupNavigation: {
    defaultMessage: "Navigation",
    id: "1oPWgOArxL",
    description: "Keyboard shortcuts dialog section for moving between strings",
  },
  groupWorkspace: {
    defaultMessage: "Workspace",
    id: "kmJ1dyJfEZ",
    description: "Keyboard shortcuts dialog section for panels, search, and dialogs",
  },
  saveDraft: {
    defaultMessage: "Save as draft",
    id: "SjMR/pn7Sj",
    description: "Keyboard shortcuts dialog row for saving the current translation as a draft",
  },
  previousUntranslated: {
    defaultMessage: "Previous untranslated string",
    id: "Ew6icN4mB3",
    description:
      "Keyboard shortcuts dialog row for jumping back to the previous untranslated string",
  },
  nextUntranslated: {
    defaultMessage: "Next untranslated string",
    id: "geJeKohJDH",
    description: "Keyboard shortcuts dialog row for jumping to the next untranslated string",
  },
  copySource: {
    defaultMessage: "Copy source into translation",
    id: "2naYn8OhpC",
    description: "Keyboard shortcuts dialog row for copying the source text into the translation",
  },
  splitSegment: {
    defaultMessage: "Split string",
    id: "UnRTXkWAMY",
    description: "Keyboard shortcuts dialog row for splitting the current segment in two",
  },
  joinSegmentWithNext: {
    defaultMessage: "Join with next string",
    id: "GZtzmKC7nF",
    description: "Keyboard shortcuts dialog row for joining the current segment with the next one",
  },
  switchLetterCase: {
    defaultMessage: "Switch between small and capital letters",
    id: "PddF17gtzK",
    description:
      "Keyboard shortcuts dialog row for changing the selected text, or the word at the cursor, to small letters, a first capital or all capitals",
  },
  insertNextTag: {
    defaultMessage: "Insert next tag, placeholder or number",
    id: "SHWuBCDMAg",
    description:
      "Keyboard shortcuts dialog row for inserting the first tag, placeholder or number of the source that the translation lacks",
  },
  insertAllTags: {
    defaultMessage: "Insert all missing tags and placeholders",
    id: "eMx35g2618",
    description:
      "Keyboard shortcuts dialog row for inserting every tag and placeholder of the source that the translation lacks",
  },
  removeAllTags: {
    defaultMessage: "Remove all tags and placeholders",
    id: "ZDJ8hFGFxd",
    description:
      "Keyboard shortcuts dialog row for removing every tag and placeholder from the translation",
  },
  dictate: {
    defaultMessage: "Dictate the translation",
    id: "mJvmrPIuKn",
    description: "Keyboard shortcuts dialog row for starting or stopping a spoken translation",
  },
  clearTarget: {
    defaultMessage: "Clear translation",
    id: "eWNRKPdE2G",
    description: "Keyboard shortcuts dialog row for clearing the current translation",
  },
  useSuggestion: {
    defaultMessage: "Use translation memory match 1–3",
    id: "hEZ5a5ZO9w",
    description:
      "Keyboard shortcuts dialog row for applying one of the first three translation memory matches",
  },
  aiSuggestion: {
    defaultMessage: "Get an AI suggestion, then use it",
    id: "KBn+QsG1PS",
    description:
      "Keyboard shortcuts dialog row: the first press asks AI for a translation, the second puts it in",
  },
  searchStrings: {
    defaultMessage: "Search strings",
    id: "iBeDAhz+Sv",
    description: "Keyboard shortcuts dialog row for focusing the string search box",
  },
  clearFilters: {
    defaultMessage: "Clear filters",
    id: "aE+MWtKxPL",
    description: "Keyboard shortcuts dialog row for taking every filter off the list of strings",
  },
  toggleFilesPanel: {
    defaultMessage: "Show or hide files panel",
    id: "5e9bzaPtZE",
    description: "Keyboard shortcuts dialog row for toggling the file tree panel",
  },
  toggleDetailsPanel: {
    defaultMessage: "Show or hide details panel",
    id: "Sdt1zO7EDS",
    description: "Keyboard shortcuts dialog row for toggling the string details panel",
  },
  addComment: {
    defaultMessage: "Write a comment",
    id: "+F5FHObn7V",
    description: "Keyboard shortcuts dialog row for focusing the comment box",
  },
  focusPanel: {
    defaultMessage: "Go to panel 1–9",
    id: "40iJXLeUwP",
    description:
      "Keyboard shortcuts dialog row for moving focus to the first, second, … ninth panel on screen in the content editor",
  },
  toggleBottomPanel: {
    defaultMessage: "Show or hide bottom panel",
    id: "hXwMKn3UCt",
    description:
      "Keyboard shortcuts dialog row for collapsing or opening the panels below the editor",
  },
  maximizeCenter: {
    defaultMessage: "Maximize or restore the editor",
    id: "L7ZGuv33tS",
    description:
      "Keyboard shortcuts dialog row for letting the editing area fill the page, hiding the side panels, or bringing them back",
  },
  largerText: {
    defaultMessage: "Larger text",
    id: "O931o1s9YX",
    description:
      "Keyboard shortcuts dialog row for making sources and translations in the editor larger",
  },
  smallerText: {
    defaultMessage: "Smaller text",
    id: "aVJYQNqU18",
    description:
      "Keyboard shortcuts dialog row for making sources and translations in the editor smaller",
  },
  resetLayout: {
    defaultMessage: "Reset layout",
    id: "HwZJ8SbBa5",
    description:
      "Keyboard shortcuts dialog row for putting every content editor panel back where it started",
  },
});
