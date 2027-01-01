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

export const jobDoneChecksGroupMessages = defineMessages({
  heading: {
    defaultMessage: "Before it’s done",
    id: "oX3CSV81QZ",
    description:
      "Heading of the job side panel group with what stops the job from being marked done",
  },
  untranslated: {
    defaultMessage: "Untranslated strings",
    id: "T8pPIFque7",
    description: "Job side panel row for the job's strings that have no translation yet",
  },
  mustFix: {
    defaultMessage: "Must-fix QA issues",
    id: "wBoV2n+nBg",
    description: "Job side panel row for QA issues that have to be fixed before the job is done",
  },
  openQueries: {
    defaultMessage: "Open queries",
    id: "DWq9Krr+UO",
    description: "Job side panel row for the unanswered queries on the job's languages",
  },
  none: {
    defaultMessage: "None",
    id: "gNygWkIOVC",
    description: "Job side panel: nothing of this kind stops the job",
  },
  stringsLeft: {
    defaultMessage: "{count, plural, one {# left} other {# left}}",
    id: "MUR3LwfxTM",
    description: "Job side panel: how many of the job's strings have no translation yet",
  },
  toFix: {
    defaultMessage: "{count, plural, one {# to fix} other {# to fix}}",
    id: "89I0nq8kZs",
    description: "Job side panel: how many QA issues have to be fixed",
  },
  toAnswer: {
    defaultMessage: "{count, plural, one {# to answer} other {# to answer}}",
    id: "9J5yIa5Ex2",
    description: "Job side panel: how many queries are open on the job's languages",
  },
  moreQueries: {
    defaultMessage: "{count, plural, one {# more query} other {# more queries}}",
    id: "7CWDmqCp9C",
    description: "Job side panel: link to the project's queries, after the first few of them",
  },
  nobody: {
    defaultMessage: "Nobody yet",
    id: "p4y2AH9C3h",
    description: "Job side panel: no person has this query",
  },
  clear: {
    defaultMessage: "Done",
    id: "ngBaktR9Qd",
    description: "Accessible label of a check in the job side panel that stops nothing",
  },
  needed: {
    defaultMessage: "Needs a person",
    id: "sDX6KjsuVk",
    description: "Accessible label of a check in the job side panel that waits for someone",
  },
  blocked: {
    defaultMessage: "Must be fixed first",
    id: "EDH+3Rim9t",
    description: "Accessible label of a check in the job side panel that stops Mark done",
  },
});
