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

export const jobUrgentFieldMessages = defineMessages({
  mark: {
    defaultMessage: "Mark as urgent",
    id: "UNWiCdovBY",
    description: "Button that marks a job, or a file in a job, as urgent",
  },
  markFileAria: {
    defaultMessage: "Mark {file} as urgent",
    id: "EFBEHZSzr/",
    description: "Accessible label of the button that marks a file in a job as urgent",
  },
  unmarkAria: {
    defaultMessage: "Urgent, remove the mark",
    id: "6pS3nvSnB6",
    description: "Accessible label of the button that takes the urgent mark off a job",
  },
  unmarkFileAria: {
    defaultMessage: "Urgent, remove the mark from {file}",
    id: "M42JOneDH+",
    description: "Accessible label of the button that takes the urgent mark off a file in a job",
  },
  marked: {
    defaultMessage: "Marked as urgent",
    id: "KRE34OvEGm",
    description: "Toast after marking a job, or a file in a job, as urgent",
  },
  unmarked: {
    defaultMessage: "No longer urgent",
    id: "NhzwnJm4q7",
    description: "Toast after taking the urgent mark off a job, or a file in a job",
  },
  saveFailed: {
    defaultMessage: "Could not change the urgent mark",
    id: "WL+HiBejgB",
    description: "Error toast when marking a job or file as urgent, or taking the mark off, failed",
  },
  alreadyClosed: {
    defaultMessage: "This job is already finished, so it can't be marked as urgent",
    id: "n1iaynvzOI",
    description: "Error toast when someone else finished the job before it was marked as urgent",
  },
  filesHeading: {
    defaultMessage: "Files in this job",
    id: "Sfa7IfkkuL",
    description: "Heading over the files that the chosen strings of a job are in",
  },
  fileStrings: {
    defaultMessage: "{count, plural, one {# string} other {# strings}}",
    id: "G+kS6Ywt6l",
    description: "How many strings of a file are in the job",
  },
  showAllFiles: {
    defaultMessage: "{count, plural, one {Show # file} other {Show all # files}}",
    id: "IGtPtUjuW9",
    description: "Button under a long list of the files in a job",
  },
});
