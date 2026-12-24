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

export const tmFindReplaceMessages = defineMessages({
  title: {
    defaultMessage: "Find and replace",
    id: "8TjaqQHrjp",
    description: "Title of the find and replace dialog of a translation memory",
  },
  description: {
    defaultMessage:
      "Change a word or phrase in many entries of this memory at once. Changed entries go back to draft for review.",
    id: "T66KUlBUcv",
    description: "Description of the find and replace dialog of a translation memory",
  },
  findLabel: {
    defaultMessage: "Find",
    id: "tY6G1uLWP9",
    description: "Label of the field with the text to find in a translation memory",
  },
  replaceLabel: {
    defaultMessage: "Replace with",
    id: "dBLcu8rC3K",
    description: "Label of the field with the text to put in place of the found text",
  },
  fieldLabel: {
    defaultMessage: "Look in",
    id: "IG7DGUoUWw",
    description:
      "Label of the choice between changing the translations or the source texts of a translation memory",
  },
  fieldTarget: {
    defaultMessage: "Translations",
    id: "xO8o+M+7f8",
    description: "Find and replace option: change the translations of memory entries",
  },
  fieldSource: {
    defaultMessage: "Source",
    id: "U6gKeaJ24q",
    description: "Find and replace option: change the source texts of memory entries",
  },
  matchCase: {
    defaultMessage: "Match case",
    id: "O2g9Hc7ySZ",
    description: "Find and replace option: only match the same upper and lower case",
  },
  wholeWord: {
    defaultMessage: "Whole word",
    id: "pHo4oAUozU",
    description: "Find and replace option: only match whole words",
  },
  onlyFiltered: {
    defaultMessage: "Only entries that match the list’s filters",
    id: "w6B7MMGrgq",
    description:
      "Find and replace option, shown when the entry list is filtered: leave the other entries of the memory alone",
  },
  find: {
    defaultMessage: "Find",
    id: "lVQ/Qf3o+u",
    description: "Button that shows which memory entries a find and replace would change",
  },
  finding: {
    defaultMessage: "Finding…",
    id: "bvoGpXDWz7",
    description: "Label on the Find button while the memory entries are searched",
  },
  noMatches: {
    defaultMessage: "No entry would change.",
    id: "UMAgTizyd1",
    description: "Shown when a find and replace would change no memory entry",
  },
  summary: {
    defaultMessage:
      "{count, plural, one {# entry changes.} other {# entries change.}} You can’t undo this.",
    id: "7NRfPuPLjs",
    description: "Above the preview of a find and replace; {count} is how many entries it changes",
  },
  summaryTruncated: {
    defaultMessage:
      "{count, plural, one {More than # entry changes.} other {More than # entries change.}} You can’t undo this.",
    id: "hE73pIXCsA",
    description:
      "Above the preview of a find and replace that changes more entries than were counted",
  },
  samples: {
    defaultMessage: "The first {count, plural, one {#} other {#}} are listed here.",
    id: "yuyQVC75xb",
    description:
      "After the number of entries a find and replace changes, when only some are listed",
  },
  previewSkipped: {
    defaultMessage:
      "{count, plural, one {# more entry has this text but stays as it is, because it would be empty or too long.} other {# more entries have this text but stay as they are, because they would be empty or too long.}}",
    id: "xc6kvkNPMW",
    description: "Below the number of entries a find and replace changes",
  },
  before: {
    defaultMessage: "Before:",
    id: "dtFxVKOs+M",
    description:
      "For screen readers, before the current text of an entry in a find and replace preview",
  },
  after: {
    defaultMessage: "After:",
    id: "8SrtCpvFjS",
    description:
      "For screen readers, before the new text of an entry in a find and replace preview",
  },
  replace: {
    defaultMessage:
      "{count, plural, =0 {Replace} one {Replace in # entry} other {Replace in # entries}}",
    id: "RCVo2UlkZj",
    description: "Button that runs a find and replace; {count} is how many entries it changes",
  },
  replaceAll: {
    defaultMessage: "Replace in all entries",
    id: "5HgBw6wvOV",
    description: "Button that runs a find and replace that changes more entries than were counted",
  },
  replacing: {
    defaultMessage: "Replacing",
    id: "YhHS3f0ahL",
    description: "Label beside the count while a find and replace changes memory entries",
  },
  replacingHint: {
    defaultMessage: "If you stop, entries already changed stay changed.",
    id: "rv+40K7N1P",
    description: "Below the progress of a find and replace in a translation memory",
  },
  cancel: {
    defaultMessage: "Cancel",
    id: "llo2lrEfU8",
    description: "Button that closes the find and replace dialog of a translation memory",
  },
  replaced: {
    defaultMessage:
      "{count, plural, one {Changed # entry. It is a draft now.} other {Changed # entries. They are drafts now.}}",
    id: "yzstRYXk4Q",
    description: "Toast after a find and replace in a translation memory",
  },
  stopped: {
    defaultMessage:
      "{count, plural, one {Stopped after changing # entry.} other {Stopped after changing # entries.}}",
    id: "6UXy2IeTkU",
    description: "Toast after a find and replace in a translation memory was stopped part way",
  },
  skipped: {
    defaultMessage:
      "{count, plural, one {# entry stayed as it was: it would be empty or too long, lose a placeholder or tag, or be the same as another entry.} other {# entries stayed as they were: they would be empty or too long, lose a placeholder or tag, or be the same as another entry.}}",
    id: "ouSIrZKycL",
    description: "Added to the toast after a find and replace that left some entries alone",
  },
  findFailed: {
    defaultMessage: "Couldn't search the memory. Try again.",
    id: "FM1ocedxgI",
    description: "Error when the preview of a find and replace failed",
  },
  replaceFailed: {
    defaultMessage: "Couldn't replace the text. Try again.",
    id: "nGczJEEeS1",
    description: "Error when a find and replace in a translation memory failed",
  },
  interrupted: {
    defaultMessage:
      "{count, plural, one {# entry was changed before this failed: {reason}} other {# entries were changed before this failed: {reason}}}",
    id: "3jSxBfI7ub",
    description: "Error when a find and replace failed after it had changed some entries",
  },
  fieldBoth: {
    defaultMessage: "Both",
    id: "yVPut5fcPg",
    description: "Find and replace option: look in the source texts and the translations",
  },
  localeLabel: {
    defaultMessage: "Target locale",
    id: "n3tju/iRqb",
    description: "Label of the find and replace choice of one target locale",
  },
  allLocales: {
    defaultMessage: "Every locale",
    id: "CFqyqqJKTe",
    description: "Find and replace option: do not limit it to one target locale",
  },
  previewSkippedMarkup: {
    defaultMessage:
      "{count, plural, one {# more entry stays as it is, because a placeholder or tag in it would change.} other {# more entries stay as they are, because a placeholder or tag in them would change.}}",
    id: "IDKH1dDQbL",
    description:
      "Below the preview of a find and replace: entries with the text inside a placeholder or tag, or whose replacement holds one",
  },
  history: {
    defaultMessage: "Each change is saved in the entry’s history.",
    id: "VJzWTS+WqX",
    description: "Below the options of a find and replace in a translation memory",
  },
});
