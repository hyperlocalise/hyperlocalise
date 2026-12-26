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
    defaultMessage: "Mark as urgent: {file}",
    id: "wDWWJyXaEz",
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
  saveFailed: {
    defaultMessage: "Couldn't change the urgent mark",
    id: "puEXGKViku",
    description: "Error toast when marking a job or file as urgent, or taking the mark off, failed",
  },
  alreadyClosed: {
    defaultMessage: "This job is already finished, so it can't be marked as urgent",
    id: "n1iaynvzOI",
    description: "Error toast when someone else finished the job before it was marked as urgent",
  },
});
