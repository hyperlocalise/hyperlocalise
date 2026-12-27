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

export const sampleCheckerMessages = defineMessages({
  position: {
    defaultMessage: "String {position, number} of {total, number}",
    id: "dVCGX7ewre",
    description: "Title of the page where a reviewer checks a quality sample one string at a time",
  },
  close: {
    defaultMessage: "Close, and go on later",
    id: "9q/JgM4ABd",
    description: "Icon button that leaves the checking page. The answers so far are saved",
  },
  progress: {
    defaultMessage: "Strings checked",
    id: "UgXe21fPmA",
    description: "What the progress bar measures",
  },
  points: {
    defaultMessage:
      "{points, number} of {allowed, number} points lost. Over that, the sample fails.",
    id: "j1pXxW/kwp",
    description: "Live state of a quality sample. Each error costs points",
  },
  noneAllowed: {
    defaultMessage: "Any error that costs points fails this sample.",
    id: "Pv/CL82Gaf",
    description: "Live state of a small quality sample, or one that needs a perfect score",
  },
  lost: {
    defaultMessage:
      "This sample can't pass any more. {points, number} points lost, {allowed, number} allowed.",
    id: "IdSrrD12f3",
    description: "Live state of a quality sample that lost too many points",
  },
  lostCritical: {
    defaultMessage: "This sample can't pass any more, because of a critical error.",
    id: "RFEwRAhk7N",
    description: "Live state of a quality sample with a critical error",
  },
  stop: {
    defaultMessage: "Stop here",
    id: "U6BVP8ZozW",
    description: "Button that ends the check of a sample that can't pass any more",
  },
  noErrors: {
    defaultMessage: "No errors",
    id: "UccxLN9KAp",
    description: "Button: this translation is fine, go to the next string",
  },
  next: {
    defaultMessage: "Next",
    id: "Rwl7WjBxE6",
    description: "Button that goes to the next string of a sample",
  },
  markError: {
    defaultMessage: "Mark an error",
    id: "G7iTafAYWC",
    description: "Button that opens the form to mark an error in the translation",
  },
  markAnother: {
    defaultMessage: "Mark another",
    id: "WUhja5vk+w",
    description: "Button that opens the form to mark one more error in the same translation",
  },
  back: {
    defaultMessage: "Back",
    id: "eNDtcyClVD",
    description: "Button that goes to the string before",
  },
  shortcuts: {
    defaultMessage: "Check a sample",
    id: "9f5c6R5ZPg",
    description: "Heading of this page's keys in the list of keyboard shortcuts",
  },
  allChecked: {
    defaultMessage: "All {total, plural, one {# string is} other {# strings are}} checked",
    id: "NBusScCPc1",
    description: "Title at the end of a quality check",
  },
  stopped: {
    defaultMessage: "Stop after {checked, plural, one {# string} other {# strings}}?",
    id: "5taeL2MC8b",
    description: "Title when a reviewer ends a quality check early",
  },
  finishHelp: {
    defaultMessage: "Finishing sends the result to the manager. You can't change it after that.",
    id: "0I0NocIPKY",
    description: "Above the Finish check button",
  },
  finish: {
    defaultMessage: "Finish check",
    id: "m7z/R9xyY/",
    description: "Button that sends the result of a quality check to the manager",
  },
  goBack: {
    defaultMessage: "Go back to the strings",
    id: "LsfKLlZ4Sf",
    description: "Button that returns to checking from the end of a quality check",
  },
  failedToSave: {
    defaultMessage: "Couldn't save your answer for string {position, number}",
    id: "lRMN46y4KI",
    description: "Title of the notice shown when an answer of a quality check was not saved",
  },
  openString: {
    defaultMessage: "Go to string {position, number}",
    id: "TXretFqAnh",
    description: "Button in the notice about an answer that was not saved",
  },
  failedToMark: {
    defaultMessage: "Couldn't mark the error",
    id: "L+h5ai0Zki",
    description: "Title of the notice shown when an error of a quality check was not saved",
  },
  failedToRemove: {
    defaultMessage: "Couldn't remove the error",
    id: "TeZjwJhAlw",
    description: "Title of the notice shown when an error of a quality check was not removed",
  },
  failedToFinish: {
    defaultMessage: "Couldn't finish the check",
    id: "6LCt8dyH3v",
    description: "Title of the notice shown when a quality check could not be finished",
  },
  notAllSaved: {
    defaultMessage: "Some answers aren't saved. Go back to the strings and answer them again.",
    id: "RgsTxKCtv0",
    description: "Why a quality check could not be finished",
  },
});
