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

export const sampleCardMessages = defineMessages({
  title: {
    defaultMessage: "Quality check",
    id: "Sk4QeFO+NO",
    description: "Title of the card on a finished translation task about checking part of it",
  },
  offer: {
    defaultMessage: "Have a second person check some of the strings before you deliver.",
    id: "vyQvWphqHJ",
    description: "Text of the Quality check card before any check",
  },
  start: {
    defaultMessage: "Check a sample",
    id: "Hbl1HydCtj",
    description: "Button that opens the dialog to give part of a finished task to a reviewer",
  },
  checkAnother: {
    defaultMessage: "Check another language",
    id: "9ZLhjlAqxQ",
    description: "Button that opens the Check a sample dialog when one language has a sample",
  },
  notStarted: {
    defaultMessage: "Not started",
    id: "1t4GqXGtMq",
    description: "The reviewer has checked nothing yet",
  },
  nobody: {
    defaultMessage: "No reviewer",
    id: "ydpVWhxdl8",
    description: "Shown for a quality sample whose reviewer left the workspace",
  },
  checking: {
    defaultMessage: "Being checked",
    id: "5kdgtCGf3v",
    description: "Status: a reviewer is checking the sample",
  },
  progress: {
    defaultMessage:
      "{checked, number} of {total, plural, one {# string} other {# strings}} checked. The score shows when the reviewer finishes.",
    id: "40x+//dWlv",
    description: "How far a reviewer is with a quality sample",
  },
  openCheck: {
    defaultMessage: "Start checking",
    id: "/7Gl1QPfY+",
    description: "Link to the page where the reviewer checks the sample",
  },
  goOn: {
    defaultMessage: "Go on checking",
    id: "1JkXzwr3dK",
    description: "Link to the page where the reviewer checks the sample, once some is done",
  },
  seeStrings: {
    defaultMessage: "See the strings",
    id: "dkFxDy5j5O",
    description: "Link from a finished quality sample to its strings and the errors in them",
  },
  checkedBy: {
    defaultMessage: "Checked by {name}",
    id: "aH/Pb1YyLR",
    description: "Who checked a quality sample",
  },
  sendBackToHelp: {
    defaultMessage:
      "The task opens again for {name}, with {errors, plural, one {the error} other {the # errors}} listed on it.",
    id: "r0SqY8ym3O",
    description: "Explains the Send back button of a failed quality sample. {name} translated it",
  },
  sendBack: {
    defaultMessage: "Send back",
    id: "g3yKg2jvWA",
    description: "Button: opens the translation task again",
  },
  sendBackHelp: {
    defaultMessage:
      "The task opens again, with {errors, plural, one {the error} other {the # errors}} listed on it.",
    id: "EluZoFKmls",
    description: "Explains the Send back button of a failed quality sample",
  },
  rest: {
    defaultMessage: "Review the rest",
    id: "GhUPA5N0AG",
    description: "Button: gives every string that nobody has checked to the reviewer",
  },
  restHelp: {
    defaultMessage:
      "{name} gets a proofread task for {strings, plural, one {the # string} other {the # strings}} nobody has checked.",
    id: "KWeftRGauh",
    description: "Explains the Review the rest button of a failed quality sample",
  },
  more: {
    defaultMessage: "Check more",
    id: "auC6QDtywz",
    description: "Button: adds as many random strings again to a quality sample",
  },
  moreHelp: {
    defaultMessage:
      "{strings, plural, one {# more random string} other {# more random strings}}. The score then covers all {words, number} words.",
    id: "G1SL2tBZKw",
    description: "Explains the Check more button of a quality sample",
  },
  action: {
    defaultMessage: "<strong>{action}:</strong> {help}",
    id: "GrwJr/c3Ku",
    description: "One line that explains a button. action is the text of the button",
  },
  sentBackTo: {
    defaultMessage: "Sent back to {name}. The task is open again.",
    id: "y9mio8Dsbt",
    description: "What was done about a failed quality sample",
  },
  sentBack: {
    defaultMessage: "Sent back. The task is open again.",
    id: "ujW1IElXAQ",
    description: "What was done about a failed quality sample when no one person translated it",
  },
  restCreated: {
    defaultMessage:
      "{name} has a proofread task for the other {strings, plural, one {# string} other {# strings}}.",
    id: "aOImzEYC9Q",
    description: "What was done about a failed quality sample",
  },
  restCreatedForNobody: {
    defaultMessage:
      "There is a proofread task for the other {strings, plural, one {# string} other {# strings}}.",
    id: "hnVl83z9RV",
    description:
      "What was done about a failed quality sample whose reviewer has left the workspace since",
  },
  failedToSendBack: {
    defaultMessage: "Couldn't send the task back",
    id: "lgQdv6lCNd",
    description: "Title of the notice shown when a failed quality sample's action did not work",
  },
  failedToCreate: {
    defaultMessage: "Couldn't create the proofread task",
    id: "5ij5Dv2qTS",
    description: "Title of the notice shown when a failed quality sample's action did not work",
  },
  failedToAdd: {
    defaultMessage: "Couldn't add strings",
    id: "3FqZd5O2jt",
    description: "Title of the notice shown when a quality sample could not be made larger",
  },
});
