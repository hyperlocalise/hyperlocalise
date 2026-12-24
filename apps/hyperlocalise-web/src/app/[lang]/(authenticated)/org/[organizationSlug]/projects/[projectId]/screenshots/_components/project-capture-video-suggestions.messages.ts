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

export const projectCaptureVideoSuggestionsMessages = defineMessages({
  title: {
    defaultMessage: "Suggested strings",
    id: "6wcJYs8749",
    description: "Heading of the strings found automatically in a recording",
  },
  help: {
    defaultMessage:
      "Finds text in the recording that matches your strings. Nothing is marked until you accept it.",
    id: "5L8ujKIfnH",
    description: "Help under the heading of the strings found automatically in a recording",
  },
  search: {
    defaultMessage: "Suggest strings",
    id: "CGsDBRyF9W",
    description: "Button that looks for the project's strings in a recording",
  },
  searchAgain: {
    defaultMessage: "Suggest again",
    id: "yT1QuvIRxL",
    description: "Button that looks for the project's strings in a recording once more",
  },
  reading: {
    defaultMessage: "Reading the recording",
    id: "HBqZ8s4NdU",
    description: "Progress label while the browser goes through a recording picture by picture",
  },
  readingSlow: {
    defaultMessage: "Keep this window open until the recording is read.",
    id: "UPfYctY5pA",
    description: "Hint shown when reading a recording takes long",
  },
  uploading: {
    defaultMessage: "Uploading pictures of the recording",
    id: "kbT4NohABC",
    description: "Progress label while pictures taken from a recording are uploaded",
  },
  searching: {
    defaultMessage: "Looking for your strings",
    id: "P9zxMPreIL",
    description: "Progress label while the pictures of a recording are searched for strings",
  },
  searchingSlow: {
    defaultMessage: "You can close this window. The suggestions will be here when you come back.",
    id: "UaY7itYPRb",
    description: "Hint shown when the search for strings in a recording takes long",
  },
  countToCheck: {
    defaultMessage: "{count, plural, one {# suggestion to check} other {# suggestions to check}}",
    id: "OLcTq+CyzF",
    description: "Number of suggested strings of a recording that nobody decided on yet",
  },
  nothingLeft: {
    defaultMessage:
      "No suggestions to check. Strings you marked or dismissed at a time aren't suggested there again.",
    id: "umioFmHKcT",
    description: "Shown when a search of a recording is done and no suggestion is open",
  },
  failed: {
    defaultMessage: "Couldn't search the recording for strings",
    id: "AA2XTz6ghz",
    description: "Title of the notice that the search for strings in a recording failed",
  },
  failedReason: {
    defaultMessage: "The search didn't finish. Try again.",
    id: "z7Lp0DzzGn",
    description: "Reason shown when the search for strings in a recording failed or got lost",
  },
  failedTooManyStrings: {
    defaultMessage: "This branch has too many strings to search. Add the strings by hand.",
    id: "wUOywc8QNv",
    description: "Reason shown when a branch has more strings than the search can compare",
  },
  failedAiDisabled: {
    defaultMessage: "AI was switched off before the search finished.",
    id: "fDUia20nC3",
    description: "Reason shown when AI was switched off while a recording was searched",
  },
  videoUnreadable: {
    defaultMessage:
      "This browser can't read the recording. Try another browser, or add the strings by hand.",
    id: "rpmw6SNaUP",
    description: "Reason shown when the browser cannot decode a recording to search it",
  },
  clearMatch: {
    defaultMessage: "Clear match",
    id: "HrrWQw5m3E",
    description: "Label of a suggested string whose text on screen is the same as the string",
  },
  needsCheck: {
    defaultMessage: "Check the string",
    id: "HT+YePx0nR",
    description:
      "Label of a suggested string that several strings match or whose text on screen differs a little",
  },
  stringChoice: {
    defaultMessage: "String on screen at {start}",
    id: "c3ow5EPHKD",
    description:
      "Accessible name of the list of strings that match the same text on screen, with its start time",
  },
  accept: {
    defaultMessage: "Accept",
    id: "lzv8OhvBQf",
    description: "Button that marks a suggested string as on screen in a recording",
  },
  acceptLabel: {
    defaultMessage: "Accept {text} at {start}",
    id: "CUCX988GQA",
    description:
      "Accessible name of the button that accepts a suggested string: its source text and start time",
  },
  acceptClear: {
    defaultMessage: "Accept {count, plural, one {# clear match} other {# clear matches}}",
    id: "GrOlfhSGa5",
    description: "Button that accepts every suggested string that is a clear match",
  },
  edit: {
    defaultMessage: "Edit",
    id: "5Kh1Rbw99/",
    description: "Button that opens the times and the string of a suggestion for correction",
  },
  editLabel: {
    defaultMessage: "Edit {text} at {start}",
    id: "IsGp+p5bU6",
    description:
      "Accessible name of the button that corrects a suggested string: its source text and start time",
  },
  editHelp: {
    defaultMessage: "Change the times and accept, or bind another string at these times.",
    id: "JG7RPWZrEv",
    description: "Help above the fields that correct a suggested string of a recording",
  },
  dismiss: {
    defaultMessage: "Dismiss",
    id: "ZP+DtIAjxe",
    description: "Button that removes a suggested string of a recording",
  },
  dismissLabel: {
    defaultMessage: "Dismiss {text} at {start}",
    id: "NGQa8hdVTS",
    description:
      "Accessible name of the button that dismisses a suggested string: its source text and start time",
  },
});
