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

export const chooseTranslationsPageMessages = defineMessages({
  title: {
    defaultMessage: "Same text, different translations",
    id: "7hji1Kqd+I",
    description:
      "Title of the page where people pick which translation of a text a translation memory suggests",
  },
  description: {
    defaultMessage:
      "{memory} has more than one translation for these texts. Choose the one translators should see.",
    id: "9l8J5cvqxz",
    description: "Under the page title. The memory is its name",
  },
  loading: {
    defaultMessage: "Loading texts",
    id: "JCpMFYo1AF",
    description: "Read out while the page loads",
  },
  loadFailed: {
    defaultMessage: "Couldn't load the texts",
    id: "5jrpx2qmza",
    description: "Title when the texts with different translations did not load",
  },
  readOnlyTitle: {
    defaultMessage: "You can't review this translation memory",
    id: "RL4tm558PA",
    description: "Title for people who may not change entries of a translation memory",
  },
  readOnlyDescription: {
    defaultMessage: "Ask an admin of the workspace to clean it up.",
    id: "ljvH6l3YdJ",
    description: "Tells people who may not review entries whom to ask",
  },
  language: {
    defaultMessage: "Language",
    id: "lnuvf28YMA",
    description: "Label of the filter for the language of the translations",
  },
  allLanguages: {
    defaultMessage: "All languages",
    id: "KBOL/5cIM5",
    description: "Filter option that shows texts of every language",
  },
  noneTitle: {
    defaultMessage: "Every text has one translation",
    id: "8c/r/wuQdf",
    description: "Title when no text has different translations",
  },
  noneDescription: {
    defaultMessage: "There is nothing to choose here.",
    id: "uZwDe2fJo8",
    description: "Under the title when no text has different translations",
  },
  doneTitle: {
    defaultMessage: "Every text is settled",
    id: "c2IwrIifw/",
    description: "Title when people chose a translation for every text",
  },
  doneArchived: {
    defaultMessage:
      "{count, plural, =0 {You kept every translation.} one {You archived # entry. Translators no longer see it as a suggestion.} other {You archived # entries. Translators no longer see them as suggestions.}}",
    id: "eptaFH7I9i",
    description: "What people did, when no text is left. Entries are of a translation memory",
  },
  backToMemory: {
    defaultMessage: "Back to the translation memory",
    id: "R71k1IIL0d",
    description: "Button that goes back to the translation memory",
  },
  decideFailed: {
    defaultMessage: "Couldn't save your choice for “{text}”",
    id: "jy1Om7Prvl",
    description: "Title when a choice was not saved. The text is the source text",
  },
  undoFailed: {
    defaultMessage: "Couldn't undo",
    id: "Hm4p88E3Jk",
    description: "Title when an undo was not saved",
  },
  archiveDraftsFailed: {
    defaultMessage: "Couldn't archive the drafts",
    id: "PhRrb5L0hj",
    description: "Title when archiving all drafts failed",
  },
  reloadFailed: {
    defaultMessage: "Couldn't load the texts again",
    id: "W7lqkWAp1C",
    description: "Title when loading the texts again failed",
  },
  reload: {
    defaultMessage: "Reload",
    id: "gZXVSnVhpc",
    description: "Button that loads the texts again after somebody else changed them",
  },
  loadingMore: {
    defaultMessage: "Loading more texts",
    id: "QsuUVx45S2",
    description: "Read out while the next texts load",
  },
});
